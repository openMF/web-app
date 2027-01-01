/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { of, Subject } from 'rxjs';
import { RecurringDepositsService } from '../recurring-deposits.service';
import { CreateRecurringDepositsAccountComponent } from './create-recurring-deposits-account.component';

describe('CreateRecurringDepositsAccountComponent', () => {
  it('is not ready to preview until the selected product is loaded', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ recurringDepositsAccountTemplate: { clientId: 12 } }) }
        },
        { provide: Router, useValue: {} },
        { provide: RecurringDepositsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateRecurringDepositsAccountComponent());
    component.recurringDepositsAccountDetailsStep = {
      recurringDepositAccountDetailsForm: { valid: true, value: { productId: 22 } }
    } as any;
    component.recurringDepositAccountTermsStep = { recurringDepositAccountTermsForm: { valid: true } } as any;
    component.recurringDepositAccountSettingsStep = { recurringDepositAccountSettingsForm: { valid: true } } as any;

    component.setTemplate({ depositProductId: 21 });
    expect(component.recurringDepositAccountFormValid).toBe(false);

    component.setTemplate({ depositProductId: 22 });
    expect(component.recurringDepositAccountFormValid).toBe(true);
  });

  it.each([
    true,
    false
  ])('sends whether the deposits follow the group or center meeting: %s', (isCalendarInherited: boolean) => {
    const createRecurringDepositAccount = jest.fn((_account: Record<string, unknown>) => of({ resourceId: 5 }));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ recurringDepositsAccountTemplate: { clientId: 12 } }) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: RecurringDepositsService, useValue: { createRecurringDepositAccount } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): null => null } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateRecurringDepositsAccountComponent());
    component.recurringDepositsAccountDetailsStep = { recurringDepositAccountDetails: { productId: 22 } } as any;
    component.recurringDepositAccountTermsStep = { recurringDepositAccountTerms: {} } as any;
    component.recurringDepositAccountSettingsStep = { recurringDepositAccountSettings: { isCalendarInherited } } as any;
    component.recurringDepositAccountChargesStep = { recurringDepositAccountCharges: { charges: [] } } as any;

    component.submit();

    expect(createRecurringDepositAccount.mock.calls[0][0]['isCalendarInherited']).toBe(isCalendarInherited);
  });

  it.each([
    { owner: { clientId: 12 } },
    { owner: { groupId: 13 } }
  ])('saves the account for its owner: $owner', ({ owner }) => {
    const save = jest.fn((..._args: unknown[]) => of({ resourceId: 5 }));
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ recurringDepositsAccountTemplate: { ...owner } }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: RecurringDepositsService, useValue: { createRecurringDepositAccount: save } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): null => null } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateRecurringDepositsAccountComponent());
    component.recurringDepositsAccountDetailsStep = { recurringDepositAccountDetails: { productId: 22 } } as any;
    component.recurringDepositAccountTermsStep = { recurringDepositAccountTerms: {} } as any;
    component.recurringDepositAccountSettingsStep = { recurringDepositAccountSettings: {} } as any;
    component.recurringDepositAccountChargesStep = { recurringDepositAccountCharges: { charges: [] } } as any;

    component.submit();

    const { clientId, groupId } = save.mock.calls[0][0] as { clientId?: number; groupId?: number };
    expect({ clientId, groupId }).toEqual({ clientId: undefined, groupId: undefined, ...owner });
  });
});

describe('CreateRecurringDepositsAccountComponent Submit on the Preview step', () => {
  const productTemplate = {
    currency: { code: 'USD', decimalPlaces: 2 },
    interestCompoundingPeriodType: { id: 1 },
    interestPostingPeriodType: { id: 4 },
    interestCalculationType: { id: 1 },
    interestCalculationDaysInYearType: { id: 365 },
    chargeOptions: [] as any[],
    accountChart: { chartSlabs: [] as any[] }
  };
  let fixture: ComponentFixture<CreateRecurringDepositsAccountComponent>;
  let createResponse: Subject<any>;
  let createRecurringDepositAccount: jest.Mock;

  beforeEach(() => {
    createResponse = new Subject<any>();
    createRecurringDepositAccount = jest.fn(() => createResponse);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ recurringDepositsAccountTemplate: { clientId: 11 } }) } },
        { provide: RecurringDepositsService, useValue: { createRecurringDepositAccount } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2027, 0, 1),
            dateFormat: 'dd MMMM yyyy',
            decimals: 2,
            language: { name: 'English', code: 'en' }
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    // The steps before the Preview are not part of these tests.
    jest
      .spyOn(CreateRecurringDepositsAccountComponent.prototype, 'recurringDepositAccountFormValid', 'get')
      .mockReturnValue(true);
    fixture = TestBed.createComponent(CreateRecurringDepositsAccountComponent);
    fixture.componentInstance.setTemplate(productTemplate);
    fixture.detectChanges();
  });

  afterEach(() => jest.restoreAllMocks());

  const submitButton = (): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('mifosx-recurring-deposits-account-preview-step button')
    ).find((button) => button.textContent.includes('labels.buttons.Submit'));

  it('sends one application when Submit is double clicked', () => {
    submitButton().click();
    submitButton().click();
    fixture.detectChanges();

    expect(createRecurringDepositAccount).toHaveBeenCalledTimes(1);
    expect(submitButton().disabled).toBe(true);
  });

  it('sends nothing more after the application is created', () => {
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    submitButton().click();
    createResponse.next({ resourceId: 77 });
    fixture.detectChanges();
    submitButton().click();

    expect(createRecurringDepositAccount).toHaveBeenCalledTimes(1);
  });

  it('lets the application be sent again after Fineract refuses it', () => {
    submitButton().click();
    fixture.detectChanges();
    createResponse.error({ status: 400 });
    fixture.detectChanges();

    expect(submitButton().disabled).toBe(false);
    submitButton().click();
    expect(createRecurringDepositAccount).toHaveBeenCalledTimes(2);
  });
});
