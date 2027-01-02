/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateDividendComponent } from './create-dividend.component';

describe('CreateDividendComponent', () => {
  let productsServiceStub: { createDividend: jest.Mock };
  let routerStub: { navigate: jest.Mock };
  let route: any;

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, without rendering the template.
   * @param languageCode The app language, which the page sends as the request locale.
   * @returns The initialised component.
   */
  function createComponent(languageCode = 'en'): CreateDividendComponent {
    productsServiceStub = { createDividend: jest.fn(() => of({ resourceId: 4, subResourceId: 7 })) };
    routerStub = { navigate: jest.fn() };
    route = {
      data: of({
        shareProduct: { id: 4, name: 'ABCshare', currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 } }
      })
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: routerStub },
        { provide: ProductsService, useValue: productsServiceStub },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 27),
            dateFormat: 'dd MMMM yyyy',
            language: { code: languageCode }
          }
        },
        { provide: Dates, useValue: { formatDate: (date: Date) => `${date.getDate()} December 2026` } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new CreateDividendComponent());
    component.ngOnInit();
    component.createDividendForm.patchValue({
      dividendPeriodStartDate: new Date(2026, 11, 1),
      dividendPeriodEndDate: new Date(2026, 11, 25)
    });
    return component;
  }

  it('sends a typed dividend amount as a number, so 2500.75 in Spanish is not paid out as 250075', () => {
    const component = createComponent('es');
    // The amount input gives the text the user typed.
    component.createDividendForm.controls['dividendAmount'].setValue('2500.75');

    component.submit();

    const [
      productId,
      data
    ] = productsServiceStub.createDividend.mock.calls[0];
    expect(productId).toBe(4);
    expect(data).toEqual({
      dividendPeriodStartDate: '1 December 2026',
      dividendPeriodEndDate: '25 December 2026',
      dividendAmount: 2500.75,
      dateFormat: 'dd MMMM yyyy',
      locale: 'es'
    });
  });

  it('goes back to the dividends list once the dividend is created', () => {
    const component = createComponent();
    component.createDividendForm.controls['dividendAmount'].setValue('100');

    component.submit();

    expect(productsServiceStub.createDividend).toHaveBeenCalledTimes(1);
    expect(routerStub.navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });
});

describe('CreateDividendComponent Submit button', () => {
  let fixture: ComponentFixture<CreateDividendComponent>;
  let createResponse: Subject<any>;
  let createDividend: jest.Mock;

  beforeEach(() => {
    createResponse = new Subject<any>();
    createDividend = jest.fn(() => createResponse);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of({ shareProduct: { id: 4, currency: { code: 'USD', decimalPlaces: 2 } } }) }
        },
        { provide: ProductsService, useValue: { createDividend } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 27),
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
        },
        { provide: Dates, useValue: { formatDate: (date: Date) => `${date.getDate()} December 2026` } }
      ]
    });
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(CreateDividendComponent);
    fixture.detectChanges();
    fixture.componentInstance.createDividendForm.setValue({
      dividendPeriodStartDate: new Date(2026, 11, 1),
      dividendPeriodEndDate: new Date(2026, 11, 25),
      dividendAmount: '100'
    });
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  });

  const submitButton = (): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((button) =>
      button.textContent.includes('labels.buttons.Submit')
    );

  it('creates one dividend when Submit is double clicked', () => {
    submitButton().click();
    submitButton().click();
    fixture.detectChanges();

    expect(createDividend).toHaveBeenCalledTimes(1);
    expect(submitButton().disabled).toBe(true);
  });

  it('sends nothing more after the dividend is created', () => {
    submitButton().click();
    createResponse.next({ resourceId: 4, subResourceId: 7 });
    fixture.detectChanges();
    submitButton().click();

    expect(createDividend).toHaveBeenCalledTimes(1);
  });

  it('lets the dividend be sent again, with the same dates, after Fineract refuses it', () => {
    submitButton().click();
    fixture.detectChanges();
    createResponse.error({ status: 400 });
    fixture.detectChanges();

    expect(submitButton().disabled).toBe(false);
    submitButton().click();
    expect(createDividend).toHaveBeenCalledTimes(2);
    expect(createDividend.mock.calls[1]).toEqual(createDividend.mock.calls[0]);
  });
});
