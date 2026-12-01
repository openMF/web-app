/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NativeSavings } from 'app/clients/clients-view/account-management/account-management.model';
import {
  amountIssue,
  compareSignedDecimal,
  fundingAssessment,
  fundingBalance,
  listedTerms,
  productEligibility,
  productRules,
  projectionShapeValid,
  reinvestmentLimit,
  resultMatchesRequest,
  simulatesWithoutFunds,
  termIssue
} from './investment-simulator-validation';
import {
  capitalizingConfigurationFixture,
  cedeConfigurationFixture,
  noteConfigurationFixture,
  simulationRequestFixture,
  simulationResultFixture,
  simulationTemplateFixture,
  simulatorCatalogFixture
} from './investment-simulator.fixtures';
import { FundingState, SimulationCycle } from './investment-simulator.models';

const note = productRules(noteConfigurationFixture)!;
const cede = productRules(cedeConfigurationFixture)!;
const relationship = {
  clientId: 7,
  savingsAccountId: 18,
  savingsProductId: 4,
  policyVersion: 1,
  nativeStatus: 300,
  active: true
};
function account(summary: NativeSavings['summary'], overrides: Partial<NativeSavings> = {}): FundingState {
  return {
    kind: 'AVAILABLE',
    relationship,
    account: {
      id: 18,
      clientId: 7,
      accountNo: '000000018',
      savingsProductId: 4,
      savingsProductName: 'Main',
      currency: { code: 'USD', decimalPlaces: 2 },
      status: { id: 300 },
      summary,
      ...overrides
    }
  };
}

