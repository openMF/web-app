/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { LegalFormId } from 'app/clients/models/legal-form.enum';
import { Credentials } from 'app/core/authentication/credentials.model';

export interface MakerCheckerRecord {
  id: number;
  actionName: string;
  entityName: string;
  resourceId?: number;
  clientId?: number;
  clientName?: string;
  loanId?: number;
  loanAccountNo?: string;
  savingsAccountNo?: string;
  madeOnDate?: number | string;
  processingResult?: string;
  maker?: string;
  commandAsJson?: string;
}

export function checkerPermission(row: MakerCheckerRecord): string {
  return `${row.actionName}_${row.entityName}_CHECKER`.toUpperCase();
}

export function isOwnRequest(row: MakerCheckerRecord, credentials: Credentials | null): boolean {
  // AuditData.maker is the login username, never the staff/display name.
  // Treat case variants conservatively; backend user IDs remain the final authority.
  return (
    typeof row?.maker === 'string' &&
    typeof credentials?.username === 'string' &&
    !!row.maker &&
    !!credentials.username &&
    row.maker.toLowerCase() === credentials.username.toLowerCase()
  );
}

/**
 * Whether the user may approve or reject the request. Like Fineract, a user may check their own
 * request only when enable-same-maker-checker is on or they are a checker super user.
 */
export function canReviewRequest(
  row: MakerCheckerRecord,
  credentials: Credentials | null,
  sameMakerCheckerEnabled = false
): boolean {
  if (
    !Number.isSafeInteger(row?.id) ||
    row.id <= 0 ||
    typeof row?.maker !== 'string' ||
    !row.maker.trim() ||
    typeof credentials?.username !== 'string' ||
    !credentials.username
  )
    return false;
  const permissions = credentials.permissions || [];
  const checkerSuperUser =
    Array.isArray(permissions) &&
    permissions.some((permission) => [
        'ALL_FUNCTIONS',
        'CHECKER_SUPER_USER'
      ].includes(permission));
  if (isOwnRequest(row, credentials) && !sameMakerCheckerEnabled && !checkerSuperUser) return false;
  return (
    typeof row.actionName === 'string' &&
    !!row.actionName &&
    typeof row.entityName === 'string' &&
    !!row.entityName &&
    Array.isArray(permissions) &&
    permissions.some((permission) => [
        'ALL_FUNCTIONS',
        'CHECKER_SUPER_USER',
        checkerPermission(row)
      ].includes(permission))
  );
}

export function isPendingAudit(row: MakerCheckerRecord): boolean {
  return [
    'awaitingapproval',
    'commandprocessingresulttypeawaitingapproval'
  ].includes(
    String(row.processingResult || '')
      .toLowerCase()
      .replace(/[^a-z]/g, '')
  );
}

const sensitiveField =
  /password|passwd|pwd|token|secret|credential|authorization|authentication|privatekey|apikey|accesskey|signingkey|^auth$|securityanswer|pin(number|code)?$|cardnumber|cvv|cvc/;

class ExactNumber {
  constructor(readonly digits: string) {}
}

const numberMarker = '\u0000audit-number:';

function parseExact(json: string): unknown {
  // Validate first so rewriting tokens cannot make invalid JSON valid.
  JSON.parse(json);
  const encoded = json.replace(
    /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    (token, quoted: string, colon: string, digits: string) => {
      if (digits !== undefined) return JSON.stringify(numberMarker + 'n' + digits);
      if (colon) return token;
      const value: string = JSON.parse(quoted);
      return value.startsWith(numberMarker) ? JSON.stringify(numberMarker + 's' + value) : token;
    }
  );
  return JSON.parse(encoded, (_key, value: unknown) => {
    if (typeof value !== 'string' || !value.startsWith(numberMarker)) return value;
    const payload = value.slice(numberMarker.length);
    return payload.startsWith('n') ? new ExactNumber(payload.slice(1)) : payload.slice(1);
  });
}

