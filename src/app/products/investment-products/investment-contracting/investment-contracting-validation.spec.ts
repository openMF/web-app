/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import { serializeInvestmentJson, parseInvestmentJson } from '../investment-json';
import {
  noteConfigurationFixture,
  simulationResultFixture
} from '../investment-simulator/investment-simulator.fixtures';
import { amountIssue, productRules, termIssue } from '../investment-simulator/investment-simulator-validation';
import { FundingState } from '../investment-simulator/investment-simulator.models';
import { BeneficiaryAllocation } from './investment-contracting.models';
import {
  allocationComplete,
  beneficiaryShare,
  beneficiaryText,
  fundingIssue,
  percentageUnits,
  quoteCurrent,
  remainingAllocation,
  validStartDate
} from './investment-contracting-validation';

function allocation(
  total: string,
  status: BeneficiaryAllocation['allocationStatus'] = 'COMPLETE'
): BeneficiaryAllocation {
  return {
    applicationId: 'draft',
    revision: 1,
    beneficiaries: [],
    allocationTotal: total,
    allocationStatus: status,
    internalControlSchemaVerified: false
  };
}
describe('Contracting validation', () => {
  it.each([
    [
      '50.00',
      '50.00'
    ],
    [
      '33.33',
      '66.67'
    ],
    [
      '99.99',
      '0.01'
    ],
    [
      '0.00',
      '100.00'
    ]
  ])('adds %s and %s exactly', (first, second) => {
    expect(percentageUnits(first) + percentageUnits(second)).toBe(10000n);
    expect(beneficiaryShare(second, allocation(first))).toBe(true);
  });
  it.each([
    '0',
    '-0.01',
    '100.01',
    '1.001',
    '0.010',
    '1e2',
    '1,00'
  ])('rejects %s as a share', (value) => {
    expect(beneficiaryShare(value, allocation('0.00'))).toBe(false);
  });
  it('allows an incomplete draft, accounts for the replaced share and rejects over-allocation', () => {
    expect(beneficiaryShare('39.99', allocation('60.00'))).toBe(true);
    expect(remainingAllocation(allocation('99.99', 'INCOMPLETE'))).toBe('0.01');
    expect(remainingAllocation(allocation('0.00', 'MISSING'))).toBe('100.00');
    expect(beneficiaryShare('35.00', allocation('70.00'))).toBe(false);
    expect(beneficiaryShare('60.00', allocation('100.00'), '60.00')).toBe(true);
  });
  it('requires both the exact total and backend completion status', () => {
    expect(allocationComplete(allocation('100.00', 'INCOMPLETE'))).toBe(false);
    expect(allocationComplete(allocation('99.99'))).toBe(false);
    expect(allocationComplete(allocation('105.00'))).toBe(false);
    expect(allocationComplete(allocation('100.00'))).toBe(true);
  });
  it('keeps percentages exact and preserves leading zeros in identity numbers', () => {
    const content = { participationPercentage: '25.00', allocationTotal: '99.99', identityNumber: '00123' };
    const serialized = serializeInvestmentJson(content);
    expect(serialized).toBe('{"participationPercentage":25.00,"allocationTotal":99.99,"identityNumber":"00123"}');
    expect(parseInvestmentJson(serialized)).toEqual(content);
  });
  it('rejects blank or control characters in required fields', () => {
    expect(beneficiaryText(new FormControl('   '))).not.toBeNull();
    expect(beneficiaryText(new FormControl('ABC\n123'))).not.toBeNull();
    expect(beneficiaryText(new FormControl('00123'))).toBeNull();
  });
  it('validates product amount, term and actual date', () => {
    const rules = productRules(noteConfigurationFixture)!;
    expect(amountIssue('1.01', rules)).toBe('belowMinimum');
    expect(amountIssue('10000.001', rules)).toBe('format');
    expect(amountIssue('10000.01', rules)).toBeNull();
    expect(termIssue(91.5, rules, 3650)).toBe(true);
    expect(termIssue(90, rules, 3650)).toBe(false);
    expect(validStartDate('2026-02-29')).toBe(false);
    expect(validStartDate('2026-11-18', '2026-11-19')).toBe(false);
    expect(validStartDate('2026-11-19', '2026-11-19')).toBe(true);
  });
  it('requires application and native Main Account ownership and matching currency', () => {
    const funding: FundingState = {
      kind: 'AVAILABLE',
      relationship: {
        clientId: 7,
        savingsAccountId: 8,
        savingsProductId: 6,
        policyVersion: 1,
        nativeStatus: 300,
        active: true
      },
      account: {
        id: 8,
        clientId: 7,
        accountNo: '00008',
        savingsProductId: 6,
        savingsProductName: 'Main',
        status: { id: 300 },
        currency: { code: 'USD', decimalPlaces: 2 }
      }
    };
    const rules = productRules(noteConfigurationFixture);
    expect(fundingIssue(funding, 7, rules)).toBeNull();
    expect(fundingIssue(funding, 9, rules)).toBe('MAIN_ACCOUNT_UNAVAILABLE');
    expect(fundingIssue({ kind: 'NO_MAIN_ACCOUNT' }, 7, rules)).toBe('MAIN_ACCOUNT_UNAVAILABLE');
    expect(fundingIssue(funding, 7, { ...rules, currencyDigits: 0 })).toBe('MAIN_ACCOUNT_CURRENCY_MISMATCH');
    expect(fundingIssue({ ...funding, relationship: { ...funding.relationship, active: false } }, 7, rules)).toBe(
      'MAIN_ACCOUNT_DEBIT_RESTRICTED'
    );
  });
  it('requires current policy and pricing for a quotation association', () => {
    const stored = simulationResultFixture();
    expect(quoteCurrent(stored, simulationResultFixture())).toBe(true);
    expect(quoteCurrent(stored, simulationResultFixture(undefined, { policyRevision: 2 }))).toBe(false);
    const repriced = simulationResultFixture();
    repriced.cycles = repriced.cycles.map((cycle) => ({
      ...cycle,
      rateSelection: { ...cycle.rateSelection, version: 4 }
    }));
    expect(quoteCurrent(stored, repriced)).toBe(false);
    expect(quoteCurrent(stored, simulationResultFixture(undefined, { status: 'CALCULATION_BLOCKED' }))).toBe(false);
  });
});
