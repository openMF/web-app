/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TreasuryCodeGroup, dimensionStatusGroup } from '../shared/treasury-label.pipe';
import { AuditEntry } from './treasury-audit.models';

/** One recorded detail with a text of its own. */
export interface AuditFact {
  label: string;
  values: string[];
  /** The values are codes of this group. */
  group?: TreasuryCodeGroup;
  /** The value is an amount of this currency. */
  currency?: string;
  /** The values say why a batch needs more signatures or was refused. */
  limitReasons?: boolean;
}

interface Field {
  label: string;
  group?: TreasuryCodeGroup;
  limitReasons?: boolean;
}

/**
 * Details that this screen knows and may show. The backend can record others, such as the keys of a
 * request: those are never shown, only the fact that there is more.
 */
const FIELDS: Record<string, Field> = {
  service: { label: 'treasury.fields.service' },
  items: { label: 'treasury.fields.transactions' },
  transactions: { label: 'treasury.fields.transactions' },
  configurationVersion: { label: 'treasury.fields.configurationVersion' },
  policy: { label: 'treasury.fields.policy' },
  requirement: { label: 'treasury.fields.requirement', group: 'requirement' },
  risk: { label: 'treasury.fields.risk', group: 'risk' },
  reasons: { label: 'treasury.fields.exceededLimits', limitReasons: true },
  batch: { label: 'treasury.fields.batch' },
  movement: { label: 'treasury.fields.internalReference' },
  trackingReference: { label: 'treasury.fields.trackingReference' },
  resultCode: { label: 'treasury.fields.resultCode' },
  source: { label: 'treasury.fields.source', group: 'source' },
  findings: { label: 'treasury.operations.findings', group: 'finding' },
  statementRecord: { label: 'treasury.operations.records' },
  fileId: { label: 'treasury.fields.fileId' },
  line: { label: 'treasury.fields.line' },
  stpEventId: { label: 'treasury.codes.issueKind.STP_EVENT' },
  runId: { label: 'treasury.fields.run' },
  rule: { label: 'treasury.fields.settlementRule' },
  postings: { label: 'treasury.fields.postingReferences' },
  code: { label: 'treasury.fields.errorCode' },
  resolution: { label: 'treasury.fields.resolution', group: 'issueResolution' }
};
/** Filters of an exported report. The folio only ever arrives withheld. */
const REPORT_FIELDS: Record<string, Field> = {
  report: { label: 'treasury.fields.report', group: 'report' },
  classification: { label: 'treasury.fields.classification', group: 'classification' },
  transactionType: { label: 'treasury.fields.transactionType', group: 'transactionType' },
  channel: { label: 'treasury.fields.channel', group: 'channel' },
  direction: { label: 'treasury.fields.direction', group: 'direction' },
  currencyCode: { label: 'treasury.fields.currency' },
  officeId: { label: 'treasury.operations.officeId' },
  authorizationStatus: { label: 'treasury.fields.authorizationStatus', group: 'authorization' },
  processingStatus: { label: 'treasury.fields.processingStatus', group: 'processing' },
  reconciliationStatus: { label: 'treasury.fields.reconciliationStatus', group: 'reconciliation' },
  reference: { label: 'treasury.fields.reference' },
  externalReference: { label: 'treasury.fields.externalReference' }
};

/** The recorded details that can be shown, and whether there are others. */
export function auditDetails({ details }: AuditEntry): { facts: AuditFact[]; more: boolean } {
  if (details === null || details === undefined) {
    return { facts: [], more: false };
  }
  if (typeof details !== 'object' || Array.isArray(details)) {
    return { facts: [], more: true };
  }
  const { filters, amount, currency, ...rest } = details as Record<string, unknown>;
  const recorded = known(rest, FIELDS);
  const exported = isRecord(filters) ? known(filters, REPORT_FIELDS) : { facts: [], more: filters !== undefined };
  const money = typeof amount === 'string' && typeof currency === 'string';
  return {
    facts: [
      ...recorded.facts,
      ...(money ? [{ label: 'treasury.fields.amount', values: [amount], currency }] : []),
      ...exported.facts
    ],
    more: recorded.more || exported.more || (!money && (amount !== undefined || currency !== undefined))
  };
}

/** Which texts name the statuses of an event: each kind of record has its own. */
export function auditStatusGroup({ source, resource, dimension }: AuditEntry): TreasuryCodeGroup {
  if (source === 'FILE' || resource === 'FILE') {
    return 'file';
  }
  if (source === 'STP') {
    return 'stpEvent';
  }
  switch (resource) {
    case 'CONFIGURATION':
      return 'configuration';
    case 'ACCESSORY':
      return 'accessory';
    case 'ISSUE':
      return 'issue';
    case 'STATEMENT_RECORD':
      return 'statement';
    default:
      return dimensionStatusGroup(dimension);
  }
}

/** Page of the record an event is about; `null` when there is none, or none that this user may open. */
export function auditLink({ resource, resourceId }: AuditEntry, headOffice: boolean): (string | number)[] | null {
  switch (resource) {
    case 'TRANSACTION':
      return [
        '/organization/treasury/reconciliation/transactions',
        resourceId
      ];
    case 'STATEMENT_RECORD':
      return [
        '/organization/treasury/reconciliation/records',
        resourceId
      ];
    case 'CONFIGURATION':
      return [
        '/organization/treasury/configuration/versions',
        resourceId
      ];
    case 'BATCH':
      return headOffice ? [
            '/organization/treasury/batches',
            resourceId
          ] : null;
    default:
      return null;
  }
}

function known(
  recorded: Record<string, unknown>,
  fields: Record<string, Field>
): { facts: AuditFact[]; more: boolean } {
  const facts: AuditFact[] = [];
  let more = false;
  for (const [
    name,
    value
  ] of Object.entries(recorded)) {
    const values = texts(value);
    if (!Object.hasOwn(fields, name) || !values) {
      more ||= value !== null;
    } else if (values.length) {
      facts.push({ ...fields[name], values });
    }
  }
  return { facts, more };
}

/** Plain texts and numbers only; `null` for anything with a structure of its own. */
function texts(value: unknown): string[] | null {
  const values = Array.isArray(value) ? value : [value];
  return values.every((item) => typeof item === 'string' || typeof item === 'number') ? values.map(String) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
