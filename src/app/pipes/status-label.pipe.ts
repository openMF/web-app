/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform } from '@angular/core';
import { _ as extract } from '@ngx-translate/core';

/** Fineract enumerations whose values this pipe resolves to translation keys. */
export type StatusLabelDomain = 'client' | 'loan' | 'savings' | 'depositType';

/** The identifying parts of a Fineract `EnumOptionData` or one of its status subclasses. */
export interface StatusLabelSource {
  id?: number | string | null;
  code?: string | null;
  value?: string | null;
  active?: boolean | null;
}

/** Shown for a status that is present but not one of the values Fineract defines. */
export const UNKNOWN_STATUS_LABEL_KEY = extract('labels.catalogs.Unknown');

const INVALID = extract('labels.catalogs.Invalid');
const ACTIVE = extract('labels.status.Active');
const APPROVED = extract('labels.status.Approved');
const CLOSED = extract('labels.status.Closed');
const PENDING_APPROVAL = extract('labels.status.Submitted and pending approval');
const REJECTED = extract('labels.status.Rejected');
const TRANSFER_IN_PROGRESS = extract('labels.status.Transfer in progress');
const TRANSFER_ON_HOLD = extract('labels.status.Transfer on hold');
const WITHDRAWN_BY_APPLICANT = extract('labels.status.Withdrawn by applicant');

/** A Fineract enum constant's numeric id, the English value Fineract sends with it, and its translation key. */
interface StatusLabelEntry {
  id: number;
  value: string;
  key: string;
}

/**
 * Keyed by enum code. Copied from Fineract's `ClientStatus`, `LoanStatus`, `SavingsAccountStatusType` and
 * `DepositAccountType`, with the English values `ClientEnumerations`, `LoanEnumerations` and `SavingsEnumerations` send.
 */
const STATUS_LABELS: Record<StatusLabelDomain, Record<string, StatusLabelEntry>> = {
  client: {
    'clientStatusType.invalid': { id: 0, value: 'Invalid', key: INVALID },
    'clientStatusType.pending': { id: 100, value: 'Pending', key: extract('labels.status.Pending') },
    'clientStatusType.active': { id: 300, value: 'Active', key: ACTIVE },
    'clientStatusType.transfer.in.progress': { id: 303, value: 'Transfer in progress', key: TRANSFER_IN_PROGRESS },
    'clientStatusType.transfer.on.hold': { id: 304, value: 'Transfer on hold', key: TRANSFER_ON_HOLD },
    'clientStatusType.closed': { id: 600, value: 'Closed', key: CLOSED },
    'clientStatusType.rejected': { id: 700, value: 'Rejected', key: REJECTED },
    'clientStatusType.withdraw': { id: 800, value: 'Withdrawn', key: extract('labels.status.Withdrawn') }
  },
  loan: {
    'loanStatusType.invalid': { id: 0, value: 'Invalid', key: INVALID },
    'loanStatusType.submitted.and.pending.approval': {
      id: 100,
      value: 'Submitted and pending approval',
      key: PENDING_APPROVAL
    },
    'loanStatusType.approved': { id: 200, value: 'Approved', key: APPROVED },
    'loanStatusType.active': { id: 300, value: 'Active', key: ACTIVE },
    'loanStatusType.transfer.in.progress': { id: 303, value: 'Transfer in progress', key: TRANSFER_IN_PROGRESS },
    'loanStatusType.transfer.on.hold': { id: 304, value: 'Transfer on hold', key: TRANSFER_ON_HOLD },
    'loanStatusType.withdrawn.by.client': { id: 400, value: 'Withdrawn by applicant', key: WITHDRAWN_BY_APPLICANT },
    'loanStatusType.rejected': { id: 500, value: 'Rejected', key: REJECTED },
    'loanStatusType.closed.obligations.met': {
      id: 600,
      value: 'Closed (obligations met)',
      key: extract('labels.status.Closed (obligations met)')
    },
    'loanStatusType.closed.written.off': {
      id: 601,
      value: 'Closed (written off)',
      key: extract('labels.status.Closed (written off)')
    },
    'loanStatusType.closed.reschedule.outstanding.amount': {
      id: 602,
      value: 'Closed (rescheduled)',
      key: extract('labels.status.Closed (rescheduled)')
    },
    'loanStatusType.overpaid': { id: 700, value: 'Overpaid', key: extract('labels.status.Overpaid') }
  },
  savings: {
    'savingsAccountStatusType.invalid': { id: 0, value: 'Invalid', key: INVALID },
    'savingsAccountStatusType.submitted.and.pending.approval': {
      id: 100,
      value: 'Submitted and pending approval',
      key: PENDING_APPROVAL
    },
    'savingsAccountStatusType.approved': { id: 200, value: 'Approved', key: APPROVED },
    'savingsAccountStatusType.active': { id: 300, value: 'Active', key: ACTIVE },
    'savingsAccountStatusType.transfer.in.progress': {
      id: 303,
      value: 'Transfer in progress',
      key: TRANSFER_IN_PROGRESS
    },
    'savingsAccountStatusType.transfer.on.hold': { id: 304, value: 'Transfer on hold', key: TRANSFER_ON_HOLD },
    'savingsAccountStatusType.withdrawn.by.applicant': {
      id: 400,
      value: 'Withdrawn by applicant',
      key: WITHDRAWN_BY_APPLICANT
    },
    'savingsAccountStatusType.rejected': { id: 500, value: 'Rejected', key: REJECTED },
    'savingsAccountStatusType.closed': { id: 600, value: 'Closed', key: CLOSED },
    'savingsAccountStatusType.pre.mature.closure': {
      id: 700,
      value: 'Premature Closed',
      key: extract('labels.status.Premature Closed')
    },
    'savingsAccountStatusType.matured': { id: 800, value: 'Matured', key: extract('labels.status.Matured') }
  },
  depositType: {
    'depositAccountType.invalid': { id: 0, value: 'Invalid', key: INVALID },
    'depositAccountType.savingsDeposit': { id: 100, value: 'Savings', key: extract('labels.catalogs.Savings') },
    'depositAccountType.fixedDeposit': {
      id: 200,
      value: 'Fixed Deposit',
      key: extract('labels.inputs.Fixed Deposit')
    },
    'depositAccountType.recurringDeposit': {
      id: 300,
      value: 'Recurring Deposit',
      key: extract('labels.inputs.Recurring Deposit')
    },
    'depositAccountType.currentDeposit': {
      id: 400,
      value: 'Current Deposit',
      key: extract('labels.inputs.Current Deposit')
    }
  }
};

