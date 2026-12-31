/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from '@jest/globals';
import { StatusLookupPipe } from './status-lookup.pipe';
import {
  STATUS_LABEL_KEYS,
  StatusLabelDomain,
  StatusLabelPipe,
  statusLabelKey,
  UNKNOWN_STATUS_LABEL_KEY
} from './status-label.pipe';

const translationsDir = join(process.cwd(), 'src/assets/translations');
const locales = [
  'az-AZ',
  'cs-CS',
  'de-DE',
  'en-US',
  'es-CL',
  'es-MX',
  'fr-FR',
  'it-IT',
  'ko-KO',
  'lt-LT',
  'lv-LV',
  'ne-NE',
  'pt-PT',
  'sw-SW'
];

type Catalog = Record<string, Record<string, Record<string, string>>>;

function catalog(locale: string): Catalog {
  return JSON.parse(readFileSync(join(translationsDir, `${locale}.json`), 'utf8'));
}

/** Keys here put the leaf after the section: `labels.status.Closed (written off)` has dots only up to the leaf. */
function value(translations: Catalog, key: string | null): unknown {
  if (key === null) return undefined;
  const [
    root,
    section,
    ...leaf
  ] = key.split('.');
  return translations[root]?.[section]?.[leaf.join('.')];
}

/** Fineract's enums, copied from its source independently of the pipe: code -> id, English value, expected key. */
const fineractEnums: Record<StatusLabelDomain, Record<string, { id: number; value: string; key: string }>> = {
  client: {
    'clientStatusType.invalid': { id: 0, value: 'Invalid', key: 'labels.catalogs.Invalid' },
    'clientStatusType.pending': { id: 100, value: 'Pending', key: 'labels.status.Pending' },
    'clientStatusType.active': { id: 300, value: 'Active', key: 'labels.status.Active' },
    'clientStatusType.transfer.in.progress': {
      id: 303,
      value: 'Transfer in progress',
      key: 'labels.status.Transfer in progress'
    },
    'clientStatusType.transfer.on.hold': { id: 304, value: 'Transfer on hold', key: 'labels.status.Transfer on hold' },
    'clientStatusType.closed': { id: 600, value: 'Closed', key: 'labels.status.Closed' },
    'clientStatusType.rejected': { id: 700, value: 'Rejected', key: 'labels.status.Rejected' },
    'clientStatusType.withdraw': { id: 800, value: 'Withdrawn', key: 'labels.status.Withdrawn' }
  },
  loan: {
    'loanStatusType.invalid': { id: 0, value: 'Invalid', key: 'labels.catalogs.Invalid' },
    'loanStatusType.submitted.and.pending.approval': {
      id: 100,
      value: 'Submitted and pending approval',
      key: 'labels.status.Submitted and pending approval'
    },
    'loanStatusType.approved': { id: 200, value: 'Approved', key: 'labels.status.Approved' },
    'loanStatusType.active': { id: 300, value: 'Active', key: 'labels.status.Active' },
    'loanStatusType.transfer.in.progress': {
      id: 303,
      value: 'Transfer in progress',
      key: 'labels.status.Transfer in progress'
    },
    'loanStatusType.transfer.on.hold': { id: 304, value: 'Transfer on hold', key: 'labels.status.Transfer on hold' },
    'loanStatusType.withdrawn.by.client': {
      id: 400,
      value: 'Withdrawn by applicant',
      key: 'labels.status.Withdrawn by applicant'
    },
    'loanStatusType.rejected': { id: 500, value: 'Rejected', key: 'labels.status.Rejected' },
    'loanStatusType.closed.obligations.met': {
      id: 600,
      value: 'Closed (obligations met)',
      key: 'labels.status.Closed (obligations met)'
    },
    'loanStatusType.closed.written.off': {
      id: 601,
      value: 'Closed (written off)',
      key: 'labels.status.Closed (written off)'
    },
    'loanStatusType.closed.reschedule.outstanding.amount': {
      id: 602,
      value: 'Closed (rescheduled)',
      key: 'labels.status.Closed (rescheduled)'
    },
    'loanStatusType.overpaid': { id: 700, value: 'Overpaid', key: 'labels.status.Overpaid' }
  },
  savings: {
    'savingsAccountStatusType.invalid': { id: 0, value: 'Invalid', key: 'labels.catalogs.Invalid' },
    'savingsAccountStatusType.submitted.and.pending.approval': {
      id: 100,
      value: 'Submitted and pending approval',
      key: 'labels.status.Submitted and pending approval'
    },
    'savingsAccountStatusType.approved': { id: 200, value: 'Approved', key: 'labels.status.Approved' },
    'savingsAccountStatusType.active': { id: 300, value: 'Active', key: 'labels.status.Active' },
    'savingsAccountStatusType.transfer.in.progress': {
      id: 303,
      value: 'Transfer in progress',
      key: 'labels.status.Transfer in progress'
    },
    'savingsAccountStatusType.transfer.on.hold': {
      id: 304,
      value: 'Transfer on hold',
      key: 'labels.status.Transfer on hold'
    },
    'savingsAccountStatusType.withdrawn.by.applicant': {
      id: 400,
      value: 'Withdrawn by applicant',
      key: 'labels.status.Withdrawn by applicant'
    },
    'savingsAccountStatusType.rejected': { id: 500, value: 'Rejected', key: 'labels.status.Rejected' },
    'savingsAccountStatusType.closed': { id: 600, value: 'Closed', key: 'labels.status.Closed' },
    'savingsAccountStatusType.pre.mature.closure': {
      id: 700,
      value: 'Premature Closed',
      key: 'labels.status.Premature Closed'
    },
    'savingsAccountStatusType.matured': { id: 800, value: 'Matured', key: 'labels.status.Matured' }
  },
  depositType: {
    'depositAccountType.invalid': { id: 0, value: 'Invalid', key: 'labels.catalogs.Invalid' },
    'depositAccountType.savingsDeposit': { id: 100, value: 'Savings', key: 'labels.catalogs.Savings' },
    'depositAccountType.fixedDeposit': { id: 200, value: 'Fixed Deposit', key: 'labels.inputs.Fixed Deposit' },
    'depositAccountType.recurringDeposit': {
      id: 300,
      value: 'Recurring Deposit',
      key: 'labels.inputs.Recurring Deposit'
    },
    'depositAccountType.currentDeposit': { id: 400, value: 'Current Deposit', key: 'labels.inputs.Current Deposit' }
  }
};

