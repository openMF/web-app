/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';

const PREFIX = 'error.msg.treasury.';

/** Refusals that mean the page no longer shows what the backend would sign. */
const OUTDATED = [
  'conflict',
  'configuration.changed',
  'content.changed',
  'authorization.expired',
  'limits.not.evaluated',
  'authorization.not.found'
];
/** Refusals of a decision with a text of their own, `treasury.decision.refused.*`. */
const EXPLAINED = [
  ...OUTDATED,
  'self.approval',
  'limit.exceeded',
  'limit.not.configured'
];

export interface TreasuryNotice {
  key: string;
  params?: Record<string, unknown>;
  /** Explanation sent by the backend, for refusals this app has no text for. */
  detail?: string;
  tone: 'success' | 'info' | 'error';
}

interface ErrorEntry {
  userMessageGlobalisationCode?: string;
  defaultUserMessage?: string;
}

/** The specific code sits in `errors`; the top level only names the kind of failure. */
function entries(error: unknown): ErrorEntry[] {
  const body = error instanceof HttpErrorResponse ? error.error : null;
  return [
    ...(Array.isArray(body?.errors) ? body.errors : []),
    body
  ].filter((entry) => entry && typeof entry === 'object');
}

/** Treasury code of a refusal without its common prefix, such as `self.approval`. */
export function treasuryErrorCode(error: unknown): string | null {
  const code = entries(error).find((entry) => entry.userMessageGlobalisationCode?.startsWith(PREFIX));
  return code?.userMessageGlobalisationCode?.slice(PREFIX.length) ?? null;
}

/** Without a definite answer from the server, a decision may have been recorded. */
export function isOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
}

/** The user has to look at the current request again before signing anything. */
export function needsNewReview(error: unknown): boolean {
  return (
    OUTDATED.includes(treasuryErrorCode(error) ?? '') || (error instanceof HttpErrorResponse && error.status === 409)
  );
}

export function loadFailureKey(error: unknown): string {
  const code = treasuryErrorCode(error);
  if (code === 'head.office.required') {
    return 'treasury.errors.headOffice';
  }
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  switch (status) {
    case 400:
      return 'treasury.errors.filters';
    case 403:
      return 'treasury.errors.forbidden';
    case 404:
      return code ? 'treasury.errors.notFound' : 'treasury.errors.notInstalled';
    default:
      return 'treasury.errors.load';
  }
}

export function decisionRefusal(error: unknown): TreasuryNotice {
  const code = treasuryErrorCode(error) ?? (needsNewReview(error) ? 'conflict' : '');
  if (EXPLAINED.includes(code)) {
    return { key: `treasury.decision.refused.${code.replace(/\./g, '_')}`, tone: 'error' };
  }
  return {
    key: 'treasury.decision.refused.other',
    detail: entries(error).find((entry) => typeof entry.defaultUserMessage === 'string')?.defaultUserMessage,
    tone: 'error'
  };
}
