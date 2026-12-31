/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanTransactionType } from 'app/loans/models/loan-transaction-type.model';
import {
  adjustmentReopensLoan,
  canAdjustLoanTransaction,
  canAdjustWorkingCapitalDiscountFee,
  canAdjustWorkingCapitalTransaction,
  canReverseLoanTransaction,
  canUndoLoanAccountTransfer,
  isAccountTransferTransaction,
  isReverseOnlyLoanTransaction,
  loanAllowsReversal
} from './loan-transaction-adjust.helper';

/** Only the id is read by the gates, so the rest of the type is irrelevant here. */
function transactionType(id: number): LoanTransactionType {
  return { id } as LoanTransactionType;
}

describe('LoanTransactionAdjustHelper', () => {
  const bothModes = [
    [
      'REPAYMENT',
      2
    ],
    [
      'WAIVE_INTEREST',
      4
    ],
    [
      'WAIVE_CHARGES',
      9
    ],
    [
      'ACCRUAL',
      10
    ],
    [
      'CREDIT_BALANCE_REFUND',
      20
    ],
    [
      'CHARGE_REFUND',
      24
    ],
    [
      'CHARGE_ADJUSTMENT',
      26
    ],
    [
      'DOWN_PAYMENT',
      28
    ],
    [
      'INTEREST_PAYMENT_WAIVER',
      31
    ],
    [
      'ACCRUAL_ACTIVITY',
      32
    ],
    [
      'ACCRUAL_ADJUSTMENT',
      34
    ]
  ];

  const reverseOnly = [
    [
      'MERCHANT_ISSUED_REFUND',
      21
    ],
    [
      'PAYOUT_REFUND',
      22
    ],
    [
      'GOODWILL_CREDIT',
      23
    ],
    [
      'CHARGEBACK',
      25
    ],
    [
      'CAPITALIZED_INCOME',
      35
    ],
    [
      'CAPITALIZED_INCOME_ADJUSTMENT',
      37
    ],
    [
      'BUY_DOWN_FEE',
      40
    ],
    [
      'BUY_DOWN_FEE_ADJUSTMENT',
      41
    ]
  ];

  const noAction = [
    [
      'DISBURSEMENT',
      1
    ],
    [
      'WRITEOFF',
      6
    ],
    [
      'RECOVERY_REPAYMENT',
      8
    ],
    [
      'REFUND',
      16
    ],
    [
      'CHARGE_PAYMENT',
      17
    ],
    [
      'INCOME_POSTING',
      19
    ],
    [
      'CHARGE_OFF',
      27
    ],
    [
      'REAGE',
      29
    ],
    [
      'REAMORTIZE',
      30
    ],
    [
      'INTEREST_REFUND',
      33
    ],
    [
      'FEE_REFUND',
      49
    ],
    [
      'CAPITALIZED_INCOME_AMORTIZATION',
      36
    ],
    [
      'CONTRACT_TERMINATION',
      38
    ],
    [
      'BUY_DOWN_FEE_AMORTIZATION',
      42
    ],
    [
      'DISCOUNT_FEE',
      44
    ],
    [
      'DISCOUNT_FEE_ADJUSTMENT',
      46
    ]
  ];

  describe.each(bothModes)('%s', (_name, id: number) => {
    it('can be reversed and adjusted', () => {
      expect(canReverseLoanTransaction(transactionType(id), false)).toBe(true);
      expect(canAdjustLoanTransaction(transactionType(id), false)).toBe(true);
      expect(isReverseOnlyLoanTransaction(transactionType(id))).toBe(false);
    });

    it('offers no action once reversed', () => {
      expect(canReverseLoanTransaction(transactionType(id), true)).toBe(false);
      expect(canAdjustLoanTransaction(transactionType(id), true)).toBe(false);
    });
  });

  describe.each(reverseOnly)('%s', (_name, id: number) => {
    it('can be reversed but not adjusted', () => {
      expect(canReverseLoanTransaction(transactionType(id), false)).toBe(true);
      expect(canAdjustLoanTransaction(transactionType(id), false)).toBe(false);
      expect(isReverseOnlyLoanTransaction(transactionType(id))).toBe(true);
    });

    it('offers no action once reversed', () => {
      expect(canReverseLoanTransaction(transactionType(id), true)).toBe(false);
    });
  });

  describe.each(noAction)('%s', (_name, id: number) => {
    it('offers neither action', () => {
      expect(canReverseLoanTransaction(transactionType(id), false)).toBe(false);
      expect(canAdjustLoanTransaction(transactionType(id), false)).toBe(false);
    });
  });

  describe('loan schedule type', () => {
    it('allows reversing a chargeback on a progressive loan', () => {
      expect(loanAllowsReversal(transactionType(25), { code: 'PROGRESSIVE' })).toBe(true);
    });

    it('rejects reversing a chargeback on a cumulative loan', () => {
      expect(loanAllowsReversal(transactionType(25), { code: 'CUMULATIVE' })).toBe(false);
    });

    it('rejects reversing a chargeback when the schedule type is unknown', () => {
      expect(loanAllowsReversal(transactionType(25), undefined)).toBe(false);
    });

    it('does not restrict other types on a cumulative loan', () => {
      expect(loanAllowsReversal(transactionType(2), { code: 'CUMULATIVE' })).toBe(true);
    });
  });

  describe('Working Capital', () => {
    it('can re-submit a repayment with a new amount', () => {
      expect(canAdjustWorkingCapitalTransaction(transactionType(2), false)).toBe(true);
    });

    it('offers no adjustment once the repayment is reversed', () => {
      expect(canAdjustWorkingCapitalTransaction(transactionType(2), true)).toBe(false);
    });

    it.each([
      [
        'PAYOUT_REFUND',
        22
      ],
      [
        'GOODWILL_CREDIT',
        23
      ],
      [
        'CHARGE_ADJUSTMENT',
        26
      ]
    ])('re-submits %s with a new amount, as the adjust command accepts it', (_name, id: number) => {
      expect(canAdjustWorkingCapitalTransaction(transactionType(id), false)).toBe(true);
    });

    it.each([
      [
        'DISBURSEMENT',
        1
      ],
      [
        'WAIVE_CHARGES',
        9
      ],
      [
        'DISCOUNT_FEE',
        44
      ]
    ])('never offers the adjustment on %s', (_name, id: number) => {
      expect(canAdjustWorkingCapitalTransaction(transactionType(id), false)).toBe(false);
    });
  });

  describe('Working Capital Discount Fee Adjustment', () => {
    const activeLoan = { active: true };
    const discountFee = transactionType(44);

    it('offers the adjustment on an active discount fee of an open loan', () => {
      expect(canAdjustWorkingCapitalDiscountFee(discountFee, false, activeLoan)).toBe(true);
    });

    it('matches the discount fee by code when the payload carries no id', () => {
      const byCode = { code: 'loanTransactionType.discountFee' } as LoanTransactionType;

      expect(canAdjustWorkingCapitalDiscountFee(byCode, false, activeLoan)).toBe(true);
    });

    it('offers nothing once the discount fee is reversed', () => {
      expect(canAdjustWorkingCapitalDiscountFee(discountFee, true, activeLoan)).toBe(false);
    });

    it('offers nothing on a loan that is no longer open', () => {
      expect(canAdjustWorkingCapitalDiscountFee(discountFee, false, { active: false })).toBe(false);
      expect(canAdjustWorkingCapitalDiscountFee(discountFee, false, null)).toBe(false);
    });

    it.each([
      [
        'REPAYMENT',
        2
      ],
      [
        'DISCOUNT_FEE_ADJUSTMENT',
        46
      ]
    ])('offers nothing on %s, which is not a discount fee', (_name, id: number) => {
      expect(canAdjustWorkingCapitalDiscountFee(transactionType(id), false, activeLoan)).toBe(false);
    });

    it('stays out of the adjust command, which the backend rejects for a discount fee', () => {
      expect(canAdjustWorkingCapitalTransaction(discountFee, false)).toBe(false);
    });
  });

  describe('adjustmentReopensLoan', () => {
    it('warns on a loan closed with its obligations met', () => {
      expect(adjustmentReopensLoan({ code: 'loanStatusType.closed.obligations.met' })).toBe(true);
    });

    it('warns on an overpaid loan', () => {
      expect(adjustmentReopensLoan({ code: 'loanStatusType.overpaid' })).toBe(true);
    });

    it('stays quiet on a loan that is still open', () => {
      expect(adjustmentReopensLoan({ code: 'loanStatusType.active' })).toBe(false);
    });

    it('stays quiet when the status is missing', () => {
      expect(adjustmentReopensLoan(null)).toBe(false);
      expect(adjustmentReopensLoan(undefined)).toBe(false);
      expect(adjustmentReopensLoan({})).toBe(false);
    });
  });

  describe('isAccountTransferTransaction', () => {
    it('is true for one side of an account transfer', () => {
      expect(isAccountTransferTransaction({ transfer: { id: 9 } })).toBe(true);
      expect(isAccountTransferTransaction({ transfer: { id: 0 } })).toBe(true);
    });

    it('is false without a transfer', () => {
      expect(isAccountTransferTransaction({})).toBe(false);
      expect(isAccountTransferTransaction({ transfer: null })).toBe(false);
      expect(isAccountTransferTransaction({ transfer: {} })).toBe(false);
      expect(isAccountTransferTransaction(null)).toBe(false);
      expect(isAccountTransferTransaction(undefined)).toBe(false);
    });
  });

  describe('canUndoLoanAccountTransfer', () => {
    const repayment = { id: 2, repayment: true, code: 'loanTransactionType.repayment' };
    const disbursement = { id: 1, disbursement: true, code: 'loanTransactionType.disbursement' };

    it('allows undoing a transfer that is still in effect', () => {
      expect(canUndoLoanAccountTransfer({ type: repayment, transfer: { id: 9, reversed: false } })).toBe(true);
    });

    it('refuses a disbursement to savings, which the backend cannot undo', () => {
      expect(canUndoLoanAccountTransfer({ type: disbursement, transfer: { id: 9, reversed: false } })).toBe(false);
      // Matched by code too, for payloads without the type flags.
      expect(
        canUndoLoanAccountTransfer({
          type: { code: 'loanTransactionType.disbursement' },
          transfer: { id: 9, reversed: false }
        })
      ).toBe(false);
    });

    it('refuses a refund of an advance payment, which the backend cannot reverse', () => {
      const transfer = { id: 9, reversed: false };
      expect(canUndoLoanAccountTransfer({ type: { id: 18, refundForActiveLoans: true }, transfer })).toBe(false);
      expect(canUndoLoanAccountTransfer({ type: { id: 18 }, transfer })).toBe(false);
    });

    it('refuses a reversed transfer or transaction, and a transaction without a transfer', () => {
      expect(canUndoLoanAccountTransfer({ type: repayment, transfer: { id: 9, reversed: true } })).toBe(false);
      expect(canUndoLoanAccountTransfer({ type: repayment, transfer: { id: 9 }, manuallyReversed: true })).toBe(false);
      expect(canUndoLoanAccountTransfer({ type: repayment, transfer: null })).toBe(false);
      expect(canUndoLoanAccountTransfer(undefined)).toBe(false);
    });
  });
});