const enumCases = (Object.keys(fineractEnums) as StatusLabelDomain[]).flatMap((domain) =>
  Object.keys(fineractEnums[domain]).map((code) => ({ domain, code, ...fineractEnums[domain][code] }))
);

describe('statusLabelKey', () => {
  it.each(enumCases)('resolves $domain $code from its code alone', ({ domain, code, key }) => {
    expect(statusLabelKey(domain, { code })).toBe(key);
    expect(statusLabelKey(domain, code)).toBe(key);
  });

  it.each(enumCases)('resolves $domain $code from its id alone', ({ domain, id, key }) => {
    expect(statusLabelKey(domain, { id })).toBe(key);
    expect(statusLabelKey(domain, id)).toBe(key);
  });

  it.each(enumCases)('resolves $domain $code from its English value as a fallback', ({ domain, value, key }) => {
    expect(statusLabelKey(domain, { value })).toBe(key);
    expect(statusLabelKey(domain, value)).toBe(key);
  });

  it('lets the code decide over an English value that is translated, stale or contradictory', () => {
    expect(statusLabelKey('savings', { code: 'savingsAccountStatusType.active', value: 'Activo' })).toBe(
      'labels.status.Active'
    );
    expect(
      statusLabelKey('savings', {
        id: 300,
        code: 'savingsAccountStatusType.submitted.and.pending.approval',
        value: 'Active'
      })
    ).toBe('labels.status.Submitted and pending approval');
    expect(statusLabelKey('loan', { id: 100, value: 'Something the server localized' })).toBe(
      'labels.status.Submitted and pending approval'
    );
  });

  it('keeps each domain to its own enum', () => {
    expect(statusLabelKey('loan', { id: 600 })).toBe('labels.status.Closed (obligations met)');
    expect(statusLabelKey('savings', { id: 600 })).toBe('labels.status.Closed');
    expect(statusLabelKey('client', { id: 800 })).toBe('labels.status.Withdrawn');
    expect(statusLabelKey('loan', { id: 800 })).toBe(UNKNOWN_STATUS_LABEL_KEY);
    expect(statusLabelKey('loan', { code: 'savingsAccountStatusType.active' })).toBe(UNKNOWN_STATUS_LABEL_KEY);
    expect(statusLabelKey('depositType', { value: 'Active' })).toBe(UNKNOWN_STATUS_LABEL_KEY);
  });

  it.each([
    [
      'an unknown code',
      { code: 'savingsAccountStatusType.frozen', value: 'Active', active: true }
    ],
    [
      'an unknown id',
      { id: 999, value: 'Active', active: true }
    ],
    [
      'an unknown value',
      { value: 'Frozen', active: true }
    ],
    [
      'an unknown string',
      'Frozen'
    ],
    [
      'a fractional id',
      { id: 300.5 }
    ],
    [
      'a non-numeric id',
      { id: 'active' }
    ],
    [
      'a non-string code',
      { code: 300 }
    ],
    [
      'a non-string value',
      { value: { text: 'Active' } }
    ],
    [
      'an array',
      ['Active']
    ],
    [
      'a boolean',
      true
    ]
  ])('labels %s as Unknown, never Active', (_case, status) => {
    expect(statusLabelKey('savings', status as never)).toBe(UNKNOWN_STATUS_LABEL_KEY);
  });

  it.each([
    [
      'undefined',
      undefined
    ],
    [
      'null',
      null
    ],
    [
      'an empty string',
      ''
    ],
    [
      'an empty object',
      {}
    ],
    [
      'an object with empty identifiers',
      { id: null, code: '', value: '' }
    ],
    [
      'an inactive flag alone',
      { active: false }
    ]
  ])('returns no label for %s', (_case, status) => {
    expect(statusLabelKey('savings', status as never)).toBeNull();
  });

  it('labels a status that carries only the active flag as Active, but never a deposit type', () => {
    expect(statusLabelKey('savings', { active: true })).toBe('labels.status.Active');
    expect(statusLabelKey('loan', { active: true })).toBe('labels.status.Active');
    expect(statusLabelKey('depositType', { active: true } as never)).toBeNull();
  });

  it('tolerates surrounding whitespace and numeric-string ids', () => {
    expect(statusLabelKey('savings', ' Active ')).toBe('labels.status.Active');
    expect(statusLabelKey('loan', { id: '300' })).toBe('labels.status.Active');
    expect(statusLabelKey('client', { code: ' clientStatusType.pending ' })).toBe('labels.status.Pending');
  });
});

