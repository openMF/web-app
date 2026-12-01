/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const directory = join(process.cwd(), 'src/assets/translations');
const feature = join(process.cwd(), 'src/app/products/investment-products/investment-simulator');
const read = (name: string) => JSON.parse(readFileSync(join(directory, name), 'utf8'));
const english = read('en-US.json');

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  return Object.entries(value as Record<string, unknown>).reduce(
    (all, [
        key,
        item
      ]) => ({ ...all, ...flatten(item, prefix ? prefix + '.' + key : key) }),
    {} as Record<string, string>
  );
}
function lookup(data: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], data);
}
const reference = flatten(english.Investment.simulator);
/** Backend codes BE-03 can return in statuses, blockers, warnings, restrictions and schedules. */
const backendCodes = [
  'COMPLETE_GROSS_PROJECTION',
  'PARTIAL_PROJECTION',
  'CALCULATION_BLOCKED',
  'NO_APPLICABLE_RATE',
  'QUOTE_ONLY',
  'NOT_CHECKED_QUOTE_ONLY',
  'VERIFICATION_UNAVAILABLE_QUOTE_PRESERVED',
  'PROJECTED_NO_TRANSFER',
  'PROJECTED_NO_SETTLEMENT',
  'NO_PUBLISHED_RATE_AT_REQUESTED_INSTANT',
  'PUBLISHED_RATE_POLICY_REVISION_DIFFERS_FROM_CURRENT_POLICY',
  'NO_APPLICABLE_PUBLISHED_RATE',
  'PUBLISHED_RATE_SNAPSHOT_INCOMPATIBLE_WITH_REQUEST',
  'FUTURE_RENEWAL_RATE_NOT_EXPLICITLY_PUBLISHED',
  'RENEWAL_PRINCIPAL_OUTSIDE_PRODUCT_LIMITS_OR_PRECISION',
  'TENANT_ROUNDING_CHANGED_DURING_PROJECTION_RETRY',
  'START_DATE_MIDNIGHT_AMBIGUOUS_OR_NONEXISTENT',
  'RENEWAL_MIDNIGHT_AMBIGUOUS_OR_NONEXISTENT',
  'TENANT_TIMEZONE_MISSING_OR_INVALID',
  'NATIVE_INTEREST_CALCULATION_TYPE_MISSING_OR_UNSUPPORTED',
  'NATIVE_DAY_COUNT_MISSING_OR_UNSUPPORTED',
  'NATIVE_DAILY_COMPOUNDING_USES_FLOATING_POINT',
  'NATIVE_COMPOUNDING_PERIOD_MISSING_OR_UNVERIFIED',
  'NATIVE_POSTING_PERIOD_MISSING_OR_UNVERIFIED',
  'NATIVE_FINANCIAL_YEAR_CONVENTION_MISSING_OR_INVALID',
  'NATIVE_ANNUAL_FEBRUARY_BOUNDARY_UNVERIFIED',
  'NATIVE_POSTING_DATE_CONVENTION_MISSING',
  'NATIVE_TENANT_ROUNDING_UNINITIALIZED',
  'NATIVE_MINIMUM_INTEREST_BALANCE_INVALID',
  'MONTHLY_PAYOUT_REQUIRES_MATCHING_NATIVE_MONTHLY_COMPOUNDING_AND_POSTING',
  'NON_BINDING_ESTIMATE_NOT_A_CONTRACTUAL_RATE_OR_SETTLEMENT_COMMITMENT',
  'PRODUCT_POLICY_DRAFT_ONLY',
  'NATIVE_RATE_CHART_INTEGRATION_UNVERIFIED',
  'PUBLISHED_RATE_SCHEDULE_SNAPSHOT_MAY_CHANGE',
  'DATES_UNADJUSTED_FOR_WEEKENDS_AND_HOLIDAYS',
  'AVAILABLE_FUNDS_VERIFICATION_UNAVAILABLE',
  'NON_BINDING_GROSS_ESTIMATE',
  'NO_FINANCIAL_EXECUTION',
  'NO_CUSTOMER_ASSOCIATION',
  'FUNDS_VERIFICATION_UNAVAILABLE',
  'DAILY_COMPOUNDING_BLOCKED_FLOATING_POINT',
  'QUARTERLY_AND_BIANNUAL_CONVENTIONS_UNVERIFIED',
  'RENEWALS_REQUIRE_EXPLICIT_FUTURE_PUBLISHED_PRICING',
  'HISTORY_SCOPED_TO_AUTHENTICATED_ACTOR'
];

describe('Investment simulator locale coverage', () => {
  it.each(readdirSync(directory).filter((name) => name.endsWith('.json')))(
    '%s translates every simulator label and backend code',
    (name) => {
      const locale = read(name);
      const values = flatten(locale.Investment.simulator);
      expect(Object.keys(values).sort()).toEqual(Object.keys(reference).sort());
      for (const [
        key,
        value
      ] of Object.entries(values)) {
        expect(value.trim()).not.toBe('');
        expect((value.match(/{{\s*\w+\s*}}/g) || []).sort()).toEqual(
          (reference[key].match(/{{\s*\w+\s*}}/g) || []).sort()
        );
      }
      for (const code of backendCodes) expect(typeof locale.Investment.codes[code]).toBe('string');
    }
  );

  it('defines every key the simulator templates and code reference', () => {
    const sources = readdirSync(feature)
      .filter((name) => /\.(html|ts)$/.test(name) && !name.endsWith('.spec.ts'))
      .map((name) => readFileSync(join(feature, name), 'utf8'))
      .join('\n');
    const keys = new Set(sources.match(/Investment\.simulator\.[A-Za-z.]+[A-Za-z]/g));
    const families = new Set([
      'Investment.simulator.reasons',
      'Investment.simulator.amountErrors'
    ]);
    for (const key of keys) {
      if (!families.has(key)) expect({ key, value: typeof lookup(english, key) }).toEqual({ key, value: 'string' });
    }
    for (const family of [
      'reasons',
      'amountErrors'
    ]) expect(Object.keys(english.Investment.simulator[family]).length).toBeGreaterThan(0);
  });

  it('keeps the required financial disclaimer meaning in English', () => {
    expect(english.Investment.simulator.disclaimer).toBe(
      'This simulation is an estimate of gross returns only. Final taxes, fees, applicable rates, and contractual conditions may affect the amount received.'
    );
  });
});
