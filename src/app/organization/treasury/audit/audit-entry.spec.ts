/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { auditDetails, auditLink, auditStatusGroup } from './audit-entry';
import { FILE_STEP, SIGNATURE } from '../testing/treasury-report.fixtures';
import { AuditEntry } from './treasury-audit.models';

const labels = (details: unknown) => auditDetails({ ...SIGNATURE, details }).facts.map(({ label }) => label);

describe('auditDetails', () => {
  it('names what it knows and only says that there is more', () => {
    const { facts, more } = auditDetails(SIGNATURE);

    expect(facts).toEqual([
      { label: 'treasury.fields.policy', values: ['POLICY-1'] },
      { label: 'treasury.fields.requirement', group: 'requirement', values: ['STANDARD'] },
      { label: 'treasury.fields.amount', values: ['9007199254740993.01'], currency: 'MXN' }
    ]);
    expect(more).toBe(true);
    expect(JSON.stringify(facts)).not.toContain('secret');
  });

  it.each([
    [
      'nothing',
      null,
      false
    ],
    [
      'a text',
      'account 012345678901234567',
      true
    ],
    [
      'a list',
      ['012345678901234567'],
      true
    ],
    [
      'an unknown field',
      { destinationAccount: '012345678901234567' },
      true
    ],
    [
      'a known field with a structure of its own',
      { batch: { account: '012345678901234567' } },
      true
    ],
    [
      'a name that every object has',
      { constructor: 'x', toString: 'y' },
      true
    ],
    [
      'an amount without its currency',
      { amount: '5' },
      true
    ]
  ])('shows nothing of %s', (_, details, more) => {
    expect(auditDetails({ ...SIGNATURE, details })).toEqual({ facts: [], more });
  });

  it('leaves out what was not recorded', () => {
    expect(auditDetails({ ...SIGNATURE, details: { policy: null, findings: [] } })).toEqual({ facts: [], more: false });
  });

  it('names the findings and the reasons of a decision', () => {
    expect(
      auditDetails({ ...SIGNATURE, details: { findings: ['AMOUNT_MISMATCH'], reasons: ['DAILY_LIMIT_EXCEEDED'] } })
        .facts
    ).toEqual([
      { label: 'treasury.operations.findings', group: 'finding', values: ['AMOUNT_MISMATCH'] },
      { label: 'treasury.fields.exceededLimits', limitReasons: true, values: ['DAILY_LIMIT_EXCEEDED'] }
    ]);
  });

  it('names the filters of an exported report', () => {
    const details = { filters: { classification: 'CUSTOMER', folio: 'withheld' }, transactions: 3 };

    expect(labels(details)).toEqual([
      'treasury.fields.transactions',
      'treasury.fields.classification'
    ]);
    expect(auditDetails({ ...SIGNATURE, details }).more).toBe(true);
    expect(labels({ filters: {}, transactions: 3 })).toEqual(['treasury.fields.transactions']);
    expect(auditDetails({ ...SIGNATURE, details: { filters: 'x' } })).toEqual({ facts: [], more: true });
  });
});

describe('auditStatusGroup', () => {
  it.each<[
      Partial<AuditEntry>,
      string
    ]>([
    [
      { source: 'FILE', resource: 'EXCHANGE_FILE' },
      'file'
    ],
    [
      { resource: 'FILE' },
      'file'
    ],
    [
      { source: 'STP', resource: 'STP_EVENT' },
      'stpEvent'
    ],
    [
      { resource: 'CONFIGURATION' },
      'configuration'
    ],
    [
      { resource: 'ACCESSORY' },
      'accessory'
    ],
    [
      { resource: 'ISSUE' },
      'issue'
    ],
    [
      { resource: 'STATEMENT_RECORD', dimension: 'RECONCILIATION' },
      'statement'
    ],
    [
      { resource: 'TRANSACTION', dimension: 'CLASSIFICATION' },
      'transactionType'
    ],
    [
      { resource: 'BATCH', dimension: 'AUTHORIZATION' },
      'authorization'
    ],
    [
      { resource: 'TRANSACTION', dimension: 'RECONCILIATION' },
      'reconciliation'
    ],
    [
      { resource: 'TRANSACTION', dimension: 'PROCESSING' },
      'processing'
    ],
    [
      { resource: 'TRANSACTION', dimension: null },
      'processing'
    ]
  ])('reads the statuses of %j as %s', (entry, group) => {
    expect(auditStatusGroup({ ...SIGNATURE, ...entry })).toBe(group);
  });
});

describe('auditLink', () => {
  const link = (resource: string, headOffice = true) => auditLink({ ...SIGNATURE, resource }, headOffice)?.join('/');

  it('leads to the record of an event', () => {
    expect(link('TRANSACTION')).toBe('/organization/treasury/reconciliation/transactions/4');
    expect(link('STATEMENT_RECORD')).toBe('/organization/treasury/reconciliation/records/4');
    expect(link('CONFIGURATION')).toBe('/organization/treasury/configuration/versions/4');
    expect(link('BATCH')).toBe('/organization/treasury/batches/4');
  });

  it('offers no page that is missing or that the user may not open', () => {
    expect(link('BATCH', false)).toBeUndefined();
    expect(auditLink(FILE_STEP, true)).toBeNull();
    expect(link('REPORT')).toBeUndefined();
  });
});
