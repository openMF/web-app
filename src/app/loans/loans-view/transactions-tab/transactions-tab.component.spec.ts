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
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanTransaction } from 'app/products/loan-products/models/loan-account.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { TransactionsTabComponent } from './transactions-tab.component';

describe('TransactionsTabComponent', () => {
  let alertServiceStub: { alert: jest.Mock };
  /** Fineract's answer when maker-checker stores the command for a checker. */
  const heldResponse = { commandId: 31, resourceId: 1, rollbackTransaction: true };

  let loansServiceStub: any;
  let accountTransfersServiceStub: any;
  let dialogStub: any;
  let routerStub: any;
  let dialogResult: any;

  /**
   * Builds a transaction row with only the fields the row actions read.
   * @param typeId Loan transaction type id
   * @param overrides Extra fields, e.g. `manuallyReversed` or relations
   */
  function transaction(typeId: number, overrides: any = {}): LoanTransaction {
    return {
      id: 77,
      date: [
        2026,
        6,
        1
      ],
      type: { id: typeId, code: 'loanTransactionType.any', value: 'Any' },
      manuallyReversed: false,
      transactionRelations: [],
      ...overrides
    } as unknown as LoanTransaction;
  }

  /**
   * Builds the component against stubbed collaborators without running ngOnInit,
   * so row action tests can run without the table setup.
   * @param isWorkingCapital Whether the loan is a Working Capital one
   * @param loanStatusCode Status code of the loan
   * @param loanScheduleTypeCode Schedule type of the loan
   * @param loanDetails Extra loan level fields merged into the resolved loan
   * @param loanTransactionData First resolved page for Working Capital loans
   */
  function createComponent(
    isWorkingCapital = false,
    loanStatusCode = 'loanStatusType.active',
    loanScheduleTypeCode = 'PROGRESSIVE',
    loanDetails: any = {},
    loanTransactionData = { content: [] as LoanTransaction[], totalElements: 0, totalPages: 0 }
  ): TransactionsTabComponent {
    TestBed.resetTestingModule();
    const loanRoute = {
      snapshot: { params: { loanId: '1' } },
      data: of({
        loanDetailsData: {
          status: { code: loanStatusCode, value: 'Active' },
          loanScheduleType: { code: loanScheduleTypeCode },
          transactions: [],
          ...loanDetails
        }
      })
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: { parent: { parent: loanRoute }, data: of({ loanTransactionData }) }
        },
        { provide: Router, useValue: routerStub },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: AccountTransfersService, useValue: accountTransfersServiceStub },
        { provide: MatDialog, useValue: dialogStub },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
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
          useValue: { parseDate: () => new Date(2026, 5, 1), formatDate: () => '01 June 2026' }
        }
      ]
    });

    return TestBed.runInInjectionContext(() => new TransactionsTabComponent());
  }

  beforeEach(() => {
    alertServiceStub = { alert: jest.fn() };
    dialogResult = { data: { value: { note: ' Wrong amount ', reversalExternalId: ' rev-1 ' } } };
    loansServiceStub = {
      executeLoansAccountTransactionsCommand: jest.fn().mockReturnValue(of({ resourceId: 77 }))
    };
    accountTransfersServiceStub = { undoAccountTransfer: jest.fn().mockReturnValue(of({ resourceId: 9 })) };
    dialogStub = { open: jest.fn().mockReturnValue({ afterClosed: () => of(dialogResult) }) };
    routerStub = {
      url: '/clients/1/loans-accounts/1/transactions',
      navigate: jest.fn(),
      navigateByUrl: jest.fn().mockResolvedValue(true)
    };
  });

  describe('transaction filters', () => {
    const accrual = () => transaction(10, { id: 3, type: { id: 10, accrual: true } });

    function startTable(component: TransactionsTabComponent) {
      component.paginator = TestBed.runInInjectionContext(() => new MatPaginator());
      component.paginator.ngOnInit();
      component.sort = new MatSort();
      component.sort.ngOnInit();
      component.ngOnInit();
    }

    describe('Deferred charge transactions', () => {
      const deferredCharge = transaction(50, { type: { id: 50, code: 'loanTransactionType.deferredCharge' } });
      const amortization = transaction(51, {
        type: { id: 51, code: 'loanTransactionType.deferredChargeAmortization' }
      });
      const adjustment = transaction(52, {
        type: { id: 52, code: 'loanTransactionType.deferredChargeAmortizationAdjustment' }
      });

      it('can be opened from the list', () => {
        const component = createComponent();

        [
          deferredCharge,
          amortization,
          adjustment
        ].forEach((row) => expect(component.showTransaction(row)).toBe(true));
      });

      it('hides the amortization, but not the deferred charge, together with the accruals', () => {
        const component = createComponent(false, undefined, undefined, {
          transactions: [
            deferredCharge,
            amortization,
            adjustment
          ]
        });
        startTable(component);
        expect(component.dataSource.data).toEqual([deferredCharge]);

        component.hideAccrualsParam.setValue(false);
        component.onFilterChange();
        expect(component.dataSource.data).toHaveLength(3);
      });
    });

    it('hides accruals and accrual-like transactions on the first render, keeping repayments and disbursements', () => {
      const disbursement = transaction(1);
      const repayment = transaction(2);
      const reversedRepayment = transaction(2, { manuallyReversed: true });
      const amortization = transaction(45, { type: { id: 45, code: 'loanTransactionType.discountFeeAmortization' } });
      const transactions = [
        disbursement,
        accrual(),
        repayment,
        amortization,
        reversedRepayment
      ];
      const component = createComponent(false, undefined, undefined, { transactions });

      startTable(component);

      expect(component.hideAccrualsParam.value).toBe(true);
      expect(component.hideReversedParam.value).toBe(false);
      expect(component.dataSource.data).toEqual([
        disbursement,
        repayment,
        reversedRepayment
      ]);
      expect(component.transactionsData).toBe(transactions);
      expect(component.transactionsData).toHaveLength(5);
    });

    it.each([
      'Transfer in progress',
      'Transfer on hold'
    ])('keeps accruals visible when the loan is %s', (value) => {
      const transactions = [
        accrual(),
        transaction(2, { reversed: true })
      ];
      const component = createComponent(false, undefined, undefined, { status: { value }, transactions });

      startTable(component);

      expect(component.checkStatus()).toBe(false);
      expect(component.dataSource.data).toEqual(transactions);
    });

    it('toggles each filter independently and in combination without changing the source', () => {
      const accrued = accrual();
      const repayment = transaction(2);
      const reversed = transaction(2, { reversed: true });
      const manuallyReversed = transaction(2, { manuallyReversed: true });
      const transactions = [
        accrued,
        repayment,
        reversed,
        manuallyReversed
      ];
      const component = createComponent(false, undefined, undefined, { transactions });
      startTable(component);
      const normalized = JSON.stringify(transactions);

      component.hideAccrualsParam.setValue(false);
      component.onFilterChange();
      expect(component.dataSource.data).toBe(transactions);

      component.hideReversedParam.setValue(true);
      component.onFilterChange();
      expect(component.dataSource.data).toEqual([
        accrued,
        repayment
      ]);

      component.hideAccrualsParam.setValue(true);
      component.onFilterChange();
      expect(component.dataSource.data).toEqual([repayment]);

      component.hideReversedParam.setValue(false);
      component.onFilterChange();
      expect(component.dataSource.data).toEqual([
        repayment,
        reversed,
        manuallyReversed
      ]);
      expect(component.transactionsData).toBe(transactions);
      expect(JSON.stringify(component.transactionsData)).toBe(normalized);
    });

    it('reapplies the selected filters when the term loan transactions are refreshed', () => {
      const component = createComponent();
      startTable(component);
      component.hideAccrualsParam.setValue(false);
      component.hideReversedParam.setValue(true);
      component.onFilterChange();
      const accrued = accrual();
      component.transactionsData = [
        accrued,
        transaction(2, { reversed: true })
      ];

      component.setLoanTransactions();

      expect(component.dataSource.data).toEqual([accrued]);
      expect(accrued.date).toBeInstanceOf(Date);
    });

    it('keeps Working Capital filters and backend totals when another page arrives', () => {
      const page = new Subject<{ content: LoanTransaction[]; totalElements: number; totalPages: number }>();
      loansServiceStub.getWorkingCapitalTransactions = jest.fn().mockReturnValue(page);
      const firstRepayment = transaction(2);
      const component = createComponent(
        true,
        undefined,
        undefined,
        {},
        {
          content: [
            accrual(),
            firstRepayment
          ],
          totalElements: 101,
          totalPages: 2
        }
      );
      startTable(component);
      expect(component.dataSource.data).toEqual([firstRepayment]);
      expect(loansServiceStub.getWorkingCapitalTransactions).not.toHaveBeenCalled();

      component.paginator.nextPage();
      component.hideReversedParam.setValue(true);
      component.onFilterChange();
      const hiddenPage = [
        accrual(),
        transaction(2, { reversed: true })
      ];
      page.next({ content: hiddenPage, totalElements: 102, totalPages: 2 });

      expect(loansServiceStub.getWorkingCapitalTransactions).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.getWorkingCapitalTransactions).toHaveBeenCalledWith('1', 1, 50);
      expect(component.dataSource.data).toEqual([]);
      expect(component.transactionsData).toBe(hiddenPage);
      expect(component.paginator.pageIndex).toBe(1);
      expect(component.paginator.length).toBe(102);
      expect(component.totalPages).toBe(2);
      expect(component.dataSource.paginator).toBeUndefined();
    });

    it('keeps sorting and moves to a valid term loan page when the row count shrinks', async () => {
      const disbursement = transaction(1, { id: 1 });
      const repayment = transaction(2, { id: 2 });
      const component = createComponent(false, undefined, undefined, {
        transactions: [
          accrual(),
          disbursement,
          repayment
        ]
      });
      startTable(component);
      component.paginator.pageSize = 2;
      component.sort.sort({ id: 'id', start: 'desc', disableClear: false });
      component.hideAccrualsParam.setValue(false);
      component.onFilterChange();
      await Promise.resolve();
      component.paginator.nextPage();
      expect(component.paginator.pageIndex).toBe(1);

      component.hideAccrualsParam.setValue(true);
      component.onFilterChange();
      await Promise.resolve();

      expect(component.paginator.pageIndex).toBe(0);
      expect(component.paginator.length).toBe(2);
      const rendered = jest.fn();
      const subscription = component.dataSource.connect().subscribe(rendered);
      expect(rendered).toHaveBeenLastCalledWith([
        repayment,
        disbursement
      ]);
      subscription.unsubscribe();
    });
  });

  describe('Term Loan row actions', () => {
    it('offers both actions on a repayment', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(2))).toBe(true);
      expect(component.allowAdjustTransaction(transaction(2))).toBe(true);
    });

    it('offers only the reversal on a goodwill credit', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(23))).toBe(true);
      expect(component.allowAdjustTransaction(transaction(23))).toBe(false);
    });

    it('offers no action on types the adjust command rejects', () => {
      const component = createComponent();

      // Charge payment, income posting, interest refund and fee refund used to
      // be offered by the previous blacklist and failed on submit.
      [
        17,
        19,
        33,
        49,
        50,
        51,
        52
      ].forEach((typeId) => {
        expect(component.allowUndoTransaction(transaction(typeId))).toBe(false);
        expect(component.allowAdjustTransaction(transaction(typeId))).toBe(false);
      });
    });

    it('offers Create Fee Refund on MIR without a linked fee refund', () => {
      const component = createComponent();
      component.transactionsData = [
        transaction(21, { id: 10, type: { id: 21, code: 'loanTransactionType.merchantIssuedRefund' } })
      ];

      expect(
        component.canCreateFeeRefund(
          transaction(21, { id: 10, type: { id: 21, code: 'loanTransactionType.merchantIssuedRefund' } })
        )
      ).toBe(true);
    });

    it('hides Create Fee Refund when a non-reversed fee refund already links to the MIR', () => {
      const component = createComponent();
      const mir = transaction(21, {
        id: 10,
        type: { id: 21, code: 'loanTransactionType.merchantIssuedRefund' }
      });
      const feeRefund = transaction(49, {
        id: 11,
        type: { id: 49, code: 'loanTransactionType.feeRefund', feeRefund: true },
        transactionRelations: [{ relationType: 'RELATED', toLoanTransaction: 10 }]
      });
      component.transactionsData = [
        mir,
        feeRefund
      ];

      expect(component.canCreateFeeRefund(mir)).toBe(false);
    });

    it('offers only the reversal on a chargeback of a progressive loan', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(25))).toBe(true);
      expect(component.allowAdjustTransaction(transaction(25))).toBe(false);
    });

    it('offers no action on a chargeback of a cumulative loan', () => {
      const component = createComponent(false, 'loanStatusType.active', 'CUMULATIVE');

      expect(component.allowUndoTransaction(transaction(25))).toBe(false);
      expect(component.allowAdjustTransaction(transaction(25))).toBe(false);
    });

    it('keeps the reversal on a write-off, which has its own command', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(6, { type: { id: 6, writeOff: true } }))).toBe(true);
    });

    it('offers no action on an already reversed transaction', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(2, { manuallyReversed: true }))).toBe(false);
      expect(component.allowAdjustTransaction(transaction(2, { manuallyReversed: true }))).toBe(false);
    });

    it('offers no action on a transaction linked to a chargeback', () => {
      const component = createComponent();
      const linked = transaction(2, { transactionRelations: [{ relationType: 'CHARGEBACK', amount: 10 }] });

      expect(component.allowUndoTransaction(linked)).toBe(false);
      expect(component.allowAdjustTransaction(linked)).toBe(false);
    });

    it('names the reversal after the command that performs it', () => {
      const component = createComponent();

      expect(component.undoLabelKey(transaction(2))).toBe('labels.buttons.Reverse');
      expect(component.undoLabelKey(transaction(6, { type: { id: 6, writeOff: true } }))).toBe(
        'tooltips.Undo Transaction'
      );
    });
  });

  describe('Term Loan reversal', () => {
    it('posts the adjust command with a zero amount and the trimmed dialog fields', () => {
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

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
      expect(payload.reversalExternalId).toBe('rev-1');
    });

    it('omits the optional fields when the dialog is submitted empty', () => {
      dialogResult = { data: { value: { note: '', reversalExternalId: '' } } };
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      const payload = loansServiceStub.executeLoansAccountTransactionsCommand.mock.calls[0][2];
      expect(Object.keys(payload).sort()).toEqual([
        'dateFormat',
        'locale',
        'transactionAmount',
        'transactionDate'
      ]);
    });

    it('warns in the dialog that the reversal reopens an overpaid loan', () => {
      const component = createComponent(false, 'loanStatusType.overpaid');

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(dialogStub.open.mock.calls[0][1].data.warning).toBe(
        'labels.dialogContext.This will reopen the loan account'
      );
    });

    it('shows no warning while the loan is still open', () => {
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(dialogStub.open.mock.calls[0][1].data.warning).toBeUndefined();
    });

    it('sends nothing when the dialog is dismissed', () => {
      dialogResult = undefined;
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(loansServiceStub.executeLoansAccountTransactionsCommand).not.toHaveBeenCalled();
    });

    it('marks the row reversed and reloads once the reversal ran', () => {
      const component = createComponent();
      const row = transaction(2);

      component.undoTransaction(row, { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(row.manuallyReversed).toBe(true);
      expect(routerStub.navigateByUrl).toHaveBeenCalled();
      expect(alertServiceStub.alert).not.toHaveBeenCalled();
    });

    it('keeps the row and says the reversal was sent for approval when maker-checker holds it', () => {
      loansServiceStub.executeLoansAccountTransactionsCommand.mockReturnValue(of(heldResponse));
      const component = createComponent();
      const row = transaction(2);

      component.undoTransaction(row, { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(row.manuallyReversed).toBe(false);
      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
      expect(alertServiceStub.alert).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'Pending Approval', message: 'labels.text.Request sent for approval' })
      );
    });
  });

  describe('Working Capital adjust by difference', () => {
    it('offers the entry on every type the delta based command accepts', () => {
      const component = createComponent(true);

      [
        2,
        22,
        23,
        26
      ].forEach((typeId) => {
        expect(component.allowAdjustByDeltaTransaction(transaction(typeId))).toBe(true);
      });
    });

    it('offers no entry on a type the command rejects or on a reversed transaction', () => {
      const component = createComponent(true);

      expect(component.allowAdjustByDeltaTransaction(transaction(44))).toBe(false);
      expect(component.allowAdjustByDeltaTransaction(transaction(2, { reversed: true }))).toBe(false);
    });

    it('offers no entry on a Term Loan, which has no delta based command', () => {
      expect(createComponent(false).allowAdjustByDeltaTransaction(transaction(2))).toBe(false);
    });

    it('gates the entry with the permission the backend derives for the command', () => {
      expect(createComponent(true).adjustByDeltaPermission).toBe('ADJUSTBYDELTA_WORKINGCAPITALLOANTRANSACTION');
    });

    it('opens the delta route of the adjust form with the product type the resolvers read', () => {
      const component = createComponent(true);

      component.adjustTransactionByDelta(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          77,
          'adjust-by-delta'
        ],
        expect.objectContaining({ queryParams: { productType: 'workingCapital' } })
      );
    });
  });

  describe('Working Capital row actions', () => {
    it('keeps its own reversal rules instead of the adjust command gate', () => {
      const component = createComponent(true);

      // Charge payment is rejected by the Term Loan adjust command but stays
      // available on Working Capital, which reverses through its own endpoint.
      expect(component.allowUndoTransaction(transaction(17))).toBe(true);
      expect(component.allowUndoTransaction(transaction(1, { type: { id: 1, disbursement: true } }))).toBe(false);
    });

    it('offers the adjust action on a repayment', () => {
      const component = createComponent(true);

      expect(component.allowAdjustTransaction(transaction(2))).toBe(true);
    });

    it('offers the adjust action on the other types its adjust command routes', () => {
      const component = createComponent(true);

      // Payout refund, goodwill credit and charge adjustment go through the
      // same repayment like adjustment as a repayment. The charge adjustment
      // entry adjusts the transaction the charge adjustment created, not the
      // charge itself.
      [
        22,
        23,
        26
      ].forEach((typeId) => {
        expect(component.allowAdjustTransaction(transaction(typeId))).toBe(true);
      });
    });

    it('offers no adjust action on a disbursement, a waived charge or a discount fee', () => {
      const component = createComponent(true);

      [
        1,
        9,
        44
      ].forEach((typeId) => {
        expect(component.allowAdjustTransaction(transaction(typeId))).toBe(false);
      });
    });

    it('offers no adjust action on an already reversed repayment', () => {
      const component = createComponent(true);

      expect(component.allowAdjustTransaction(transaction(2, { reversed: true }))).toBe(false);
    });

    it('offers the discount fee adjustment on a discount fee while the pool lasts', () => {
      const component = createComponent(true, 'loanStatusType.active', 'PROGRESSIVE', {
        status: { code: 'loanStatusType.active', value: 'Active', active: true },
        discountFee: 400
      });

      expect(component.allowDiscountFeeAdjustment(transaction(44))).toBe(true);
      // Its own command, so the adjust entry stays hidden for the same row.
      expect(component.allowAdjustTransaction(transaction(44))).toBe(false);
    });

    it('offers no discount fee adjustment once the pool is exhausted', () => {
      const component = createComponent(true, 'loanStatusType.active', 'PROGRESSIVE', {
        status: { code: 'loanStatusType.active', value: 'Active', active: true },
        discountFee: 0
      });

      expect(component.allowDiscountFeeAdjustment(transaction(44))).toBe(false);
    });

    it('opens the discount fee adjustment form with the product type the resolvers read', () => {
      const component = createComponent(true, 'loanStatusType.active', 'PROGRESSIVE', {
        status: { code: 'loanStatusType.active', value: 'Active', active: true },
        discountFee: 400
      });

      component.discountFeeAdjustment(transaction(44), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          77,
          'discount-fee-adjustment'
        ],
        expect.objectContaining({ queryParams: { productType: 'workingCapital' } })
      );
    });

    it('gates the adjust action with the Working Capital permission', () => {
      expect(createComponent(true).adjustPermission).toBe('ADJUST_WORKINGCAPITALLOANTRANSACTION');
      expect(createComponent(false).adjustPermission).toBe('ADJUST_LOAN');
    });

    it('gates the undo action with the permission of the command it posts', () => {
      const writeOff = transaction(6, { type: { id: 6, code: 'loanTransactionType.writeOff' } });

      expect(createComponent(true).undoPermission(transaction(2))).toBe('UNDO_WORKINGCAPITALLOANTRANSACTION');
      expect(createComponent(true).undoPermission(writeOff)).toBe('UNDOWRITEOFF_WORKINGCAPITALLOAN');
      expect(createComponent(false).undoPermission(transaction(2))).toBe('ADJUST_LOAN');
    });

    it('opens the adjust form with the product type the resolvers read', () => {
      const component = createComponent(true);

      component.adjustTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          77,
          'edit'
        ],
        expect.objectContaining({ queryParams: { productType: 'workingCapital' } })
      );
    });
  });

  describe('account transfer transactions', () => {
    const transfer = { id: 9, reversed: false };
    const clickEvent = () => ({ stopPropagation: jest.fn() }) as unknown as MouseEvent;

    it('offers neither undo nor adjust on one side of a transfer, which the backend rejects', () => {
      const component = createComponent();
      const row = transaction(2, { transfer });

      expect(component.isAccountTransfer(row)).toBe(true);
      expect(component.allowUndoTransaction(row)).toBe(false);
      expect(component.allowAdjustTransaction(row)).toBe(false);
    });

    it('keeps undo and adjust on a repayment without a transfer', () => {
      const component = createComponent();
      const row = transaction(2, { transfer: null });

      expect(component.isAccountTransfer(row)).toBe(false);
      expect(component.allowUndoTransaction(row)).toBe(true);
      expect(component.allowAdjustTransaction(row)).toBe(true);
      expect(component.allowUndoAccountTransfer(row)).toBe(false);
    });

    it('offers no adjustment by difference on a Working Capital transfer', () => {
      const component = createComponent(true);
      const row = transaction(2, { reversed: false, transfer });

      expect(component.allowAdjustTransaction(row)).toBe(false);
      expect(component.allowAdjustByDeltaTransaction(row)).toBe(false);
    });

    it('offers Undo Account Transfer only while the transfer is in effect', () => {
      const component = createComponent();

      expect(component.allowUndoAccountTransfer(transaction(2, { transfer }))).toBe(true);
      expect(component.allowUndoAccountTransfer(transaction(2, { transfer: { id: 9, reversed: true } }))).toBe(false);
      expect(component.allowUndoAccountTransfer(transaction(2, { transfer, manuallyReversed: true }))).toBe(false);
    });

    it('offers no Undo Account Transfer on a disbursement to savings, which the backend cannot undo', () => {
      const component = createComponent();
      const disbursement = transaction(1, {
        type: { id: 1, code: 'loanTransactionType.disbursement', value: 'Disbursement', disbursement: true },
        transfer
      });

      expect(component.isAccountTransfer(disbursement)).toBe(true);
      expect(component.allowUndoAccountTransfer(disbursement)).toBe(false);
    });

    it('opens a refund of an advance payment but offers no undo for it', () => {
      const component = createComponent();

      expect(component.showTransaction(transaction(18))).toBe(true);
      expect(component.allowUndoTransaction(transaction(18))).toBe(false);
      expect(component.allowUndoAccountTransfer(transaction(18, { transfer }))).toBe(false);
    });

    it('opens the account transfer when a transfer row is clicked', () => {
      const component = createComponent();

      component.openTransaction(transaction(2, { transfer }));

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          '../transfer-funds',
          'account-transfers',
          9
        ],
        expect.objectContaining({ relativeTo: expect.anything() })
      );
    });

    it('opens the transaction itself when a row without a transfer is clicked', () => {
      const component = createComponent();

      component.openTransaction(transaction(2));

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [77],
        expect.objectContaining({ relativeTo: expect.anything() })
      );
    });

    it('undoes the whole transfer once confirmed and reloads the loan', () => {
      dialogResult = { confirm: true };
      const component = createComponent();
      const event = clickEvent();

      component.undoAccountTransfer(transaction(2, { transfer }), event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(accountTransfersServiceStub.undoAccountTransfer).toHaveBeenCalledWith(9);
      expect(loansServiceStub.executeLoansAccountTransactionsCommand).not.toHaveBeenCalled();
      expect(routerStub.navigateByUrl).toHaveBeenCalled();
    });

    it('says the transfer undo was sent for approval and keeps the loan when maker-checker holds it', () => {
      dialogResult = { confirm: true };
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(of(heldResponse));
      const component = createComponent();

      component.undoAccountTransfer(transaction(2, { transfer }), clickEvent());

      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
      expect(alertServiceStub.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    });

    it('does nothing when the confirmation is dismissed', () => {
      dialogResult = undefined;
      const component = createComponent();

      component.undoAccountTransfer(transaction(2, { transfer }), clickEvent());

      expect(accountTransfersServiceStub.undoAccountTransfer).not.toHaveBeenCalled();
    });

    it('stays on the loan when undoing the transfer fails', () => {
      dialogResult = { confirm: true };
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(throwError(() => new Error('API error')));
      const component = createComponent();

      expect(() => component.undoAccountTransfer(transaction(2, { transfer }), clickEvent())).not.toThrow();
      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
    });
  });
});
