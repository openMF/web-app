/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { of } from 'rxjs';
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
        { provide: Dates, useValue: {} }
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
        { provide: Dates, useValue: { formatDate: (): null => null } }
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
        { provide: Dates, useValue: { formatDate: (): null => null } }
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