interface StatusLabelLookup {
  byCode: Map<string, string>;
  byId: Map<number, string>;
  byValue: Map<string, string>;
}

function buildLookup(entries: Record<string, StatusLabelEntry>): StatusLabelLookup {
  const lookup: StatusLabelLookup = { byCode: new Map(), byId: new Map(), byValue: new Map() };
  for (const code of Object.keys(entries)) {
    const { id, value, key } = entries[code];
    lookup.byCode.set(code, key);
    lookup.byId.set(id, key);
    lookup.byValue.set(value, key);
  }
  return lookup;
}

const LOOKUPS: Record<StatusLabelDomain, StatusLabelLookup> = {
  client: buildLookup(STATUS_LABELS.client),
  loan: buildLookup(STATUS_LABELS.loan),
  savings: buildLookup(STATUS_LABELS.savings),
  depositType: buildLookup(STATUS_LABELS.depositType)
};

/** Every translation key the resolver can return, for catalog consistency checks. */
export const STATUS_LABEL_KEYS: readonly string[] = [
  ...new Set([
    UNKNOWN_STATUS_LABEL_KEY,
    ...Object.values(STATUS_LABELS).flatMap((entries) => Object.values(entries).map(({ key }) => key))
  ])
];

function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

function labelForId(lookup: StatusLabelLookup, id: unknown): string {
  const numericId =
    typeof id === 'number' ? id : typeof id === 'string' && /^\d+$/.test(id.trim()) ? Number(id) : Number.NaN;
  return lookup.byId.get(numericId) ?? UNKNOWN_STATUS_LABEL_KEY;
}

function labelFor(map: Map<string, string>, text: unknown): string {
  return (typeof text === 'string' && map.get(text.trim())) || UNKNOWN_STATUS_LABEL_KEY;
}

/**
 * Resolves a Fineract enum value to the translation key that labels it.
 *
 * The first identifier present decides: the code, then the numeric id, then the English value, which only older or
 * partial responses rely on. An identifier that is present but unrecognized resolves to `UNKNOWN_STATUS_LABEL_KEY`
 * rather than falling through to a weaker one, so an unknown status never borrows another status's label. A status
 * that carries none of them but is flagged `active` is labelled Active, as the flag is read elsewhere. Returns `null`
 * when there is no status to label.
 *
 * The result is a key, not translated text, so it stays correct across language changes: pass it to the `translate`
 * pipe or to `TranslateService`. It is for display only; never use it to decide what an account allows.
 */
export function statusLabelKey(
  domain: StatusLabelDomain,
  status: StatusLabelSource | string | number | null | undefined
): string | null {
  const lookup = LOOKUPS[domain];
  if (!lookup || !present(status)) return null;
  if (typeof status === 'number') return labelForId(lookup, status);
  if (typeof status === 'string') {
    const text = status.trim();
    return lookup.byCode.get(text) ?? labelFor(lookup.byValue, text);
  }
  if (typeof status !== 'object' || Array.isArray(status)) return UNKNOWN_STATUS_LABEL_KEY;

  const { code, id, value, active } = status;
  if (present(code)) return labelFor(lookup.byCode, code);
  if (present(id)) return labelForId(lookup, id);
  if (present(value)) return labelFor(lookup.byValue, value);
  return active === true && domain !== 'depositType' ? ACTIVE : null;
}

/**
 * Translation key for a Fineract client, loan or savings status, or a savings deposit type:
 * `{{ loan.status | statusLabel: 'loan' | translate }}`. See {@link statusLabelKey}.
 *
 * Kept separate from `statusLookup`, which picks the status colour.
 */
@Pipe({ name: 'statusLabel' })
export class StatusLabelPipe implements PipeTransform {
  transform(status: StatusLabelSource | string | number | null | undefined, domain: StatusLabelDomain): string | null {
    return statusLabelKey(domain, status);
  }
}
