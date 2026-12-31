/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { AdvanceRefundLoan, AdvanceRefundSavingsAccount } from 'app/loans/models/loan-advance-refund.model';
import { earliestRefundDate, refundTargetAccounts, refundableAdvance } from './advance-refund';

describe('advance refund rules', () => {
  describe('refundableAdvance', () => {
    it('returns what Fineract reports as paid in advance', () => {
      expect(refundableAdvance({ paidInAdvance: { paidInAdvance: 500 } })).toBe(500);
    });

    it('is zero without an advance payment', () => {
      expect(refundableAdvance({ paidInAdvance: { paidInAdvance: 0 } })).toBe(0);
      expect(refundableAdvance({ paidInAdvance: { paidInAdvance: null } })).toBe(0);
      expect(refundableAdvance({})).toBe(0);
      expect(refundableAdvance(null)).toBe(0);
    });
  });

  describe('refundTargetAccounts', () => {
    const account = (overrides: Partial<AdvanceRefundSavingsAccount> = {}): AdvanceRefundSavingsAccount => ({
      id: 1,
      accountNo: '000000001',
      status: { active: true },
      currency: { code: 'USD' },
      depositType: { id: 100 },
      ...overrides
    });

    it('keeps an active savings account in the loan currency', () => {
      expect(refundTargetAccounts([account()], 'USD')).toHaveLength(1);
    });

    it.each([
      [
        'is not active',
        { status: { active: false } }
      ],
      [
        'has another currency',
        { currency: { code: 'EUR' } }
      ],
      [
        'is a fixed deposit',
        { depositType: { id: 200 } }
      ],
      [
        'is blocked',
        { subStatus: { block: true } }
      ],
      [
        'is blocked for deposits',
        { subStatus: { blockCredit: true } }
      ]
    ])('leaves out an account that %s', (_reason, overrides) => {
      expect(refundTargetAccounts([account(overrides)], 'USD')).toEqual([]);
    });

    it('accepts a missing list', () => {
      expect(refundTargetAccounts(null, 'USD')).toEqual([]);
    });
  });

  describe('earliestRefundDate', () => {
    const parseDate = (value: number[] | string): Date => {
      const [
        year,
        month,
        day
      ] = value as number[];
      return new Date(year, month - 1, day);
    };
    const on = (day: number): number[] => [
      2026,
      12,
      day
    ];
    const loan = (overrides: Partial<AdvanceRefundLoan>): AdvanceRefundLoan => ({ id: 1, ...overrides });

    it('is the date of the latest payment or refund', () => {
      const transactions = [
        { type: { id: 1 }, date: on(1), amount: 1200 },
        { type: { id: 2 }, date: on(10), amount: 500 },
        { type: { id: 18 }, date: on(12), amount: 100 },
        { type: { id: 10 }, date: on(20), amount: 5 }
      ];

      expect(earliestRefundDate(loan({ transactions }), parseDate)).toEqual(new Date(2026, 11, 12));
    });

    it('ignores reversed payments', () => {
      const transactions = [
        { type: { id: 2 }, date: on(10), amount: 500 },
        { type: { id: 2 }, date: on(15), amount: 500, manuallyReversed: true }
      ];

      expect(earliestRefundDate(loan({ transactions }), parseDate)).toEqual(new Date(2026, 11, 10));
    });

    it('is not before the charge-off', () => {
      const transactions = [{ type: { id: 2 }, date: on(10), amount: 500 }];

      expect(
        earliestRefundDate(loan({ transactions, chargedOff: true, timeline: { chargedOffOnDate: on(14) } }), parseDate)
      ).toEqual(new Date(2026, 11, 14));
    });

    it('is open without payments', () => {
      expect(earliestRefundDate(loan({}), parseDate)).toBeNull();
    });
  });
});
