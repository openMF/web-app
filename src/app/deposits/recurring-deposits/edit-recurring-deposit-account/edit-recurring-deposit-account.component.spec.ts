/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { of } from 'rxjs';
import { RecurringDepositsService } from '../recurring-deposits.service';
import { EditRecurringDepositAccountComponent } from './edit-recurring-deposit-account.component';

describe('EditRecurringDepositAccountComponent', () => {
  it.each([
    true,
    false
  ])('sends whether the deposits follow the group or center meeting: %s', (isCalendarInherited: boolean) => {
    const updateRecurringDepositAccount = jest.fn((_id: number, _account: Record<string, unknown>) => of({}));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ recurringDepositsAccountAndTemplate: { id: 5, clientId: 12 } }) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: RecurringDepositsService, useValue: { updateRecurringDepositAccount } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): null => null } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditRecurringDepositAccountComponent());
    component.recurringDepositsAccountDetailsStep = { recurringDepositAccountDetails: { productId: 22 } } as any;
    component.recurringDepositAccountTermsStep = { recurringDepositAccountTerms: {} } as any;
    component.recurringDepositAccountSettingsStep = { recurringDepositAccountSettings: { isCalendarInherited } } as any;
    component.recurringDepositAccountChargesStep = { recurringDepositAccountCharges: { charges: [] } } as any;

    component.submit();

    expect(updateRecurringDepositAccount.mock.calls[0][1]['isCalendarInherited']).toBe(isCalendarInherited);
  });

  it.each([
    { owner: { clientId: 12 } },
    { owner: { groupId: 13 } }
  ])('saves the account for its owner: $owner', ({ owner }) => {
    const save = jest.fn((..._args: unknown[]) => of({ resourceId: 5 }));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ recurringDepositsAccountAndTemplate: { id: 5, ...owner } }) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: RecurringDepositsService, useValue: { updateRecurringDepositAccount: save } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { formatDate: (): null => null } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditRecurringDepositAccountComponent());
    component.recurringDepositsAccountDetailsStep = { recurringDepositAccountDetails: { productId: 22 } } as any;
    component.recurringDepositAccountTermsStep = { recurringDepositAccountTerms: {} } as any;
    component.recurringDepositAccountSettingsStep = { recurringDepositAccountSettings: {} } as any;
    component.recurringDepositAccountChargesStep = { recurringDepositAccountCharges: { charges: [] } } as any;

    component.submit();

    const { clientId, groupId } = save.mock.calls[0][1] as { clientId?: number; groupId?: number };
    expect({ clientId, groupId }).toEqual({ clientId: undefined, groupId: undefined, ...owner });
  });
});
