/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { defer, of, Subject } from 'rxjs';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

import { SharesService } from '../shares.service';
import { CreateSharesAccountComponent } from './create-shares-account.component';

describe('CreateSharesAccountComponent submit', () => {
  let createResponse: Subject<any>;
  let sharesService: { createSharesAccount: jest.Mock };
  let router: { navigate: jest.Mock };

  function createComponent(): CreateSharesAccountComponent {
    createResponse = new Subject<any>();
    sharesService = { createSharesAccount: jest.fn(() => createResponse) };
    router = { navigate: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ sharesAccountTemplate: { clientId: 9 } }) } },
        { provide: Router, useValue: router },
        { provide: SharesService, useValue: sharesService },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        Dates,
        DatePipe
      ]
    });

    const component = TestBed.runInInjectionContext(() => new CreateSharesAccountComponent());
    component.sharesAccountDetailsStep = {
      sharesAccountDetails: { productId: 1, submittedDate: new Date(2026, 11, 31) }
    } as any;
    component.sharesAccountTermsStep = {
      sharesAccountTerms: { requestedShares: 5, savingsAccountId: 39, applicationDate: new Date(2026, 11, 31) },
      sharesAccountTermsForm: { get: () => ({ value: 3 }) }
    } as any;
    component.sharesAccountChargesStep = { sharesAccountCharges: { charges: [] } } as any;
    return component;
  }

  it('sends one application when Submit is clicked twice before Fineract answers', () => {
    const component = createComponent();

    component.submit();
    component.submit();

    expect(sharesService.createSharesAccount).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    createResponse.next({ resourceId: 8 });
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        8
      ],
      expect.anything()
    );
  });

  it('lets the officer send the application again after Fineract refuses it', () => {
    const component = createComponent();

    component.submit();
    createResponse.error({ status: 400 });

    expect(component.isSubmitting).toBe(false);
    component.submit();
    expect(sharesService.createSharesAccount).toHaveBeenCalledTimes(2);
  });

  it('sends nothing more after the account was created, while the page is still open', () => {
    const component = createComponent();

    component.submit();
    createResponse.next({ resourceId: 8 });
    component.submit();

    expect(sharesService.createSharesAccount).toHaveBeenCalledTimes(1);
  });
});

describe('CreateSharesAccountComponent Submit on the Preview step', () => {
  const usd = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, inMultiplesOf: 1, displaySymbol: '$' };

  it('turns Submit off after the click and on again after Fineract refuses the application', async () => {
    const createResponse = new Subject<any>();
    const sharesService = {
      getSharesAccountTemplate: jest.fn(() =>
        defer(() =>
          Promise.resolve({
            clientId: 9,
            currency: usd,
            currentMarketPrice: 3,
            charges: [],
            lockinPeriodFrequencyTypeOptions: [{ id: 0, value: 'Days' }],
            minimumActivePeriodFrequencyTypeOptions: [{ id: 0, value: 'Days' }],
            clientSavingsAccounts: [{ id: 39, accountNo: '000000039', currency: usd }]
          })
        )
      ),
      createSharesAccount: jest.fn(() => createResponse)
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              sharesAccountTemplate: {
                clientId: 9,
                clientName: 'LensC Review',
                productOptions: [{ id: 1, name: 'Share Priced Later' }],
                chargeOptions: []
              }
            })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn(() => Promise.resolve(true)) } },
        { provide: SharesService, useValue: sharesService },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 31),
            dateFormat: 'dd MMMM yyyy',
            decimals: 2,
            language: { name: 'English', code: 'en' }
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const fixture = TestBed.createComponent(CreateSharesAccountComponent);
    const page = fixture.componentInstance;
    fixture.detectChanges();
    page.sharesAccountDetailsForm.patchValue({ productId: 1, submittedDate: new Date(2026, 11, 31) });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    page.sharesAccountTermsForm.patchValue({
      requestedShares: 5,
      savingsAccountId: 39,
      applicationDate: new Date(2026, 11, 31)
    });
    fixture.detectChanges();
    const submit = (): HTMLButtonElement =>
      (
        Array.from(
          fixture.nativeElement.querySelectorAll('mifosx-shares-account-preview-step button')
        ) as HTMLButtonElement[]
      ).find((button) => button.textContent.includes('labels.buttons.Submit'));

    expect(submit().disabled).toBe(false);
    submit().click();
    fixture.detectChanges();
    expect(submit().disabled).toBe(true);
    submit().click();
    expect(sharesService.createSharesAccount).toHaveBeenCalledTimes(1);

    createResponse.error({ status: 400 });
    fixture.detectChanges();
    expect(submit().disabled).toBe(false);
  });
});
