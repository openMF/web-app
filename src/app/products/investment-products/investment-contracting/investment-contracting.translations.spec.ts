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
const feature = join(process.cwd(), 'src/app/products/investment-products/investment-contracting');
const read = (name: string) => JSON.parse(readFileSync(join(directory, name), 'utf8'));
const english = read('en-US.json');
const placeholders = (text: string) => (text.match(/{{\s*\w+\s*}}/g) || []).sort();

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  return Object.assign(
    {},
    ...Object.entries(value as Record<string, unknown>).map(
      ([
        key,
        item
      ]) => flatten(item, prefix ? prefix + '.' + key : key)
    )
  );
}
function lookup(data: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], data);
}

/** Prerequisites the backend can report for an application; each must name its reason. */
const blockers = [
  'PRODUCT_POLICY_NOT_APPROVED',
  'PRODUCT_CONFIGURATION_CHANGED',
  'NATIVE_RATE_INTEGRATION_UNAVAILABLE',
  'RATE_SELECTION_CHANGED',
  'RATE_SELECTION_UNAVAILABLE',
  'START_DATE_PASSED',
  'START_DATE_NOT_REACHED',
  'ACCOUNTING_READINESS_UNVERIFIED',
  'NATIVE_ACCOUNTING_CONFIGURATION_INVALID',
  'FUNDING_CLEARING_ACCOUNT_MISSING',
  'CUSTOMER_INACTIVE',
  'CUSTOMER_COMPLIANCE_UNVERIFIED',
  'MAIN_ACCOUNT_UNAVAILABLE',
  'MAIN_ACCOUNT_DEBIT_RESTRICTED',
  'MAIN_ACCOUNT_CURRENCY_MISMATCH',
  'MAIN_ACCOUNT_ACCOUNTING_INVALID',
  'INSUFFICIENT_AVAILABLE_FUNDS',
  'BENEFICIARIES_REQUIRED',
  'BENEFICIARY_ALLOCATION_INCOMPLETE',
  'BENEFICIARY_SCHEMA_UNVERIFIED',
  'CONTRACTING_PREREQUISITES_UNAVAILABLE',
  'CONTRACT_REQUIRED',
  'CONTRACT_STALE',
  'CONTRACT_DOCUMENT_REQUIRED',
  'CONTRACT_TEMPLATE_UNAVAILABLE',
  'SIGNATURE_VERIFICATION_UNAVAILABLE',
  'SUBMISSION_REQUIRED',
  'INDEPENDENT_AUTHORIZER_REQUIRED',
  'NATIVE_ACTIVATION_FUNDING_UNVERIFIED',
  'NATIVE_ACCOUNT_MISSING',
  'NATIVE_APPROVAL_REQUIRED'
];
/** Families whose last part is a backend code or a state section. */
const families: Record<string, string[]> = {
  blockers,
  status: [
    'DRAFT',
    'PENDING_AUTHORIZATION',
    'ACTIVE',
    'NOT_STARTED',
    'FUNDED',
    'PREPARATION_DRAFT',
    'STALE',
    'SUPERSEDED'
  ],
  events: [
    'APPLICATION_CREATED',
    'APPLICATION_UPDATED',
    'APPLICATION_SUBMITTED',
    'APPLICATION_RECALLED',
    'APPLICATION_RETURNED',
    'APPLICATION_AUTHORIZED',
    'CONTRACT_DOCUMENT_LINKED'
  ],
  confirm: [
    'CUSTOMER_COMPLIANCE',
    'BENEFICIARY_REVIEW',
    'CONTRACT_SIGNATURE'
  ],
  remedies: [
    'policy',
    'rates',
    'accounting',
    'customer'
  ],
  conflict: [
    'create',
    'application',
    'beneficiary',
    'contract',
    'validate',
    'document',
    'submission',
    'authorization',
    'return'
  ],
  refused: [
    'submission',
    'authorization'
  ]
};

describe('Investment contracting locale coverage', () => {
  it.each(readdirSync(directory).filter((name) => name.endsWith('.json')))(
    '%s translates every contracting label and backend code',
    (name) => {
      const { contracting, availability } = read(name).Investment;
      const values = flatten({ contracting, availability });
      const reference = flatten({
        contracting: english.Investment.contracting,
        availability: english.Investment.availability
      });
      expect(Object.keys(values).sort()).toEqual(Object.keys(reference).sort());
      for (const [
        key,
        value
      ] of Object.entries(values)) {
        expect({ key, empty: !value.trim() }).toEqual({ key, empty: false });
        expect({ key, placeholders: placeholders(value) }).toEqual({ key, placeholders: placeholders(reference[key]) });
      }
      for (const [
        family,
        codes
      ] of Object.entries(
        families
      )) for (const code of codes) expect({ family, code, type: typeof contracting[family][code] }).toEqual({ family, code, type: 'string' });
    }
  );

  it('defines every translation key the contracting templates and code reference', () => {
    const sources = readdirSync(feature)
      .filter((name) => /\.(html|ts)$/.test(name) && !name.endsWith('.spec.ts'))
      .map((name) => readFileSync(join(feature, name), 'utf8'))
      .join('\n');
    const keys = new Set(sources.match(/(?:Investment|labels)\.[A-Za-z][A-Za-z0-9._]*[A-Za-z0-9]/g));
    for (const key of keys)
      expect({ key, defined: lookup(english, key) !== undefined }).toEqual({ key, defined: true });
  });

  it('never claims that a submission moves funds or that a contract was generated', () => {
    const { contracting } = english.Investment;
    expect(contracting.submitted).toContain('No funds move until another user authorizes it');
    expect(contracting.documentUnavailable).toContain('not generated here');
    expect(contracting.refused.authorization).toContain('no funds moved');
  });
});
