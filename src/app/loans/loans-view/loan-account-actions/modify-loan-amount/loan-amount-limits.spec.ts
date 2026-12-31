/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanAmountLimitsLoan, LoanAmountLimitsProduct } from 'app/loans/models/loan-approved-amount.model';
import { computeLoanAmountLimits, maxApprovedAmount, roundAmount } from './loan-amount-limits';

describe('loan amount limits', () => {
  /** A multi-tranche loan of 10,000: 6,000 disbursed, 4,000 still planned. */
  const activeTrancheLoan: LoanAmountLimitsLoan = {
    proposedPrincipal: 10000,
    approvedPrincipal: 10000,
    status: { active: true },
    currency: { decimalPlaces: 2 },
    summary: { totalPrincipal: 6000 },
    disbursementDetails: [
      { principal: 6000, actualDisbursementDate: [
          2026,
          12,
          1
        ] },
      { principal: 4000, actualDisbursementDate: null }
    ]
  };

  const noOverApplied: LoanAmountLimitsProduct = { allowApprovedDisbursedAmountsOverApplied: false };

  describe('roundAmount', () => {
    it('rounds to the currency decimals the way the amount is shown', () => {
      expect(roundAmount(10500.255, 2)).toBe(10500.26);
      expect(roundAmount(10500.254, 2)).toBe(10500.25);
      expect(roundAmount(1234.5, 0)).toBe(1235);
    });

    it('is not thrown off by binary floating-point error', () => {
      expect(roundAmount(1.005, 2)).toBe(1.01);
      expect(roundAmount(0.1 + 0.2, 2)).toBe(0.3);
      expect(roundAmount(1.1, 2)).toBe(1.1);
    });

    it('keeps every digit of a large amount that already fits the currency', () => {
      expect(roundAmount(1000000000000.025, 3)).toBe(1000000000000.025);
      expect(roundAmount(9999999999999.99, 2)).toBe(9999999999999.99);
    });

    it('rounds negative halves away from zero and never returns -0', () => {
      expect(roundAmount(-1.005, 2)).toBe(-1.01);
      expect(Object.is(roundAmount(-0.001, 2), 0)).toBe(true);
    });
  });

  describe('maxApprovedAmount', () => {
    it('is the applied amount when the product allows no over-applied amount', () => {
      expect(maxApprovedAmount(activeTrancheLoan, noOverApplied)).toBe(10000);
    });

    it('is the applied amount when the product is unknown', () => {
      expect(maxApprovedAmount(activeTrancheLoan, null)).toBe(10000);
    });

    it('adds the over-applied percentage to the applied amount', () => {
      const product: LoanAmountLimitsProduct = {
        allowApprovedDisbursedAmountsOverApplied: true,
        overAppliedCalculationType: 'percentage',
        overAppliedNumber: 20
      };
      expect(maxApprovedAmount(activeTrancheLoan, product)).toBe(12000);
    });

    it('adds the over-applied fixed amount to the applied amount', () => {
      const product: LoanAmountLimitsProduct = {
        allowApprovedDisbursedAmountsOverApplied: true,
        overAppliedCalculationType: 'flat',
        overAppliedNumber: 1500
      };
      expect(maxApprovedAmount(activeTrancheLoan, product)).toBe(11500);
    });

    it('keeps the applied amount as the base after the approved amount was changed', () => {
      const product: LoanAmountLimitsProduct = {
        allowApprovedDisbursedAmountsOverApplied: true,
        overAppliedCalculationType: 'percentage',
        overAppliedNumber: 20
      };
      expect(maxApprovedAmount({ ...activeTrancheLoan, approvedPrincipal: 11000 }, product)).toBe(12000);
    });

    it('ignores an over-applied setting without a number', () => {
      const product: LoanAmountLimitsProduct = {
        allowApprovedDisbursedAmountsOverApplied: true,
        overAppliedCalculationType: 'percentage',
        overAppliedNumber: null
      };
      expect(maxApprovedAmount(activeTrancheLoan, product)).toBe(10000);
    });
  });

  describe('computeLoanAmountLimits', () => {
    it('splits the approved amount into disbursed, planned and available', () => {
      const limits = computeLoanAmountLimits({ ...activeTrancheLoan, approvedPrincipal: 11000 }, noOverApplied);

      expect(limits.appliedAmount).toBe(10000);
      expect(limits.approvedAmount).toBe(11000);
      expect(limits.disbursedAmount).toBe(6000);
      expect(limits.expectedTrancheAmount).toBe(4000);
      expect(limits.availableDisbursementAmount).toBe(1000);
    });

    it('does not let the approved amount go below what is disbursed and planned', () => {
      const limits = computeLoanAmountLimits(activeTrancheLoan, {
        allowApprovedDisbursedAmountsOverApplied: true,
        overAppliedCalculationType: 'percentage',
        overAppliedNumber: 20
      });

      expect(limits.minApprovedAmount).toBe(10000);
      expect(limits.maxApprovedAmount).toBe(12000);
      expect(limits.maxAvailableDisbursementAmount).toBe(2000);
    });

    it('accepts an available amount of zero once the loan is active', () => {
      expect(computeLoanAmountLimits(activeTrancheLoan, noOverApplied).minAvailableDisbursementAmount).toBe(0);
    });

    it('refuses an available amount of zero while the loan is only approved', () => {
      const approvedLoan: LoanAmountLimitsLoan = {
        proposedPrincipal: 5000,
        approvedPrincipal: 5000,
        status: { active: false, waitingForDisbursal: true },
        currency: { decimalPlaces: 2 }
      };
      const limits = computeLoanAmountLimits(approvedLoan, noOverApplied);

      expect(limits.disbursedAmount).toBe(0);
      expect(limits.expectedTrancheAmount).toBe(0);
      expect(limits.minAvailableDisbursementAmount).toBe(0.01);
      expect(limits.minApprovedAmount).toBe(0.01);
      expect(limits.maxApprovedAmount).toBe(5000);
    });

    it('uses the smallest unit of a currency without decimals', () => {
      const limits = computeLoanAmountLimits(
        { proposedPrincipal: 500000, approvedPrincipal: 500000, status: {}, currency: { decimalPlaces: 0 } },
        noOverApplied
      );

      expect(limits.minApprovedAmount).toBe(1);
      expect(limits.minAvailableDisbursementAmount).toBe(1);
    });

    it('rounds the amounts to the currency decimals', () => {
      const limits = computeLoanAmountLimits(
        {
          proposedPrincipal: 0.3,
          approvedPrincipal: 0.3,
          status: { active: true },
          currency: { decimalPlaces: 2 },
          summary: { totalPrincipal: 0.1 },
          disbursementDetails: [{ principal: 0.2, actualDisbursementDate: null }]
        },
        noOverApplied
      );

      expect(limits.availableDisbursementAmount).toBe(0);
      expect(limits.maxAvailableDisbursementAmount).toBe(0);
    });

    it('rounds the maximums down, as Fineract refuses anything above the unrounded limit', () => {
      // 333.33 + 20% = 399.996: rounding to the nearest cent would offer 400.00.
      const limits = computeLoanAmountLimits(
        {
          proposedPrincipal: 333.33,
          approvedPrincipal: 333.33,
          status: { active: false },
          currency: { decimalPlaces: 2 }
        },
        {
          allowApprovedDisbursedAmountsOverApplied: true,
          overAppliedCalculationType: 'percentage',
          overAppliedNumber: 20
        }
      );

      expect(limits.maxApprovedAmount).toBe(399.99);
      expect(limits.maxAvailableDisbursementAmount).toBe(399.99);
    });

    it('keeps a maximum that is already a whole amount of the currency', () => {
      // 1.1 * 100 is 110.00000000000001 in binary floating point, and must not become 1.09 or 1.11.
      const limits = computeLoanAmountLimits(
        { proposedPrincipal: 1, approvedPrincipal: 1, status: { active: false }, currency: { decimalPlaces: 2 } },
        {
          allowApprovedDisbursedAmountsOverApplied: true,
          overAppliedCalculationType: 'percentage',
          overAppliedNumber: 10
        }
      );

      expect(limits.maxApprovedAmount).toBe(1.1);
    });

    it('does not drop a cent from the available maximum for floating-point error in the difference', () => {
      // 5444.65 - 4979.52 is 465.1299999999992 in binary floating point; Fineract accepts 465.13.
      const limits = computeLoanAmountLimits(
        {
          proposedPrincipal: 5444.65,
          approvedPrincipal: 5444.65,
          status: { active: true },
          currency: { decimalPlaces: 2 },
          summary: { totalPrincipal: 4979.52 }
        },
        noOverApplied
      );

      expect(limits.availableDisbursementAmount).toBe(465.13);
      expect(limits.maxAvailableDisbursementAmount).toBe(465.13);
    });

    it('does not round a maximum down for floating-point error below the limit', () => {
      // 0.3 - 0.1 is 0.19999999999999998 in binary floating point: the available maximum is 0.20.
      const limits = computeLoanAmountLimits(
        {
          proposedPrincipal: 0.3,
          approvedPrincipal: 0.3,
          status: { active: true },
          currency: { decimalPlaces: 2 },
          summary: { totalPrincipal: 0.1 }
        },
        noOverApplied
      );

      expect(limits.maxAvailableDisbursementAmount).toBe(0.2);
    });

    it('rounds the maximum down for a currency without decimals', () => {
      const limits = computeLoanAmountLimits(
        { proposedPrincipal: 999, approvedPrincipal: 999, status: { active: false }, currency: { decimalPlaces: 0 } },
        {
          allowApprovedDisbursedAmountsOverApplied: true,
          overAppliedCalculationType: 'percentage',
          overAppliedNumber: 15
        }
      );

      // 999 + 15% = 1148.85
      expect(limits.maxApprovedAmount).toBe(1148);
    });

    it('rounds the minimum approved amount up from the unrounded commitment', () => {
      const limits = computeLoanAmountLimits(
        {
          proposedPrincipal: 1000,
          approvedPrincipal: 1000,
          status: { active: true },
          currency: { decimalPlaces: 2 },
          summary: { totalPrincipal: 100.001 }
        },
        noOverApplied
      );

      expect(limits.disbursedAmount).toBe(100);
      expect(limits.minApprovedAmount).toBe(100.01);
    });

    it('does not round the minimum approved amount up for floating-point error', () => {
      const limits = computeLoanAmountLimits(
        {
          proposedPrincipal: 1000,
          approvedPrincipal: 1000,
          status: { active: true },
          currency: { decimalPlaces: 2 },
          summary: { totalPrincipal: 0.1 },
          disbursementDetails: [{ principal: 0.2, actualDisbursementDate: null }]
        },
        noOverApplied
      );

      expect(limits.minApprovedAmount).toBe(0.3);
    });

    describe('minimum approved amount with many pending tranches', () => {
      /** A loan of 100,000 with the given disbursed amount and pending tranches. */
      function trancheLoan(disbursed: number, pendingTranches: number[], decimalPlaces = 2): LoanAmountLimitsLoan {
        return {
          proposedPrincipal: 100000,
          approvedPrincipal: 100000,
          status: { active: disbursed > 0 },
          currency: { decimalPlaces },
          summary: { totalPrincipal: disbursed },
          disbursementDetails: pendingTranches.map((principal) => ({
            principal,
            actualDisbursementDate: null as unknown
          }))
        };
      }

      // Each of these gained a cent when the amounts were added up one by one before rounding up.
      it.each([
        { disbursed: 0, tranches: 36, principal: 100.01, minimum: 3600.36 },
        { disbursed: 0, tranches: 48, principal: 100.01, minimum: 4800.48 },
        { disbursed: 1234.56, tranches: 40, principal: 100.01, minimum: 5234.96 },
        { disbursed: 1234.56, tranches: 48, principal: 100.01, minimum: 6035.04 },
        { disbursed: 500.25, tranches: 40, principal: 100.01, minimum: 4500.65 },
        { disbursed: 999.99, tranches: 48, principal: 100.01, minimum: 5800.47 }
      ])(
        'is $minimum for $disbursed disbursed and $tranches pending tranches of $principal',
        ({ disbursed, tranches, principal, minimum }) => {
          const limits = computeLoanAmountLimits(
            trancheLoan(disbursed, Array(tranches).fill(principal)),
            noOverApplied
          );

          expect(limits.minApprovedAmount).toBe(minimum);
        }
      );

      it('still rounds a fraction of a cent in the pending tranches up', () => {
        const limits = computeLoanAmountLimits(
          trancheLoan(0, [
            ...Array(35).fill(100.01),
            100.011
          ]),
          noOverApplied
        );

        expect(limits.minApprovedAmount).toBe(3600.37);
      });

      it('does not add a unit for a currency with three decimals', () => {
        const limits = computeLoanAmountLimits(trancheLoan(0, Array(36).fill(10.001), 3), noOverApplied);

        expect(limits.minApprovedAmount).toBe(360.036);
      });

      it('is the exact cent total of the disbursed amount and the pending tranches', () => {
        // Seeded linear congruential generator, so a failure can be reproduced.
        let seed = 4766;
        const random = (limit: number): number => {
          seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
          // The high bits: the low bits of this generator repeat with a short period.
          return Math.floor((seed / 2147483648) * limit);
        };
        const failures: string[] = [];
        for (let run = 0; run < 1000; run++) {
          const disbursedCents = random(2) === 0 ? 0 : random(1000000);
          const trancheCount = 1 + random(50);
          // Half of the loans split the rest into equal tranches, the others into random ones.
          const equalCents = 1 + random(20000);
          const trancheCents = Array.from({ length: trancheCount }, () =>
            run % 2 === 0 ? equalCents : 1 + random(100000)
          );
          const totalCents = trancheCents.reduce((sum, cents) => sum + cents, disbursedCents);
          const limits = computeLoanAmountLimits(
            trancheLoan(
              disbursedCents / 100,
              trancheCents.map((cents) => cents / 100)
            ),
            noOverApplied
          );

          if (limits.minApprovedAmount !== totalCents / 100) {
            failures.push(`${disbursedCents / 100} + ${trancheCount} tranches: ${limits.minApprovedAmount}`);
          }
        }

        expect(failures).toEqual([]);
      });
    });

    it('never offers a negative available amount', () => {
      const limits = computeLoanAmountLimits({ ...activeTrancheLoan, approvedPrincipal: 9000 }, noOverApplied);

      expect(limits.availableDisbursementAmount).toBe(0);
    });
  });
});
