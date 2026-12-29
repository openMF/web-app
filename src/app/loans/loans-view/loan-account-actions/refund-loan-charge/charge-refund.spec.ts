/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChargeRefundLoan, RefundableLoanCharge } from 'app/loans/models/loan-charge-refund.model';
import { chargeRefundOptions, loanAllowsChargeRefund } from './charge-refund';

describe('charge refund', () => {
  const refund = (chargeId: number, amount: number, extra: object = {}, installmentNumber?: number) => ({
    type: { chargeRefund: true },
    loanChargePaidByList: [{ chargeId, amount: -amount, installmentNumber }],
    ...extra
  });
  const repayment = (chargeId: number, amount: number) => ({
    type: { chargeRefund: false },
    loanChargePaidByList: [{ chargeId, amount }]
  });
  const loan = (transactions: object[]): ChargeRefundLoan => ({
    transactions,
    repaymentSchedule: {
      periods: [
        {},
        ...[
          1,
          2,
          3,
          4
        ].map((period) => ({ period, dueDate: [
            2026,
            10 + period,
            1
          ] }))
      ]
    }
  });

  describe('of a fee that is paid once', () => {
    const fee: RefundableLoanCharge = { id: 12, amountPaid: 50, chargeTimeType: { id: 2 } };

    it('allows what was paid', () => {
      expect(chargeRefundOptions(fee, loan([repayment(12, 50)]))).toEqual({
        refundable: 50,
        refunded: 0,
        installments: null
      });
    });

    it('takes off earlier refunds of this charge only', () => {
      const options = chargeRefundOptions(
        fee,
        loan([
          refund(12, 20),
          refund(12, 0.1),
          refund(99, 5)
        ])
      );

      expect(options).toMatchObject({ refundable: 29.9, refunded: 20.1 });
    });

    it('does not count a refund that was undone', () => {
      expect(chargeRefundOptions(fee, loan([refund(12, 20, { manuallyReversed: true })])).refundable).toBe(50);
    });

    it('allows nothing for an unpaid or fully refunded fee', () => {
      expect(chargeRefundOptions({ ...fee, amountPaid: 0 }, loan([])).refundable).toBe(0);
      expect(chargeRefundOptions(fee, loan([refund(12, 50)])).refundable).toBe(0);
    });
  });

  describe('of an installment fee', () => {
    // Installments 1 and 2 are paid, 3 is partly paid and 4 is not paid. The server lists only 3 and 4.
    const fee: RefundableLoanCharge = {
      id: 11,
      amountPaid: 24,
      amountOrPercentage: 10,
      chargeTimeType: { id: 8 },
      chargeCalculationType: { id: 1 },
      installmentChargeData: [
        { installmentNumber: 3, amount: 10, amountOutstanding: 6 },
        { installmentNumber: 4, amount: 10, amountOutstanding: 10 }
      ]
    };
    const refundables = (charge: RefundableLoanCharge, transactions: object[]) =>
      chargeRefundOptions(charge, loan(transactions)).installments?.map((row) => [
        row.installmentNumber,
        row.refundable
      ]);

    it('offers the paid and partly paid installments', () => {
      expect(refundables(fee, [])).toEqual([
        [
          1,
          10
        ],
        [
          2,
          10
        ],
        [
          3,
          4
        ]
      ]);
    });

    it('takes off earlier refunds per installment', () => {
      expect(
        refundables(fee, [
          refund(11, 4, {}, 1),
          refund(11, 10, {}, 2)
        ])
      ).toEqual([
        [
          1,
          6
        ],
        [
          3,
          4
        ]
      ]);
    });

    it('does not offer a waived installment, unless the waiver was undone', () => {
      const waiver = (extra: object = {}) => ({
        type: { waiveCharges: true },
        loanChargePaidByList: [{ chargeId: 11, amount: 10, installmentNumber: 1 }],
        ...extra
      });

      expect(refundables(fee, [waiver()])?.map((row) => row[0])).toEqual([
        2,
        3
      ]);
      expect(refundables(fee, [waiver({ manuallyReversed: true })])?.map((row) => row[0])).toEqual([
        1,
        2,
        3
      ]);
    });

    it('limits a percentage fee to what the schedule shows as paid for the installment', () => {
      const percentageFee: RefundableLoanCharge = {
        id: 11,
        amountPaid: 3.34,
        amountOrPercentage: 1,
        chargeTimeType: { id: 8 },
        chargeCalculationType: { id: 2 },
        installmentChargeData: [{ installmentNumber: 3, amount: 1.67, amountOutstanding: 1.67 }]
      };
      const paidLoan = (transactions: object[]): ChargeRefundLoan => ({
        transactions,
        repaymentSchedule: {
          periods: [
            { period: 1, feeChargesPaid: 1.67, penaltyChargesPaid: 0 },
            { period: 2, feeChargesPaid: 1.67, penaltyChargesPaid: 0 },
            { period: 3, feeChargesPaid: 0, penaltyChargesPaid: 0 }
          ]
        }
      });
      const amounts = (charge: RefundableLoanCharge, transactions: object[]) =>
        chargeRefundOptions(charge, paidLoan(transactions)).installments?.map((row) => row.refundable);

      expect(amounts(percentageFee, [])).toEqual([
        1.67,
        1.67
      ]);
      expect(amounts(percentageFee, [refund(11, 0.67, {}, 1)])).toEqual([
        1,
        1.67
      ]);
      expect(amounts({ ...percentageFee, penalty: true }, [])).toEqual([]);
    });

    it('takes a waiver off a percentage fee when another fee was paid for the same installment', () => {
      // Amounts as the server returns them: 1% of the principal per installment, and another fee of 50 in the first.
      const percentageFee: RefundableLoanCharge = {
        id: 11,
        amountPaid: 3.34,
        amountOrPercentage: 1,
        chargeTimeType: { id: 8 },
        chargeCalculationType: { id: 2 },
        installmentChargeData: []
      };
      const amounts = (waived: number, charge: object = {}, interestOriginalDue = 0) =>
        chargeRefundOptions(
          { ...percentageFee, ...charge },
          {
            currency: { decimalPlaces: 2 },
            transactions: [
              {
                type: { waiveCharges: true },
                loanChargePaidByList: [{ chargeId: 11, amount: waived, installmentNumber: 1 }]
              }
            ],
            repaymentSchedule: {
              periods: [
                { period: 1, principalOriginalDue: 166.67, interestOriginalDue, feeChargesPaid: 50 },
                { period: 2, principalOriginalDue: 166.67, interestOriginalDue, feeChargesPaid: 1.67 }
              ]
            }
          }
        ).installments?.map((row) => [
          row.installmentNumber,
          row.refundable
        ]);

      // Fully waived.
      expect(amounts(1.67)).toEqual([
        [
          2,
          1.67
        ]
      ]);
      // 0.50 was paid before the rest was waived.
      expect(amounts(1.17)?.[0]).toEqual([
        1,
        0.5
      ]);
      // A percentage of the principal and interest, and of the interest only.
      expect(amounts(2.67, { chargeCalculationType: { id: 3 } }, 100)?.[0][0]).toBe(2);
      expect(amounts(1, { chargeCalculationType: { id: 4 } }, 100)?.[0][0]).toBe(2);
    });

    it('allows up to the paid total when the amount of an installment is not known', () => {
      expect(refundables({ ...fee, chargeCalculationType: { id: 2 } }, [])).toEqual([
        [
          1,
          24
        ],
        [
          2,
          24
        ],
        [
          3,
          4
        ]
      ]);
    });
  });

  it('is allowed on active, overpaid and closed loans with all obligations met', () => {
    expect(loanAllowsChargeRefund({ status: { active: true } })).toBe(true);
    expect(loanAllowsChargeRefund({ status: { overpaid: true } })).toBe(true);
    expect(loanAllowsChargeRefund({ status: { closedObligationsMet: true } })).toBe(true);
    expect(loanAllowsChargeRefund({ status: { active: false } })).toBe(false);
    expect(loanAllowsChargeRefund(null)).toBe(false);
  });
});