describe('investment simulator validation', () => {
  describe('product classification', () => {
    it('derives rules from the BE-01 policy, falling back to native deposit limits', () => {
      expect(note).toMatchObject({
        productId: 41,
        investmentType: 'PROMISSORY_NOTE',
        currencyCode: 'USD',
        currencyDigits: 2,
        minimumAmount: '100',
        maximumAmount: '100000',
        minimumTermDays: 1,
        maximumTermDays: 1825,
        termMultipleDays: 1
      });
      const inherited = productRules({
        ...noteConfigurationFixture,
        policy: { ...noteConfigurationFixture.policy!, minimumInvestmentAmount: null, maximumInvestmentAmount: null }
      })!;
      expect(inherited.minimumAmount).toBe('100');
      expect(inherited.maximumAmount).toBe('100000');
    });
    it('never infers a type from the product name; unconfigured products are not classified', () => {
      expect(productRules(simulatorCatalogFixture[2].configuration)).toBeNull();
      expect(
        productRules({
          ...cedeConfigurationFixture,
          nativeProduct: { ...cedeConfigurationFixture.nativeProduct, name: 'Pagaré' }
        })!.investmentType
      ).toBe('CEDE');
    });
    it('separates configuration, published rate, simulation backend and permission capabilities', () => {
      const ready = { templateAvailable: true, canCreate: true };
      expect(productEligibility(simulatorCatalogFixture[0], ready)).toEqual({ eligible: true, reasons: [] });
      expect(productEligibility(simulatorCatalogFixture[4], ready).reasons).toEqual(['noEffectiveRate']);
      expect(
        productEligibility(simulatorCatalogFixture[0], { templateAvailable: false, canCreate: false }).reasons
      ).toEqual([
        'simulationUnavailable',
        'simulationForbidden'
      ]);
      expect(productEligibility({ ...simulatorCatalogFixture[0], rateStatus: undefined }, ready).reasons).toEqual([
        'rateUnknown'
      ]);
      const invalid = {
        ...simulatorCatalogFixture[0],
        configuration: {
          ...noteConfigurationFixture,
          validation: { ...noteConfigurationFixture.validation, policyValidated: false }
        }
      };
      expect(productEligibility(invalid, ready).reasons).toEqual(['policyInvalid']);
      expect(productEligibility({ ...simulatorCatalogFixture[0], error: 'Investment.forbidden' }, ready).eligible).toBe(
        false
      );
    });
  });

  describe('exact amounts', () => {
    it.each([
      [
        '0.01',
        'belowMinimum'
      ],
      [
        '100',
        null
      ],
      [
        '1000.00',
        null
      ],
      [
        '100000',
        null
      ],
      [
        '100000.01',
        'aboveMaximum'
      ],
      [
        '99.99',
        'belowMinimum'
      ],
      [
        '7.125000',
        'format'
      ],
      [
        '1,000',
        'format'
      ],
      [
        '1e3',
        'format'
      ],
      [
        '-5',
        'format'
      ],
      [
        '0',
        'format'
      ],
      [
        '0100',
        'format'
      ],
      [
        '',
        'required'
      ]
    ])('%s → %s', (value, issue) => {
      expect(amountIssue(value, note)).toBe(issue);
    });
    it('accepts the largest backend-supported value without floating-point loss', () => {
      const unbounded = { ...note, maximumAmount: null as string | null };
      expect(amountIssue('999999999999.99', unbounded)).toBeNull();
      expect(amountIssue('9999999999999.99', unbounded)).toBeNull();
      expect(amountIssue('99999999999999', unbounded)).toBe('format');
      // More fraction digits than the wire grammar allows are rejected, never rounded to pass.
      expect(amountIssue('100000.000000001', note)).toBe('format');
    });
    it('respects zero-digit currencies and native denomination multiples', () => {
      const yen = { ...note, currencyDigits: 0, currencyMultiple: 50, minimumAmount: '100' };
      expect(amountIssue('150', yen)).toBeNull();
      expect(amountIssue('160', yen)).toBe('multiple');
      expect(amountIssue('150.5', yen)).toBe('format');
      expect(amountIssue('150.0', yen)).toBeNull();
    });
  });

  describe('terms', () => {
    it('accepts Promissory Note day terms within 1–1,825 using a numeric control', () => {
      expect(listedTerms(note, 3650)).toBeNull();
      expect(termIssue(1, note, 3650)).toBe(false);
      expect(termIssue(1825, note, 3650)).toBe(false);
      expect(termIssue(0, note, 3650)).toBe(true);
      expect(termIssue(1826, note, 3650)).toBe(true);
      expect(termIssue(1.5, note, 3650)).toBe(true);
      expect(termIssue(null, note, 3650)).toBe(true);
    });
    it('lists only CEDE terms from 60 days in 30-day increments', () => {
      const terms = listedTerms(cede, 3650)!;
      expect(terms.slice(0, 3)).toEqual([
        60,
        90,
        120
      ]);
      expect(terms.at(-1)).toBe(1800);
      expect(terms).not.toContain(75);
      expect(termIssue(75, cede, 3650)).toBe(true);
      expect(termIssue(30, cede, 3650)).toBe(true);
      expect(termIssue(90, cede, 3650)).toBe(false);
    });
    it('honours the backend projection horizon', () => {
      expect(termIssue(1825, note, 1000)).toBe(true);
      expect(listedTerms(cede, 120)).toEqual([
        60,
        90,
        120
      ]);
    });
  });

  describe('reinvestment', () => {
    it('uses term-specific limits, the global limit, the template cap and the horizon', () => {
      const policy = cede.policy;
      expect(reinvestmentLimit(policy, 90, simulationTemplateFixture)).toBe(2);
      expect(reinvestmentLimit(policy, 60, simulationTemplateFixture)).toBe(3);
      expect(reinvestmentLimit(policy, 1800, simulationTemplateFixture)).toBe(1);
      expect(reinvestmentLimit(policy, 60, { maximumReinvestments: 1, maximumHorizonDays: 3650 })).toBe(1);
    });
    it('is zero when the policy disables reinvestment or sets no limit', () => {
      expect(reinvestmentLimit(note.policy, 90, simulationTemplateFixture)).toBe(0);
      expect(
        reinvestmentLimit(
          { ...cede.policy, maximumReinvestments: null, maximumReinvestmentsByTerm: [] },
          60,
          simulationTemplateFixture
        )
      ).toBe(0);
    });
    it('keeps capitalization a policy-controlled setting', () => {
      const capitalizing = productRules(capitalizingConfigurationFixture)!;
      expect(capitalizing.policy.capitalizationEnabled).toBe(true);
      expect(capitalizing.policy.interestPayoutMode).toBe('CAPITALIZE_ON_RENEWAL');
      expect(reinvestmentLimit(capitalizing.policy, 90, simulationTemplateFixture)).toBe(2);
    });
  });

  describe('funding context', () => {
    it('compares signed balances exactly, including overdrafts', () => {
      expect(compareSignedDecimal('5000.00', '10000')).toBe(-1);
      expect(compareSignedDecimal('10000.000000', '10000')).toBe(0);
      expect(compareSignedDecimal('-0.01', '0.01')).toBe(-1);
      expect(compareSignedDecimal('-0.00', '0')).toBe(0);
      expect(compareSignedDecimal('-10', '-2')).toBe(-1);
    });
    it('prefers native availableBalance and labels plain account balance as such', () => {
      expect(fundingBalance(account({ accountBalance: '900.00', availableBalance: '400.00' }))).toEqual({
        value: '400.00',
        type: 'AVAILABLE_NET_OF_HOLDS'
      });
      expect(fundingBalance(account({ accountBalance: '900.00' }))).toEqual({
        value: '900.00',
        type: 'ACCOUNT_BALANCE'
      });
    });
    it('distinguishes insufficient, covered-but-unverified, and unavailable states', () => {
      const state = account({ accountBalance: '5000.00' });
      expect(fundingAssessment(state, '10000.00', 'USD')).toBe('INSUFFICIENT_FUNDS');
      expect(fundingAssessment(state, '5000.00', 'USD')).toBe('COVERED_UNVERIFIED');
      expect(fundingAssessment(state, null, 'USD')).toBe('NOT_ASSESSED');
      expect(fundingAssessment(state, '100', 'MXN')).toBe('CURRENCY_MISMATCH');
      expect(fundingAssessment(account({ accountBalance: '5000.00' }, { status: { id: 600 } }), '1', 'USD')).toBe(
        'ACCOUNT_INACTIVE'
      );
      expect(fundingAssessment(account({}), '1', 'USD')).toBe('BALANCE_UNAVAILABLE');
    });
    it('never conflates no Main Account, zero balance and failures', () => {
      expect(fundingAssessment({ kind: 'NO_MAIN_ACCOUNT' }, '1', 'USD')).toBe('NO_MAIN_ACCOUNT');
      expect(fundingAssessment(account({ accountBalance: '0.00' }), '1', 'USD')).toBe('INSUFFICIENT_FUNDS');
      expect(fundingAssessment({ kind: 'UNAVAILABLE', error: 'x' }, '1', 'USD')).toBe('BALANCE_UNAVAILABLE');
      expect(fundingAssessment({ kind: 'BALANCE_FORBIDDEN' }, '1', 'USD')).toBe('PERMISSION_DENIED');
    });
    it('relabels the action only; funding never blocks a quote', () => {
      expect(simulatesWithoutFunds('INSUFFICIENT_FUNDS')).toBe(true);
      expect(simulatesWithoutFunds('NO_MAIN_ACCOUNT')).toBe(true);
      expect(simulatesWithoutFunds('COVERED_UNVERIFIED')).toBe(false);
      expect(simulatesWithoutFunds('NO_CUSTOMER')).toBe(false);
    });
  });

  describe('response context', () => {
    const request = simulationRequestFixture();
    it('accepts only the exact echoed scenario', () => {
      expect(resultMatchesRequest(simulationResultFixture(request), request, note, true)).toBe(true);
      // BE-03 strips trailing zeros; the decimal value is still identical.
      const stripped = simulationResultFixture({ ...request, investmentAmount: '10000' });
      expect(resultMatchesRequest(stripped, request, note, true)).toBe(true);
    });
    it.each([
      [
        'product',
        { productId: 42 }
      ],
      [
        'amount',
        { investmentAmount: '10000.01' }
      ],
      [
        'term',
        { termDays: 91 }
      ],
      [
        'key',
        { requestKey: 'other' }
      ],
      [
        'capitalization flag',
        { capitalizationEnabled: true }
      ],
      [
        'payout mode',
        { interestPayoutMode: 'MONTHLY' as const }
      ],
      [
        'funding mode',
        { fundingContext: { mode: 'VERIFY_AVAILABLE_FUNDS' as const } }
      ]
    ])('rejects a different %s', (_, change) => {
      expect(resultMatchesRequest(simulationResultFixture({ ...request, ...change }), request, note, true)).toBe(false);
    });
    it('accepts empty cycle lists and blocked cycles with empty schedules', () => {
      expect(resultMatchesRequest(simulationResultFixture(request, { cycles: [] }), request, note, true)).toBe(true);
      const [cycle] = simulationResultFixture(request).cycles;
      const blocked: SimulationCycle = {
        ...cycle,
        rateSelection: null,
        accrualSchedule: [],
        paymentSchedule: [],
        blockers: ['X']
      };
      expect(projectionShapeValid(simulationResultFixture(request, { cycles: [blocked] }))).toBe(true);
    });
    it.each([
      [
        'a null cycle',
        (): unknown[] => [null]
      ],
      [
        'a cycle without a payment schedule',
        (cycle: object): unknown[] => [{ ...cycle, paymentSchedule: null }]
      ],
      [
        'a null payment',
        (cycle: object): unknown[] => [{ ...cycle, paymentSchedule: [null] }]
      ],
      [
        'a cycle without an accrual schedule',
        (cycle: object): unknown[] => [{ ...cycle, accrualSchedule: undefined }]
      ],
      [
        'a cycle without a number',
        (cycle: object): unknown[] => [{ ...cycle, cycleNumber: '1' }]
      ]
    ])('rejects %s', (_, cycles) => {
      const malformed = simulationResultFixture(request, {
        cycles: cycles(simulationResultFixture(request).cycles[0]) as never
      });
      expect(projectionShapeValid(malformed)).toBe(false);
      expect(resultMatchesRequest(malformed, request, note, true)).toBe(false);
    });
    it('requires a canonical simulation ID for stored quotations', () => {
      expect(resultMatchesRequest(simulationResultFixture(request, { simulationId: null }), request, note, true)).toBe(
        false
      );
      expect(resultMatchesRequest(simulationResultFixture(request, { currencyCode: 'MXN' }), request, note, true)).toBe(
        false
      );
    });
  });
});
