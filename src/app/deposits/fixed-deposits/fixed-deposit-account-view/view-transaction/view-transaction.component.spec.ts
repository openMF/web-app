/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { ViewTransactionComponent } from './view-transaction.component';

describe('ViewTransactionComponent', () => {
  /** Opens the transaction view for the given fixed deposit transaction. */
  const createComponent = (transaction: any, fixedDepositsAccountData: any = { status: { active: true } }) => {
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
            data: of({ fixedDepositsAccountTransaction: transaction }),
            parent: { snapshot: { params: { fixedDepositAccountId: '21' }, data: { fixedDepositsAccountData } } }
          }
        }
      ]
    });
    return TestBed.runInInjectionContext(() => new ViewTransactionComponent());
  };

  it('allows editing a deposit', () => {
    expect(createComponent({ reversed: false, transactionType: { deposit: true } }).allowEdit()).toBe(true);
  });

  it('allows editing a withdrawal', () => {
    expect(createComponent({ reversed: false, transactionType: { withdrawal: true } }).allowEdit()).toBe(true);
  });

  it('allows editing when the account has matured', () => {
    const deposit = { reversed: false, transactionType: { deposit: true } };
    const maturedAccount = { status: { active: false, matured: true } };
    expect(createComponent(deposit, maturedAccount).allowEdit()).toBe(true);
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

  it('does not allow editing when the account is closed', () => {
    const deposit = { reversed: false, transactionType: { deposit: true } };
    const closedAccount = { status: { active: false, matured: false, closed: true } };
    expect(createComponent(deposit, closedAccount).allowEdit()).toBe(false);
  });
});

describe('ViewTransactionComponent undoTransaction', () => {
  const transaction = {
    id: 4,
    date: [
      2026,
      1,
      5
    ],
    transactionType: { deposit: true },
    reversed: false
  };

  let component: ViewTransactionComponent;
  let dialogMock: { open: jest.Mock };
  let savingsServiceMock: { executeSavingsAccountTransactionsCommand: jest.Mock };
  let pendingApprovalMock: { handle: jest.Mock };
  let routerMock: { navigate: jest.Mock };
  let activatedRouteMock: {
    data: Observable<{ fixedDepositsAccountTransaction: typeof transaction }>;
    parent: {
      snapshot: {
        params: { fixedDepositAccountId: string };
        data: { fixedDepositsAccountData: { status: { active: boolean } } };
      };
    };
  };

  beforeEach(() => {
    dialogMock = { open: jest.fn() };
    savingsServiceMock = {
      executeSavingsAccountTransactionsCommand: jest.fn().mockReturnValue(of({ resourceId: 4 }))
    };
    pendingApprovalMock = { handle: jest.fn().mockReturnValue(false) };
    routerMock = { navigate: jest.fn().mockResolvedValue(true) };
    activatedRouteMock = {
      data: of({ fixedDepositsAccountTransaction: transaction }),
      parent: {
        snapshot: {
          params: { fixedDepositAccountId: '21' },
          data: { fixedDepositsAccountData: { status: { active: true } } }
        }
      }
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: SavingsService, useValue: savingsServiceMock },
        { provide: ActivatedRoute, useValue: activatedRouteMock },
        { provide: Router, useValue: routerMock },
        { provide: MatDialog, useValue: dialogMock },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: PendingApprovalService, useValue: pendingApprovalMock },
        DatePipe,
        Dates
      ]
    });

    component = TestBed.runInInjectionContext(() => new ViewTransactionComponent());
  });

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it.each([
    [
      'dismissed (undefined)',
      undefined
    ],
    [
      'cancelled (empty string)',
      ''
    ],
    [
      'rejected ({ confirm: false })',
      { confirm: false }
    ]
  ])(
    'does not throw or undo transaction when dialog is %s',
    fakeAsync((_label: string, dialogResult: unknown) => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of(dialogResult) });

      expect(() => {
        component.undoTransaction();
        tick();
      }).not.toThrow();
      expect(savingsServiceMock.executeSavingsAccountTransactionsCommand).not.toHaveBeenCalled();
      expect(pendingApprovalMock.handle).not.toHaveBeenCalled();
      expect(routerMock.navigate).not.toHaveBeenCalled();
    })
  );

  it('executes undo command and navigates back when dialog is confirmed', () => {
    const commandResponse = { resourceId: 4 };
    dialogMock.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    savingsServiceMock.executeSavingsAccountTransactionsCommand.mockReturnValue(of(commandResponse));

    component.undoTransaction();

    expect(savingsServiceMock.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
      '21',
      'undo',
      {
        transactionDate: '05 January 2026',
        transactionAmount: 0,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      4
    );
    expect(pendingApprovalMock.handle).toHaveBeenCalledWith(commandResponse);
    expect(routerMock.navigate).toHaveBeenCalledWith(['../'], { relativeTo: activatedRouteMock });
  });
});