describe('StatusLabelPipe', () => {
  it('returns the translation key, not translated text', () => {
    const pipe = new StatusLabelPipe();
    expect(pipe.transform({ code: 'loanStatusType.overpaid' }, 'loan')).toBe('labels.status.Overpaid');
    expect(pipe.transform(undefined, 'loan')).toBeNull();
  });
});

describe('status colours are independent of status labels', () => {
  const statusLookup = new StatusLookupPipe();

  it.each([
    [
      'loanStatusType.submitted.and.pending.approval',
      'status-pending'
    ],
    [
      'loanStatusType.approved',
      'status-approved'
    ],
    [
      'loanStatusType.active',
      'status-active'
    ],
    [
      'loanStatusType.overpaid',
      'status-overpaid'
    ],
    [
      'loanStatusType.closed.obligations.met',
      'status-unknown'
    ],
    [
      'savingsAccountStatusType.submitted.and.pending.approval',
      'status-pending'
    ],
    [
      'savingsAccountStatusType.approved',
      'status-approved'
    ],
    [
      'savingsAccountStatusType.active',
      'status-active'
    ],
    [
      'savingsAccountStatusType.matured',
      'status-matured'
    ],
    [
      'clientStatusType.pending',
      'status-pending'
    ],
    [
      'clientStatusType.active',
      'status-active'
    ],
    [
      'clientStatusType.closed',
      'status-closed'
    ],
    [
      'clientStatusType.transfer.on.hold',
      'status-transfer-hold'
    ]
  ])('still maps %s to %s', (code, cssClass) => {
    expect(statusLookup.transform(code)).toBe(cssClass);
  });
});

describe('status label catalogs', () => {
  it('covers every catalog the app ships', () => {
    const shipped = readdirSync(translationsDir)
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.replace(/\.json$/, ''))
      .sort();
    expect(shipped).toEqual(locales);
  });

  it.each(locales)('defines every status label in %s', (locale) => {
    const translations = catalog(locale);
    const english = catalog('en-US');
    for (const key of STATUS_LABEL_KEYS) {
      const text = value(translations, key);
      expect({ key, text: typeof text === 'string' && text.trim().length > 0 }).toEqual({ key, text: true });
      expect({ key, rawKey: String(text).startsWith('labels.') }).toEqual({ key, rawKey: false });
      if (locale !== 'en-US') {
        expect({ key, copiedEnglish: text === value(english, key) }).toEqual({ key, copiedEnglish: false });
      }
    }
  });
});
