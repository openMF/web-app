/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsTransactionGeneralTabComponent } from './savings-transaction-general-tab.component';

describe('SavingsTransactionGeneralTabComponent', () => {
  /** Opens the general tab for the given savings transaction. */
  const createComponent = (transaction: any, savingsAccountData: any = { status: { active: true } }) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: SavingsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: SettingsService, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountTransaction: transaction }),
            parent: { snapshot: { params: { savingAccountId: '214' }, data: { savingsAccountData } } }
          }
        }
      ]
    });
    return TestBed.runInInjectionContext(() => new SavingsTransactionGeneralTabComponent());
  };

  it('allows editing a deposit', () => {
    expect(createComponent({ reversed: false, transactionType: { deposit: true } }).allowEdit()).toBe(true);
  });

  it('allows editing a withdrawal', () => {
    expect(createComponent({ reversed: false, transactionType: { withdrawal: true } }).allowEdit()).toBe(true);
  });

  it('does not allow editing a reversed transaction', () => {
    expect(createComponent({ reversed: true, transactionType: { deposit: true } }).allowEdit()).toBe(false);
  });

  it('does not allow editing a transfer', () => {
    const transfer = { reversed: false, transfer: { id: 1 }, transactionType: { withdrawal: true } };
    expect(createComponent(transfer).allowEdit()).toBe(false);
  });

  it('does not allow editing an interest posting', () => {
    expect(createComponent({ reversed: false, transactionType: { interestPosting: true } }).allowEdit()).toBe(false);
  });

  it('does not allow editing when the savings account is closed', () => {
    const deposit = { reversed: false, transactionType: { deposit: true } };
    const closedAccount = { status: { active: false, closed: true } };
    expect(createComponent(deposit, closedAccount).allowEdit()).toBe(false);
  });
});
