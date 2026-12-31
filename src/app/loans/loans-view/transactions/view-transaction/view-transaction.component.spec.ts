/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { OrganizationService } from 'app/organization/organization.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { ViewTransactionComponent } from './view-transaction.component';

describe('ViewTransactionComponent', () => {
  let loansServiceStub: any;
  let dialogStub: any;
  let routerStub: any;
  let dialogResult: any;
  let alertServiceStub: { alert: jest.Mock };
  /** Fineract's answer when maker-checker stores the command for a checker. */
  const heldResponse = { commandId: 41, resourceId: 1, rollbackTransaction: true };

  /**
   * Builds the resolved transaction with only the fields the actions read.
   * @param typeId Loan transaction type id
   * @param overrides Extra fields, e.g. `manuallyReversed` or relations
   */
  function transaction(typeId: number, overrides: any = {}): any {
    return {
      id: 77,
      amount: 150,
      date: [
        2026,
        6,
        1
      ],
      type: { id: typeId, code: 'loanTransactionType.any', value: 'Any' },
      manuallyReversed: false,
      transactionRelations: [],
      ...overrides
    };
  }

  /**
   * Builds a Working Capital transaction, which dates itself with
   * `transactionDate` and carries only the `reversed` flag.
   * @param typeId Loan transaction type id
   * @param overrides Extra fields
   */
  function workingCapitalTransaction(typeId: number, overrides: any = {}): any {
    const { date, manuallyReversed, ...rest } = transaction(typeId);
    return { ...rest, transactionDate: date, reversed: false, ...overrides };
  }

  /**
   * Builds the component against stubbed collaborators. The gates run in the
   * constructor, so they are already resolved when it returns.
   * @param transactionData The resolved transaction
   * @param options Loan status code, product flavour and loan level fields
   */
  function createComponent(
    transactionData: any = transaction(2),
    options: {
      loanStatusCode?: string;
      isWorkingCapital?: boolean;
      loanScheduleTypeCode?: string;
      loanDetails?: any;
      routeData?: Observable<any>;
    } = {}
  ): ViewTransactionComponent {
    const {
      loanStatusCode = 'loanStatusType.active',
      isWorkingCapital = false,
      loanScheduleTypeCode = 'PROGRESSIVE',
      loanDetails,
      routeData = of({ loansAccountTransaction: transactionData })
    } = options;
    const loanDetailsAssociationData = loanDetails ?? {
      status: { code: loanStatusCode },
      loanScheduleType: { code: loanScheduleTypeCode }
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: routeData,
            parent: { data: of({ loanDetailsAssociationData }), snapshot: { params: { loanId: '1' } } },
            pathFromRoot: [
              { snapshot: { paramMap: { get: (key: string) => (key === 'clientId' ? '5' : null) } } }
            ],
            snapshot: {
              params: { loanId: '1', clientId: '5' },
              paramMap: { get: (key: string) => ({ loanId: '1', clientId: '5' })[key] ?? null }
            }
          }
        },
        { provide: Router, useValue: routerStub },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: MatDialog, useValue: dialogStub },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: OrganizationService, useValue: { getPaymentTypesWithCode: () => of([]) } },
        { provide: AlertService, useValue: alertServiceStub },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: !isWorkingCapital,
            isWorkingCapital,
            productType: { value: isWorkingCapital ? 'workingCapital' : 'loan' }
          }
        },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 5, 10), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            formatDate: () => '01 June 2026',
            parseDate: (value: any) =>
              Array.isArray(value) ? new Date(value[0], value[1] - 1, value[2]) : new Date(value)
          }
        }
      ]
    });

    return TestBed.runInInjectionContext(() => new ViewTransactionComponent());
  }

  beforeEach(() => {
    alertServiceStub = { alert: jest.fn() };
    dialogResult = { data: { value: { note: ' Wrong amount ', reversalExternalId: '' } } };
    loansServiceStub = {
      executeLoansAccountTransactionsCommand: jest.fn().mockReturnValue(of({ resourceId: 77 })),
      getLoanNotes: jest.fn().mockReturnValue(of([]))
    };
    dialogStub = { open: jest.fn().mockReturnValue({ afterClosed: () => of(dialogResult) }) };
    routerStub = { navigate: jest.fn() };
  });

  describe('transaction notes', () => {
    beforeEach(() => {
      loansServiceStub.getLoanNotes.mockReturnValue(
        of([
          { id: 1, note: 'Loan level note' },
          { id: 2, note: 'Paid at the branch', loanTransactionId: 77 },
          { id: 3, note: 'Another payment', loanTransactionId: 78 }
        ])
      );
    });

    it('keeps only the notes of the transaction on screen', () => {
      const component = createComponent();
      component.ngOnInit();

      expect(loansServiceStub.getLoanNotes).toHaveBeenCalledWith('1', expect.anything());
      expect(loansServiceStub.getLoanNotes.mock.calls[0][1].get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
      expect(component.transactionNotes.map((note) => note.note)).toEqual(['Paid at the branch']);
    });

    it('reads the notes of the loan now in the route when the page is reused', () => {
      const routeData = new BehaviorSubject({ loansAccountTransaction: transaction(2) });
      const component = createComponent(transaction(2), { routeData });
      component.ngOnInit();

      TestBed.inject(ActivatedRoute).snapshot.params['loanId'] = '2';
      routeData.next({ loansAccountTransaction: transaction(2, { id: 78 }) });

      expect(loansServiceStub.getLoanNotes).toHaveBeenLastCalledWith('2', expect.anything());
    });

    it('does not read loan notes for a Working Capital loan', () => {
      const component = createComponent(workingCapitalTransaction(2), { isWorkingCapital: true });
      component.ngOnInit();

      expect(loansServiceStub.getLoanNotes).not.toHaveBeenCalled();
      expect(component.transactionNotes).toEqual([]);
    });

    it('ignores a late response and recovers after a failed one', () => {
      const first = new Subject<any[]>();
      const second = new Subject<any[]>();
      const third = new Subject<any[]>();
      loansServiceStub.getLoanNotes.mockReturnValueOnce(first).mockReturnValueOnce(second).mockReturnValueOnce(third);
      const routeData = new BehaviorSubject({ loansAccountTransaction: transaction(2) });
      const component = createComponent(transaction(2), { routeData });
      component.ngOnInit();
      first.next([{ id: 1, note: 'First', loanTransactionId: 77 }]);

      routeData.next({ loansAccountTransaction: transaction(2, { id: 78 }) });
      expect(component.transactionNotes).toEqual([]);
      first.next([{ id: 1, note: 'Late', loanTransactionId: 78 }]);
      expect(component.transactionNotes).toEqual([]);
      second.error(new Error('403'));

      routeData.next({ loansAccountTransaction: transaction(2, { id: 79 }) });
      third.next([{ id: 3, note: 'Third', loanTransactionId: 79 }]);
      expect(component.transactionNotes.map((note) => note.note)).toEqual(['Third']);
    });
  });

  describe('action availability', () => {
    it('offers both actions on a repayment', () => {
      const component = createComponent(transaction(2));

      expect(component.allowUndo).toBe(true);
      expect(component.allowEdition).toBe(true);
    });

    it('offers the adjustment on types the previous chargeback rule hid', () => {
      // Waive interest, charge adjustment and accrual clear the backend gate but
      // were never offered, because edition was tied to the chargeback rule.
      [
        4,
        26,
        10
      ].forEach((typeId) => {
        expect(createComponent(transaction(typeId)).allowEdition).toBe(true);
      });
    });

    it('offers neither action on deferred charge transactions', () => {
      [
        50,
        51,
        52
      ].forEach((typeId) => {
        const component = createComponent(transaction(typeId));

        expect(component.allowUndo).toBe(false);
        expect(component.allowEdition).toBe(false);
      });
    });

    it('offers only the reversal on a reverse-only type', () => {
      const component = createComponent(transaction(21));

      expect(component.allowUndo).toBe(true);
      expect(component.allowEdition).toBe(false);
    });

    it('offers only the reversal on a chargeback of a progressive loan', () => {
      const component = createComponent(transaction(25));

      expect(component.allowUndo).toBe(true);
      expect(component.allowEdition).toBe(false);
    });

    it('offers no action on a chargeback of a cumulative loan', () => {
      const component = createComponent(transaction(25), { loanScheduleTypeCode: 'CUMULATIVE' });

      expect(component.allowUndo).toBe(false);
      expect(component.allowEdition).toBe(false);
    });

    it('offers no action on an interest refund', () => {
      const component = createComponent(transaction(33));

      expect(component.allowUndo).toBe(false);
      expect(component.allowEdition).toBe(false);
    });

    it('offers no action on a disbursement', () => {
      const component = createComponent(transaction(1, { type: { id: 1, disbursement: true } }));

      expect(component.allowUndo).toBe(false);
      expect(component.allowEdition).toBe(false);
    });

    it('offers no action on a transaction linked to a chargeback', () => {
      const component = createComponent(
        transaction(2, { transactionRelations: [{ relationType: 'CHARGEBACK', amount: 10 }] })
      );

      expect(component.allowUndo).toBe(false);
      expect(component.allowEdition).toBe(false);
    });

    it('offers the adjustment on a Working Capital repayment', () => {
      const component = createComponent(workingCapitalTransaction(2), { isWorkingCapital: true });

      expect(component.allowEdition).toBe(true);
      expect(component.adjustPermission).toBe('ADJUST_WORKINGCAPITALLOANTRANSACTION');
    });

    it('offers the adjustment on every repayment like Working Capital type', () => {
      [
        22,
        23,
        26
      ].forEach((typeId) => {
        expect(createComponent(workingCapitalTransaction(typeId), { isWorkingCapital: true }).allowEdition).toBe(true);
      });
    });

    it('offers no adjustment on the Working Capital types the adjust command rejects', () => {
      [
        1,
        9
      ].forEach((typeId) => {
        expect(createComponent(workingCapitalTransaction(typeId), { isWorkingCapital: true }).allowEdition).toBe(false);
      });
    });

    it('offers no adjustment on an already reversed Working Capital repayment', () => {
      const component = createComponent(workingCapitalTransaction(2, { reversed: true }), {
        isWorkingCapital: true
      });

      expect(component.allowEdition).toBe(false);
    });

    it('offers the adjustment by difference on every Working Capital type its command accepts', () => {
      [
        2,
        22,
        23,
        26
      ].forEach((typeId) => {
        const component = createComponent(workingCapitalTransaction(typeId), { isWorkingCapital: true });

        expect(component.allowAdjustByDelta).toBe(true);
        expect(component.adjustByDeltaPermission).toBe('ADJUSTBYDELTA_WORKINGCAPITALLOANTRANSACTION');
      });
    });

    it('offers no adjustment by difference on a rejected type, a reversed transaction or a Term Loan', () => {
      expect(createComponent(workingCapitalTransaction(44), { isWorkingCapital: true }).allowAdjustByDelta).toBe(false);
      expect(
        createComponent(workingCapitalTransaction(2, { reversed: true }), { isWorkingCapital: true }).allowAdjustByDelta
      ).toBe(false);
      expect(createComponent(transaction(2)).allowAdjustByDelta).toBe(false);
    });
  });

  describe('Discount Fee Adjustment', () => {
    /** A Working Capital discount fee with a pool left to draw down. */
    const openDiscountFee = {
      loanStatusCode: 'loanStatusType.active',
      isWorkingCapital: true,
      loanDetails: { status: { code: 'loanStatusType.active', active: true }, discountFee: 400 }
    };

    it('offers the adjustment on a Working Capital discount fee', () => {
      const component = createComponent(transaction(44), openDiscountFee);

      expect(component.allowDiscountFeeAdjustment).toBe(true);
      // It is its own command, not a flavour of adjust, which the backend
      // rejects for this type.
      expect(component.allowEdition).toBe(false);
    });

    it('offers nothing once the discount pool is exhausted', () => {
      const component = createComponent(transaction(44), {
        ...openDiscountFee,
        loanDetails: { status: { code: 'loanStatusType.active', active: true }, discountFee: 0 }
      });

      expect(component.allowDiscountFeeAdjustment).toBe(false);
    });

    it('offers nothing on a Term Loan, which has no such command', () => {
      const component = createComponent(transaction(44), {
        loanDetails: { status: { code: 'loanStatusType.active', active: true }, discountFee: 400 }
      });

      expect(component.allowDiscountFeeAdjustment).toBe(false);
    });

    it('offers nothing on a Working Capital repayment', () => {
      const component = createComponent(transaction(2), openDiscountFee);

      expect(component.allowDiscountFeeAdjustment).toBe(false);
    });
  });

  describe('reversal', () => {
    it('posts the adjust command with a zero amount and the trimmed note', () => {
      const component = createComponent(transaction(2));

      component.undoTransaction();

      const [
        loanId,
        command,
        payload,
        transactionId
      ] = loansServiceStub.executeLoansAccountTransactionsCommand.mock.calls[0];
      expect(loanId).toBe('1');
      expect(command).toBe('adjust');
      expect(transactionId).toBe(77);
      expect(payload.transactionAmount).toBe(0);
      expect(payload.note).toBe('Wrong amount');
      expect(payload.reversalExternalId).toBeUndefined();
    });

    it('returns to the transaction list without a message once the reversal ran', () => {
      const component = createComponent(transaction(2));

      component.undoTransaction();

      expect(routerStub.navigate).toHaveBeenCalledWith(
        ['../'],
        expect.objectContaining({ relativeTo: expect.anything() })
      );
      expect(alertServiceStub.alert).not.toHaveBeenCalled();
    });

    it('says the reversal was sent for approval when maker-checker holds it', () => {
      loansServiceStub.executeLoansAccountTransactionsCommand.mockReturnValue(of(heldResponse));
      const component = createComponent(transaction(2));

      component.undoTransaction();

      expect(alertServiceStub.alert).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'Pending Approval', message: 'labels.text.Request sent for approval' })
      );
      expect(routerStub.navigate).toHaveBeenCalledWith(
        ['../'],
        expect.objectContaining({ relativeTo: expect.anything() })
      );
    });

    it('says an undone charge-off was sent for approval when maker-checker holds it', () => {
      dialogResult = { confirm: true };
      loansServiceStub.executeLoansAccountTransactionsCommand.mockReturnValue(of(heldResponse));
      const component = createComponent(transaction(27, { type: { id: 27, chargeoff: true } }));

      component.undoTransaction();

      expect(alertServiceStub.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    });

    it('undoes a Term Loan charge-off on the loan instead of the transaction', () => {
      dialogResult = { confirm: true };
      const component = createComponent(transaction(27, { type: { id: 27, chargeoff: true } }));

      component.undoTransaction();

      const [
        ,
        command,
        ,
        transactionId
      ] = loansServiceStub.executeLoansAccountTransactionsCommand.mock.calls[0];
      expect(command).toBe('undo-charge-off');
      expect(transactionId).toBeUndefined();
    });

    it('gates the button with the permission of the command it posts', () => {
      // The charge-off is undone with its own command, so requiring ADJUST_LOAN
      // would hide the action from the users the backend does authorise.
      expect(createComponent(transaction(27, { type: { id: 27, chargeoff: true } })).undoPermission).toBe(
        'UNDOCHARGEOFF_LOAN'
      );
      expect(
        createComponent(transaction(27, { type: { id: 27, chargeoff: true } }), { isWorkingCapital: true })
          .undoPermission
      ).toBe('UNDOCHARGEOFF_WORKINGCAPITALLOAN');
      expect(createComponent(transaction(2)).undoPermission).toBe('ADJUST_LOAN');
    });

    it('gates the undo of a Working Capital transaction with the permission of the command it posts', () => {
      const undoPermission = (data: any) => createComponent(data, { isWorkingCapital: true }).undoPermission;

      expect(undoPermission(workingCapitalTransaction(2))).toBe('UNDO_WORKINGCAPITALLOANTRANSACTION');
      expect(undoPermission(transaction(6, { type: { id: 6, code: 'loanTransactionType.writeOff' } }))).toBe(
        'UNDOWRITEOFF_WORKINGCAPITALLOAN'
      );
    });

    it('names the button after the command that performs the action', () => {
      expect(createComponent(transaction(2)).undoButtonLabelKey).toBe('labels.buttons.Reverse');
      expect(createComponent(transaction(27, { type: { id: 27, chargeoff: true } })).undoButtonLabelKey).toBe(
        'labels.buttons.Undo'
      );
    });
  });

  describe('reopening warning', () => {
    it('warns in the dialog when the loan is closed or overpaid', () => {
      const component = createComponent(transaction(2), { loanStatusCode: 'loanStatusType.overpaid' });

      expect(component.willReopenLoan).toBe(true);
      component.undoTransaction();
      expect(dialogStub.open.mock.calls[0][1].data.warning).toBe(
        'labels.dialogContext.This will reopen the loan account'
      );
    });

    it('shows no warning while the loan is still open', () => {
      const component = createComponent(transaction(2));

      expect(component.willReopenLoan).toBe(false);
      component.undoTransaction();
      expect(dialogStub.open.mock.calls[0][1].data.warning).toBeUndefined();
    });
  });

  describe('account transfer transactions', () => {
    it('offers no adjust, reverse or chargeback on one side of a transfer', () => {
      const component = createComponent(
        transaction(2, { type: { id: 2, repayment: true }, transfer: { id: 9, reversed: false } })
      );

      expect(component.isAccountTransfer).toBe(true);
      expect(component.allowEdition).toBe(false);
      expect(component.allowUndo).toBe(false);
      expect(component.allowChargeback).toBe(false);
      expect(component.allowAdjustByDelta).toBe(false);
    });

    it('keeps the actions on a repayment without a transfer', () => {
      const component = createComponent(transaction(2, { type: { id: 2, repayment: true }, transfer: null }));

      expect(component.isAccountTransfer).toBe(false);
      expect(component.allowEdition).toBe(true);
      expect(component.allowUndo).toBe(true);
      expect(component.allowChargeback).toBe(true);
    });
  });
});
