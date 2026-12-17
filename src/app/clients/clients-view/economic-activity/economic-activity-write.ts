/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import { CommandResult } from './economic-activity.models';

export const ERROR_PREFIX = 'error.msg.economic.activity.';

/** Client-side deadline for a write; past it the request is abandoned and its outcome is unknown. */
export const WRITE_DEADLINE_MS = 30_000;

/** A new key per distinct request; the backend accepts 1–100 of [A-Za-z0-9._:-]. */
export function newIdempotencyKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export type WriteOutcome = 'committed' | 'pending' | 'uncertain';

/**
 * Reads a native command response. A committed write carries the client id and the new version in
 * `changes`, and may also carry a command id, so a command id alone does not mean "pending". A write
 * queued for a checker is rolled back and answered with the command id and no changes.
 */
export function writeOutcome(result: CommandResult | null | undefined, clientId: number): WriteOutcome {
  if (
    result &&
    result.rollbackTransaction !== true &&
    result.resourceId === clientId &&
    Number.isInteger(result.changes?.version)
  ) {
    return 'committed';
  }
  if (result && isPendingApproval(result) && !result.changes) return 'pending';
  return 'uncertain';
}

/** All globalisation codes of a Fineract error body, top-level first. */
export function errorCodes(error: unknown): string[] {
  const body = (error as HttpErrorResponse)?.error;
  if (!body || typeof body !== 'object') return [];
  return [
    body.userMessageGlobalisationCode,
    ...(Array.isArray(body.errors)
      ? body.errors.map((entry: { userMessageGlobalisationCode?: unknown }) => entry?.userMessageGlobalisationCode)
      : [])
  ].filter((code): code is string => typeof code === 'string');
}

/** The plugin's own code (without its prefix) for the error, if any. */
export function economicActivityCode(error: unknown): string | null {
  const code = errorCodes(error).find((value) => value.startsWith(ERROR_PREFIX));
  return code ? code.slice(ERROR_PREFIX.length) : null;
}

/** Form field each validation code belongs to. */
export const FIELD_OF_CODE: Record<string, string> = {
  'occupation.invalid': 'occupationId',
  'class.invalid': 'industryClassCode',
  'employer.name.invalid': 'employerName',
  'seniority.invalid': 'seniorityId',
  'work.phone.invalid': 'workPhone',
  'dependents.invalid': 'economicDependents'
};

export type WriteFailure =
  | 'stale'
  | 'blocked'
  | 'forbidden'
  | 'invalid'
  | 'ineligible'
  | 'notFound'
  | 'policyUnavailable'
  | 'uncertain'
  | 'failed';

/**
 * What a failed write means for the user. A response that may have been lost after the server
 * committed, such as a timeout, a network error or a gateway error, is "uncertain": the same request
 * may be retried with the same Idempotency-Key, which replays the stored outcome.
 */
export function writeFailure(error: unknown): WriteFailure {
  if (error instanceof TimeoutError) return 'uncertain';
  const status = (error as HttpErrorResponse)?.status ?? 0;
  const code = economicActivityCode(error);
  if (code === 'version.stale') return 'stale';
  if (code === 'congruence.not.acknowledged') return 'blocked';
  if (code === 'client.ineligible') return 'ineligible';
  if (code === 'risk.policy.unavailable') return 'policyUnavailable';
  if (status === 400) return 'invalid';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 0 || status === 408 || status === 425 || status === 429 || status >= 500) return 'uncertain';
  return 'failed';
}

/** Field errors of a 400 answer, as control name → translation key. */
export function fieldErrors(error: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  for (const code of errorCodes(error)) {
    const short = code.startsWith(ERROR_PREFIX) ? code.slice(ERROR_PREFIX.length) : '';
    const field = FIELD_OF_CODE[short];
    if (field && !result[field]) result[field] = 'errors.economicActivity.save.fields.' + field;
  }
  return result;
}

/** Number of Unicode code points, which is how the backend counts the employer name. */
export function codePointLength(value: string): number {
  return Array.from(value).length;
}
