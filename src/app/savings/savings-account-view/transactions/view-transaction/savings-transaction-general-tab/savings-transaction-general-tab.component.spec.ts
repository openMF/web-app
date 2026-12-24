/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { AlertService } from 'app/core/alert/alert.service';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsTransactionGeneralTabComponent } from './savings-transaction-general-tab.component';

describe('SavingsTransactionGeneralTabComponent', () => {
  /** Opens the general tab for the given savings transaction. */
  const createComponent = (
    transaction: any,
    savingsAccountData: any = { status: { active: true } },
    stubs: { savingsService?: any; router?: any; dialog?: any; alertService?: any } = {}
  ) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SavingsService, useValue: stubs.savingsService ?? {} },
        {
          provide: Dates,
          useValue: { parseDate: (value: any) => new Date(value), formatDate: () => '10 December 2026' }
        },
        { provide: Router, useValue: stubs.router ?? {} },
        { provide: MatDialog, useValue: stubs.dialog ?? {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: AlertService, useValue: stubs.alertService ?? { alert: jest.fn() } },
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

  describe('when maker-checker holds the command', () => {
    const deposit = { id: 9, date: '2026-12-10', reversed: false, transactionType: { deposit: true } };
    const heldResponse = { commandId: 51, resourceId: 214, rollbackTransaction: true };
    let savingsService: { executeSavingsAccountTransactionsCommand: jest.Mock };
    let router: { navigate: jest.Mock };
    let alertService: { alert: jest.Mock };
    let dialog: { open: jest.Mock };

    beforeEach(() => {
      savingsService = { executeSavingsAccountTransactionsCommand: jest.fn(() => of(heldResponse)) };
      router = { navigate: jest.fn() };
      alertService = { alert: jest.fn() };
      dialog = { open: jest.fn(() => ({ afterClosed: () => of({ confirm: true }) })) };
    });

    it('says the undo was sent for approval', () => {
      const component = createComponent(deposit, undefined, { savingsService, router, dialog, alertService });

      component.undoTransaction();

      expect(savingsService.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
        '214',
        'undo',
        expect.any(Object),
        9
      );
      expect(alertService.alert).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'Pending Approval', message: 'labels.text.Request sent for approval' })
      );
      expect(router.navigate).toHaveBeenCalled();
    });

    it('says the release of a held amount was sent for approval', () => {
      const component = createComponent(deposit, undefined, { savingsService, router, dialog, alertService });

      component.releaseAmount();

      expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    });

    it('shows no message for an undo that ran', () => {
      savingsService.executeSavingsAccountTransactionsCommand.mockReturnValue(of({ resourceId: 214 }));
      const component = createComponent(deposit, undefined, { savingsService, router, dialog, alertService });

      component.undoTransaction();

      expect(alertService.alert).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalled();
    });
  });
});
