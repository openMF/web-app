/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Location } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { LoansService } from 'app/loans/loans.service';
import { AccountTransfersService } from '../account-transfers.service';
import { ViewAccountTransferComponent } from './view-account-transfer.component';

describe('ViewAccountTransferComponent', () => {
  let accountTransfersServiceStub: any;
  let loansServiceStub: any;
  let locationStub: any;
  let dialogResult: any;

  /** A transfer from loan 12 to savings account 13. */
  const loanToSavings = {
    id: 9,
    reversed: false,
    fromAccountType: { id: 1, code: 'accountType.loan' },
    fromAccount: { id: 12 },
    toAccountType: { id: 2, code: 'accountType.savings' },
    toAccount: { id: 13 }
  };

  /**
   * The loan as `GET /loans/12?associations=transactions` returns it, with the
   * loan side of transfer 9 of the given type.
   */
  function loanWithTransferSide(type: any): any {
    return {
      transactions: [
        { id: 40, type: { id: 2, repayment: true }, transfer: { id: 3, reversed: false } },
        { id: 41, type, transfer: { id: 9, reversed: false } }
      ]
    };
  }

  function createComponent(
    transferData: any = { id: 9, reversed: false },
    routeData: Observable<any> = of({ viewAccountTransferData: transferData })
  ): ViewAccountTransferComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: routeData } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: Location, useValue: locationStub },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(dialogResult) })) } },
        { provide: AccountTransfersService, useValue: accountTransfersServiceStub },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    return TestBed.runInInjectionContext(() => new ViewAccountTransferComponent());
  }

  beforeEach(() => {
    dialogResult = { confirm: true };
    locationStub = { back: jest.fn() };
    accountTransfersServiceStub = { undoAccountTransfer: jest.fn().mockReturnValue(of({ resourceId: 9 })) };
    loansServiceStub = {
      getLoanAccountResource: jest.fn().mockReturnValue(of(loanWithTransferSide({ id: 2, repayment: true })))
    };
  });

  describe('Undo Account Transfer availability', () => {
    it('is offered on a transfer in effect without looking up a loan', () => {
      const savingsToLoan = {
        ...loanToSavings,
        fromAccountType: { id: 2, code: 'accountType.savings' },
        toAccountType: { id: 1, code: 'accountType.loan' }
      };

      expect(createComponent(savingsToLoan).canUndoTransfer).toBe(true);
      expect(loansServiceStub.getLoanAccountResource).not.toHaveBeenCalled();
    });

    it('is not offered on a reversed transfer', () => {
      expect(createComponent({ ...loanToSavings, reversed: true }).canUndoTransfer).toBe(false);
    });

    it('is not offered on a loan disbursed to savings, which the backend cannot undo', () => {
      loansServiceStub.getLoanAccountResource.mockReturnValue(
        of(loanWithTransferSide({ id: 1, disbursement: true, code: 'loanTransactionType.disbursement' }))
      );

      const component = createComponent(loanToSavings);

      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledWith('12', 'transactions');
      expect(component.canUndoTransfer).toBe(false);
    });

    it('is offered on any other transfer from a loan to savings', () => {
      expect(createComponent(loanToSavings).canUndoTransfer).toBe(true);
    });

    it('is not offered when the loan cannot be read', () => {
      loansServiceStub.getLoanAccountResource.mockReturnValue(throwError(() => new Error('API error')));

      expect(createComponent(loanToSavings).canUndoTransfer).toBe(false);
    });

    it('is not offered when the loan has no transaction for the transfer', () => {
      loansServiceStub.getLoanAccountResource.mockReturnValue(of({ transactions: [] }));

      expect(createComponent(loanToSavings).canUndoTransfer).toBe(false);
    });

    it('ignores the loan lookup of a transfer that is no longer shown', () => {
      const pending = new Subject<any>();
      loansServiceStub.getLoanAccountResource.mockReturnValue(pending.asObservable());
      const routeData = new BehaviorSubject<any>({ viewAccountTransferData: loanToSavings });
      const component = createComponent(loanToSavings, routeData);

      // The page moves on to a reversed transfer before the first lookup answers.
      routeData.next({ viewAccountTransferData: { ...loanToSavings, id: 10, reversed: true } });
      pending.next(loanWithTransferSide({ id: 2, repayment: true }));

      expect(pending.observed).toBe(false);
      expect(component.canUndoTransfer).toBe(false);
    });
  });

  describe('transferToAccount', () => {
    const client = { id: 29 };

    it('links a loan account to the loan page', () => {
      expect(createComponent().transferToAccount(client, { id: 12 }, { id: 1, code: 'accountType.loan' })).toBe(
        '/#/clients/29/loans-accounts/12'
      );
    });

    it('links a savings account to the savings page', () => {
      expect(createComponent().transferToAccount(client, { id: 13 }, { id: 2, code: 'accountType.savings' })).toBe(
        '/#/clients/29/savings-accounts/13'
      );
    });

    it('falls back to the savings page when the account type is missing', () => {
      expect(createComponent().transferToAccount(client, { id: 13 })).toBe('/#/clients/29/savings-accounts/13');
    });
  });

  describe('undoTransfer', () => {
    it('undoes the transfer once confirmed and goes back', () => {
      createComponent().undoTransfer();

      expect(accountTransfersServiceStub.undoAccountTransfer).toHaveBeenCalledWith(9);
      expect(locationStub.back).toHaveBeenCalled();
    });

    it('does nothing when the confirmation is dismissed', () => {
      dialogResult = undefined;

      createComponent().undoTransfer();

      expect(accountTransfersServiceStub.undoAccountTransfer).not.toHaveBeenCalled();
      expect(locationStub.back).not.toHaveBeenCalled();
    });

    it('stays on the transfer when the undo fails', () => {
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(throwError(() => new Error('API error')));

      expect(() => createComponent().undoTransfer()).not.toThrow();
      expect(locationStub.back).not.toHaveBeenCalled();
    });
  });
});
