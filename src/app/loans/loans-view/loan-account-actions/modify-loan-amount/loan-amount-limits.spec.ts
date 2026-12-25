/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanAmountLimitsLoan, LoanAmountLimitsProduct } from 'app/loans/models/loan-approved-amount.model';
import { computeLoanAmountLimits, maxApprovedAmount } from './loan-amount-limits';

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

    it('never offers a negative available amount', () => {
      const limits = computeLoanAmountLimits({ ...activeTrancheLoan, approvedPrincipal: 9000 }, noOverApplied);

      expect(limits.availableDisbursementAmount).toBe(0);
    });
  });
});
