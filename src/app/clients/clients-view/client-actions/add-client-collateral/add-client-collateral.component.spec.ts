/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AddClientCollateralComponent } from './add-client-collateral.component';
import { ClientsService } from 'app/clients/clients.service';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ClientActionNotifierService } from '../client-action-notifier.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

describe('AddClientCollateralComponent', () => {
  let component: AddClientCollateralComponent;
  let fixture: ComponentFixture<AddClientCollateralComponent>;

  let clientsService: jest.Mocked<ClientsService>;
  let productsService: jest.Mocked<ProductsService>;
  let settingsService: SettingsService;
  let notifier: jest.Mocked<ClientActionNotifierService>;

  const clientId = '456';

  const setup = async () => {
    clientsService = {
      createClientCollateral: jest.fn(() => of({}))
    } as any;

    productsService = {
      getCollateral: jest.fn(() => of({ name: 'Gold', quality: 'High', unitType: 'kg', basePrice: 100, pctToBase: 50 }))
    } as any;

    settingsService = {
      language: { code: 'en' }
    } as any;

    notifier = { notifyAndNavigate: jest.fn(), notify: jest.fn() } as any;

    await TestBed.configureTestingModule({
      imports: [
        AddClientCollateralComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ clientActionData: [] }),
            parent: { snapshot: { params: { clientId } } }
          }
        },
        { provide: ClientsService, useValue: clientsService },
        { provide: ProductsService, useValue: productsService },
        { provide: SettingsService, useValue: settingsService },
        { provide: ClientActionNotifierService, useValue: notifier },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AddClientCollateralComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(setup);

  it('should initialize correctly', () => {
    expect(component.clientId).toBe(clientId);
    expect(component.clientCollateralForm).toBeDefined();
  });

  it('should call API with createClientCollateral on submit', () => {
    component.clientCollateralForm.patchValue({ collateralId: 1, quantity: 2 });

    component.submit();

    expect(clientsService.createClientCollateral).toHaveBeenCalledWith(
      clientId,
      expect.objectContaining({ collateralId: 1, quantity: 2, locale: 'en' })
    );
  });

  it('should notify and navigate after successful submission', () => {
    component.clientCollateralForm.patchValue({ collateralId: 1, quantity: 2 });

    component.submit();

    expect(notifier.notifyAndNavigate).toHaveBeenCalledWith(
      'clients.actions.addCollateral.success',
      TestBed.inject(ActivatedRoute),
      expect.anything()
    );
  });

  it('should not notify and navigate if API call fails', () => {
    clientsService.createClientCollateral.mockReturnValueOnce(throwError(() => new Error('API error')));
    component.clientCollateralForm.patchValue({ collateralId: 1, quantity: 2 });

    component.submit();

    expect(notifier.notifyAndNavigate).not.toHaveBeenCalled();
    expect(notifier.notify).toHaveBeenCalledWith('clients.actions.addCollateral.failure');
  });

  describe('when a collateral is selected', () => {
    const GOLD = { name: 'Gold', quality: '22 Carat', unitType: 'gram', basePrice: 100, pctToBase: 80 };
    const SILVER = { name: 'Silver', quality: 'Fine', unitType: 'gram', basePrice: 2, pctToBase: 50 };
    let answers: { [id: number]: Subject<any> };

    const value = (control: string) =>
      fixture.nativeElement.querySelector(`input[formControlName="${control}"]`)?.value;

    const submitDisabled = () => fixture.nativeElement.querySelector('button[color="primary"]').disabled;

    function select(collateralId: number) {
      component.clientCollateralForm.controls.collateralId.setValue(collateralId);
      fixture.detectChanges();
    }

    function answer(id: number, details: any) {
      answers[id].next(details);
      fixture.detectChanges();
    }

    beforeEach(() => {
      answers = { 1: new Subject<any>(), 2: new Subject<any>() };
      productsService.getCollateral.mockImplementation((id: any) => answers[id]);
    });

    it('shows its details as soon as they are loaded', () => {
      select(1);
      answer(1, GOLD);

      expect(value('name')).toBe('Gold');
      expect(value('quantity')).toBe('');
      expect(value('totalValue')).toBe('');
    });

    it('calculates the totals again for another collateral', () => {
      select(1);
      answer(1, GOLD);
      component.clientCollateralForm.controls.quantity.setValue(5);
      expect(value('totalValue')).toBe('500');
      expect(value('totalCollateralValue')).toBe('400');

      select(2);
      answer(2, SILVER);

      expect(value('name')).toBe('Silver');
      expect(value('totalValue')).toBe('10');
      expect(value('totalCollateralValue')).toBe('5');
    });

    it('hides the previous collateral and disables Submit until the new one is loaded', () => {
      select(1);
      answer(1, GOLD);
      component.clientCollateralForm.controls.quantity.setValue(5);
      fixture.detectChanges();
      expect(submitDisabled()).toBe(false);

      select(2);
      expect(value('name')).toBeUndefined();
      expect(submitDisabled()).toBe(true);

      answer(2, SILVER);
      expect(value('quantity')).toBe('5');
      expect(submitDisabled()).toBe(false);
    });

    it('keeps Submit disabled when the new collateral could not be loaded', () => {
      select(1);
      answer(1, GOLD);
      component.clientCollateralForm.controls.quantity.setValue(5);

      select(2);
      answers[2].error(new Error('API error'));
      fixture.detectChanges();

      expect(value('name')).toBeUndefined();
      expect(submitDisabled()).toBe(true);
    });

    it('ignores a late answer for the previous collateral', () => {
      select(1);
      select(2);
      answer(2, SILVER);
      answer(1, GOLD);

      expect(value('name')).toBe('Silver');
    });

    it('still loads another collateral after one could not be loaded', () => {
      select(1);
      answers[1].error(new Error('API error'));
      select(2);
      answer(2, SILVER);

      expect(value('name')).toBe('Silver');
    });
  });

  describe('when Submit is clicked twice', () => {
    let created: Subject<any>;

    const submitButton = (): HTMLButtonElement => fixture.nativeElement.querySelector('button[color="primary"]');

    beforeEach(() => {
      created = new Subject<any>();
      clientsService.createClientCollateral.mockReturnValue(created);
      component.clientCollateralForm.patchValue({ collateralId: 1, quantity: 2 });
      fixture.detectChanges();
    });

    it('adds the collateral once while the first request runs', () => {
      submitButton().click();
      submitButton().click();
      fixture.detectChanges();

      expect(clientsService.createClientCollateral).toHaveBeenCalledTimes(1);
      expect(submitButton().disabled).toBe(true);
    });

    it('lets the officer send it again after the request failed', () => {
      submitButton().click();
      fixture.detectChanges();
      created.error(new Error('API error'));
      fixture.detectChanges();

      expect(submitButton().disabled).toBe(false);
      submitButton().click();
      expect(clientsService.createClientCollateral).toHaveBeenCalledTimes(2);
    });
  });
});