function formatExact(value: unknown, depth = 0): string {
  if (value instanceof ExactNumber) return value.digits;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const array = Array.isArray(value);
  const open = array ? '[' : '{';
  const close = array ? ']' : '}';
  const entries = array
    ? value.map((item) => formatExact(item, depth + 1))
    : Object.entries(value).map(
        ([
          key,
          item
        ]) => JSON.stringify(key) + ': ' + formatExact(item, depth + 1)
      );
  if (!entries.length) return open + close;
  const indent = '  '.repeat(depth);
  return open + '\n' + entries.map((entry) => indent + '  ' + entry).join(',\n') + '\n' + indent + close;
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > 32) return '[REDACTED]';
  if (value instanceof ExactNumber) return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(
        ([
          key,
          item
        ]) => [
          key,
          sensitiveField.test(key.toLowerCase().replace(/[^a-z0-9]/g, '')) ? '[REDACTED]' : redact(item, depth + 1)
        ]
      )
    );
  }
  // Some commands embed JSON as a string (for example a batch body).
  if (typeof value === 'string' && /^[\s]*[\[{]/.test(value)) {
    try {
      return formatExact(redact(parseExact(value), depth + 1));
    } catch {
      return '[REDACTED]';
    }
  }
  return value;
}

export interface AuditPresentation {
  malformed: boolean;
  json: string;
  fields: { key: string; label: string; value: string | null }[];
}

const fieldLabels: Record<string, string> = {
  mobileNo: extract('labels.inputs.Mobile Number'),
  emailAddress: extract('labels.inputs.Email'),
  firstname: extract('labels.inputs.First Name'),
  lastname: extract('labels.inputs.Last Name'),
  officeId: extract('labels.inputs.Office'),
  activationDate: extract('labels.inputs.Activation Date'),
  submittedOnDate: extract('labels.inputs.Submitted On'),
  externalId: extract('labels.inputs.External Id'),
  accountNo: extract('labels.inputs.Account Number'),
  principal: extract('labels.inputs.Principal'),
  dateFormat: extract('checkerInbox.review.dateFormat'),
  locale: extract('checkerInbox.review.locale')
};

/** Only submitted values are authoritative. There is no historical before snapshot
 * in AuditData; even payload keys called oldValue are simply requested data. */
export function presentAudit(command: unknown): AuditPresentation {
  if (command === null || command === undefined || command === '') return { malformed: false, json: '', fields: [] };
  try {
    if (typeof command !== 'string' || command.length > 1000000) throw new Error();
    const parsed = redact(parseExact(command));
    const entries: [
      string,
      unknown
    ][] =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !(parsed instanceof ExactNumber)
        ? Object.entries(parsed)
        : [[
              'value',
              parsed
            ]];
    return {
      malformed: false,
      json: formatExact(parsed),
      fields: entries.map(
        ([
          key,
          value
        ]) => ({
          key,
          label: Object.hasOwn(fieldLabels, key) ? fieldLabels[key] : '',
          value: value === null || value === '' ? null : typeof value === 'string' ? value : formatExact(value)
        })
      )
    };
  } catch {
    // Never display malformed raw text: it may contain credentials that cannot be redacted safely.
    return { malformed: true, json: '', fields: [] };
  }
}

/** A legal form confirmed by Fineract, or 'unknown' when the value is missing or unsupported. */
export type LegalForm = LegalFormId | 'unknown';

/**
 * Where a request's type of person can come from. It is never inferred from names,
 * gender, account numbers, tax identifiers or the technical entity name.
 * - client: the request carries Fineract's own client_id; read that client's legal form.
 * - pendingClient: CREATE CLIENT has no client yet; only the submitted legalFormId exists.
 * - unresolved: the request concerns a customer or account, but no client ID is recorded.
 * - notApplicable: the request has no customer relationship (accounting, configuration, ...).
 */
export type PersonTypeSource =
  { kind: 'client'; clientId: number } | { kind: 'pendingClient' } | { kind: 'unresolved' } | { kind: 'notApplicable' };

/** Fineract entities that act on a customer's record or accounts. Every CLIENT command except
 * CREATE stores client_id, but account commands (CREATE LOAN, savings deposits, ...) usually
 * record only the account, so their customer cannot be verified from the request alone. */
const customerEntities = new Set([
  'ACCOUNTTRANSFER',
  'ADDRESS',
  'COLLATERAL',
  'FAMILYMEMBERS',
  'FIXEDDEPOSITACCOUNT',
  'GLIMLOAN',
  'GSIMACCOUNT',
  'GUARANTOR',
  'LOAN',
  'RECURRINGDEPOSITACCOUNT',
  'SAVINGSACCOUNT',
  'SHAREACCOUNT',
  'STANDINGINSTRUCTION',
  'WORKINGCAPITALLOAN'
]);

export function personTypeSource(row: MakerCheckerRecord | null): PersonTypeSource {
  if (Number.isSafeInteger(row?.clientId) && row.clientId > 0) return { kind: 'client', clientId: row.clientId };
  if (row?.entityName === 'CLIENT' && row.actionName === 'CREATE') return { kind: 'pendingClient' };
  const entity = typeof row?.entityName === 'string' ? row.entityName : '';
  return entity.startsWith('CLIENT') ||
    customerEntities.has(entity) ||
    !!(row?.loanId || row?.loanAccountNo || row?.savingsAccountNo || row?.clientName)
    ? { kind: 'unresolved' }
    : { kind: 'notApplicable' };
}

function supportedLegalForm(value: unknown): LegalForm {
  return value === LegalFormId.PERSON || value === LegalFormId.ENTITY ? value : 'unknown';
}

/** The legal form in a `GET /clients/{id}` response, or undefined when the response is not that client. */
export function clientLegalForm(client: unknown, clientId: number): LegalForm | undefined {
  if (!client || typeof client !== 'object' || (client as { id?: unknown }).id !== clientId) return undefined;
  return supportedLegalForm((client as { legalForm?: { id?: unknown } }).legalForm?.id);
}

/**
 * The legalFormId a CLIENT create or update command explicitly submitted. Returns undefined when
 * the command submitted none or its payload cannot be read, and 'unknown' for an unsupported value.
 * This is requested data awaiting approval, never the client's persisted classification.
 */
export function requestedLegalForm(record: MakerCheckerRecord | null): LegalForm | undefined {
  if (record?.entityName !== 'CLIENT' || ![
      'CREATE',
      'UPDATE'
    ].includes(
      record.actionName
    ) || typeof record.commandAsJson !== 'string' || record.commandAsJson.length > 1000000) return undefined;
  let payload: unknown;
  try {
    payload = parseExact(record.commandAsJson);
  } catch {
    return undefined;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Object.hasOwn(payload, 'legalFormId'))
    return undefined;
  const value = (payload as Record<string, unknown>).legalFormId;
  // `/audits/{id}` re-serialises the payload through Gson, which writes the integer 2 as 2.0.
  const digits =
    value instanceof ExactNumber ? /^([12])(?:\.0+)?$/.exec(value.digits)?.[1] : typeof value === 'string' ? value : '';
  return supportedLegalForm(digits === '1' || digits === '2' ? Number(digits) : undefined);
}

/**
 * Whether the user holds any checker permission, and so may decide some maker-checker requests.
 * It only decides whether the decision controls are offered: each request is still checked
 * against its own action permission (`canReviewRequest`), and Fineract rechecks every decision.
 */
export function hasCheckerAuthority(credentials: Credentials | null): boolean {
  const permissions = credentials?.permissions;
  return (
    Array.isArray(permissions) &&
    permissions.some(
      (permission) =>
        permission === 'ALL_FUNCTIONS' ||
        permission === 'CHECKER_SUPER_USER' ||
        (typeof permission === 'string' && permission.endsWith('_CHECKER'))
    )
  );
}
