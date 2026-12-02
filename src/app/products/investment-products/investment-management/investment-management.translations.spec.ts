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
const feature = join(process.cwd(), 'src/app/products/investment-products/investment-management');
const read = (name: string) => JSON.parse(readFileSync(join(directory, name), 'utf8'));
const english = read('en-US.json');
const placeholders = (text: string) => (text.match(/{{\s*\w+\s*}}/g) || []).sort();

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
const reference = flatten(english.Investment.management);

/** Blocker codes BE-06, BE-07 and BE-08 can return; each must render as a translated message. */
const servicingBlockers = [
  'BUSINESS_DATE_UNAVAILABLE',
  'SERVICING_APPLICATION_REVISION_MISMATCH',
  'ORIGINAL_CYCLE_TERMS_MISMATCH',
  'NATIVE_ACCOUNT_MISSING_OR_UNVERIFIED',
  'NATIVE_DEPOSIT_UNVERIFIED',
  'NATIVE_ACCOUNT_STATUS_UNSUPPORTED',
  'NATIVE_MATURITY_DATE_CHANGED',
  'NATIVE_PERIODIC_TRANSFER_ALREADY_CONFIGURED',
  'NATIVE_AUTOMATIC_MATURITY_INSTRUCTION_CONFIGURED',
  'APPLICATION_DRAFT',
  'CONTRACT_AUTHORIZATION_UNVERIFIED',
  'TAX_INTEGRATION_UNVERIFIED',
  'ACCOUNTING_INTEGRATION_UNVERIFIED',
  'NATIVE_EXECUTION_COORDINATION_UNVERIFIED',
  'PUBLISHED_CONTRACT_RATE_UNAVAILABLE',
  'NATIVE_PRODUCT_UNAVAILABLE',
  'NATIVE_PRODUCT_CONFIGURATION_CHANGED',
  'NATIVE_ROUNDING_CHANGED_DURING_CALCULATION',
  'NATIVE_CONTRACT_RATE_UNVERIFIED',
  'NATIVE_CONTRACT_TERM_UNVERIFIED',
  'NATIVE_NET_PERIODIC_PAYOUT_UNVERIFIED',
  'MAIN_ACCOUNT_CREDIT_POLICY_UNVERIFIED',
  'NATIVE_SAVINGS_TRANSFER_CLEARING_GL_UNVERIFIED',
  'NET_CAPITALIZATION_UNVERIFIED',
  'ORIGINAL_POLICY_REVISION_UNAVAILABLE',
  'RENEWAL_POLICY_UNVERIFIED',
  'SEPARATE_NET_INTEREST_DISPOSITION_UNVERIFIED',
  'RENEWAL_LIMIT_REACHED',
  'RENEWAL_RATE_APPLICATION_UNVERIFIED',
  'NATIVE_RENEWAL_LIMIT_ENFORCEMENT_UNVERIFIED',
  'NATIVE_MATURITY_DATE_UNAVAILABLE',
  'NATIVE_SOURCE_ALREADY_CLOSED_RECONCILE',
  'NATIVE_RENEWAL_LINEAGE_OR_APPLIED_RATE_UNVERIFIED',
  'RENEWAL_BUSINESS_DATE_OR_TIMEZONE_UNVERIFIED',
  'NATIVE_PRODUCT_CLOSED_OR_NOT_YET_OPEN',
  'NATIVE_RENEWAL_DATE_DIFFERS_FROM_RATE_EVALUATION_DATE',
  'CURRENT_PUBLISHED_RENEWAL_RATE_UNAVAILABLE',
  'CURRENT_RENEWAL_POLICY_OR_RATE_INCOMPATIBLE',
  'MATURITY_NOT_DUE',
  'NATIVE_MATURITY_OUTCOME_REQUIRES_RECONCILIATION',
  'NORMAL_MATURITY_NET_SETTLEMENT_UNVERIFIED',
  'CEDE_PRIOR_NET_PAYOUT_ATTRIBUTION_UNVERIFIED',
  'APPROVED_MAIN_ACCOUNT_UNAVAILABLE',
  'MAIN_ACCOUNT_CHANGED',
  'MAIN_ACCOUNT_CREDIT_RESTRICTED',
  'MAIN_ACCOUNT_NATIVE_CREDIT_CHECKS_PASSED_POLICY_PENDING',
  'MAIN_ACCOUNT_VERIFICATION_PERMISSION_REQUIRED',
  'NATIVE_TRANSFER_LEGS_OBSERVED_ATTRIBUTION_REQUIRED',
  'NO_EFFECTIVE_MATCHING_TRANSFER_OBSERVED'
];

/** Status, mode, decision and evidence codes rendered by the servicing pages. */
const servicingStatuses = [
  'DRAFT',
  'NOT_STARTED',
  'NOT_LINKED',
  'ACTIVE',
  'MATURED',
  'CLOSED',
  'PRE_MATURE_CLOSURE',
  'NONE',
  'PRINCIPAL_ONLY',
  'PRINCIPAL_AND_INTEREST',
  'UNVERIFIED',
  'DUE',
  'NOT_DUE',
  'RENEW',
  'SETTLE_TO_MAIN_ACCOUNT',
  'REVIEW_REQUIRED',
  'BLOCKED',
  'PROJECTED',
  'APPLICATION_TERMS_GROSS_PROJECTION',
  'INTEREST_POSTING',
  'WITHHOLD_TAX',
  'INTEREST_PAYOUT',
  'MATURITY_TRANSFER',
  'EFFECTIVE',
  'REVERSED',
  'REVERSAL',
  'CANDIDATE'
];

describe('Investment management locale coverage', () => {
  it.each(readdirSync(directory).filter((name) => name.endsWith('.json')))(
    '%s translates every servicing label and backend code',
    (name) => {
      const locale = read(name);
      const values = flatten(locale.Investment.management);
      expect(Object.keys(values).sort()).toEqual(Object.keys(reference).sort());
      for (const [
        key,
        value
      ] of Object.entries(values)) {
        expect({ key, empty: !value.trim() }).toEqual({ key, empty: false });
        expect({ key, placeholders: placeholders(value) }).toEqual({ key, placeholders: placeholders(reference[key]) });
      }
      for (const code of servicingBlockers) expect(typeof locale.Investment.management.blockers[code]).toBe('string');
      for (const code of servicingStatuses) expect(typeof locale.Investment.management.status[code]).toBe('string');
    }
  );

  it('defines every translation key the servicing templates and code reference', () => {
    const sources = readdirSync(feature)
      .filter((name) => /\.(html|ts)$/.test(name) && !name.endsWith('.spec.ts') && !name.includes('fixtures'))
      .map((name) => readFileSync(join(feature, name), 'utf8'))
      .join('\n');
    const keys = new Set(sources.match(/(?:Investment|labels)\.[A-Za-z][A-Za-z0-9.]*[A-Za-z0-9]/g));
    // Error messages thrown by FE-03 verification are mapped to translated keys before display.
    keys.delete('Investment.contracting.wrongApplication');
    for (const key of keys) {
      // A key that ends at a family (e.g. 'Investment.management.tabs.' + tab) resolves to an object.
      expect({ key, defined: lookup(english, key) !== undefined }).toEqual({ key, defined: true });
    }
  });

  it('states that previews and assessments never execute financial operations', () => {
    const management = english.Investment.management;
    expect(management.schedule.disclaimer).toContain('not posted, paid or capitalized');
    expect(management.maturity.previewHint).toContain('not a completed settlement');
    expect(management.renewal.prepareHint).toContain('It does not renew the investment');
    expect(management.maturity.reconcileHint).toContain('does not settle or move funds');
  });
});
