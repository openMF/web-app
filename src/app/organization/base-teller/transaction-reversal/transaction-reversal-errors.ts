/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';

function extract(key: string): string {
  return key;
}

export const CASHIER_REQUIRED = extract('transactionReversal.errors.cashierRequired');
export const INVALID_AUTHORIZATION = extract('transactionReversal.errors.invalidAuthorization');
export const REVERSAL_CONFLICT = extract('transactionReversal.errors.conflict');
export const REVERSAL_DUPLICATE = extract('transactionReversal.errors.duplicate');
const STALE_REVERSAL = extract('transactionReversal.errors.stale');
const ALREADY_REVERSED = extract('transactionReversal.errors.alreadyReversed');
const CLOSED_SESSION = extract('transactionReversal.errors.closedSession');
const UNSUPPORTED_SOURCE = extract('transactionReversal.errors.unsupported');
const NOT_FOUND = extract('transactionReversal.errors.notFound');
const codes = new Map([
  [
    'cashier.required',
    CASHIER_REQUIRED
  ],
  [
    'office.required',
    extract('transactionReversal.errors.officeRequired')
  ],
  [
    'authorization.required',
    INVALID_AUTHORIZATION
  ],
  [
    'authorization.invalid',
    INVALID_AUTHORIZATION
  ],
  [
    'authorization.self',
    extract('transactionReversal.errors.selfAuthorization')
  ],
  [
    'authorization.scope',
    extract('transactionReversal.errors.authorizationScope')
  ],
  [
    'source.unsupported',
    UNSUPPORTED_SOURCE
  ],
  [
    'not.found',
    NOT_FOUND
  ],
  [
    'idempotency.conflict',
    REVERSAL_DUPLICATE
  ],
  [
    'cash.insufficient',
    extract('transactionReversal.errors.insufficientCash')
  ],
  [
    'cash.total',
    extract('transactionReversal.errors.cashTotal')
  ],
  [
    'cash.required',
    extract('transactionReversal.errors.cashTotal')
  ],
  [
    'cash.invalid',
    extract('transactionReversal.errors.cashTotal')
  ],
  [
    'exchange.breakdown',
    extract('transactionReversal.errors.cashTotal')
  ]
]);

interface ErrorDetail {
  userMessageGlobalisationCode?: string;
  developerMessage?: string;
  defaultUserMessage?: string;
}

export function reversalErrorKey(error: HttpErrorResponse): string {
  if (error.status === 401) return ''; // The shared handler reports expired sessions.
  let body = error.error;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const nested: ErrorDetail[] = Array.isArray(body?.errors) ? body.errors : [];
  for (const detail of [
    ...nested,
    body as ErrorDetail
  ]) {
    const raw = detail?.userMessageGlobalisationCode;
    if (typeof raw !== 'string') continue;
    const code = raw.replace(/^error\.msg\.base\.teller\.transaction\.(?:reversal|history)\./, '');
    const key = codes.get(code);
    if (key) return key;
    if (code.startsWith('checks.')) return extract('transactionReversal.errors.checks');
    if (code === 'source.ineligible') {
      const message = String(detail.developerMessage ?? detail.defaultUserMessage ?? '').toLowerCase();
      if (message.includes('already reversed')) return ALREADY_REVERSED;
      if (message.includes('no complete reversal mechanism')) return UNSUPPORTED_SOURCE;
      if (message.includes('closing') || message.includes('session')) return CLOSED_SESSION;
      return STALE_REVERSAL;
    }
  }
  if (error.status === 0) return extract('transactionReversal.errors.network');
  if (error.status === 403) return extract('transactionReversal.errors.forbidden');
  if (error.status === 404) return NOT_FOUND;
  if (error.status === 409) return REVERSAL_CONFLICT;
  return extract('transactionReversal.errors.generic');
}

export function reversalRequiresRefresh(key: string): boolean {
  return [
    STALE_REVERSAL,
    ALREADY_REVERSED,
    CLOSED_SESSION,
    UNSUPPORTED_SOURCE,
    REVERSAL_DUPLICATE
  ].includes(key);
}
