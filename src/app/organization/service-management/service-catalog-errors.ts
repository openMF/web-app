/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';

export const CODE_DUPLICATE = 'error.msg.service.catalog.code.duplicate';
export const CODE_IMMUTABLE = 'error.msg.service.catalog.code.immutable';
export const REQUIREMENT_NOT_FOUND = 'error.msg.service.catalog.requirement.not.found';
export const SERVICE_IN_USE = 'error.msg.service.catalog.in.use';

export interface CatalogNotice {
  key: string;
  params?: Record<string, unknown>;
  /** Explanation sent by the backend, shown after the notice. */
  detail?: string;
  tone: 'success' | 'error';
}

function errorEntries(error: unknown): { userMessageGlobalisationCode?: string; defaultUserMessage?: string }[] {
  const body = error instanceof HttpErrorResponse ? error.error : null;
  return [
    ...(Array.isArray(body?.errors) ? body.errors : []),
    body
  ].filter((entry) => entry && typeof entry === 'object');
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return errorEntries(error).some((entry) => entry.userMessageGlobalisationCode === code);
}

export function backendMessage(error: unknown): string | undefined {
  return errorEntries(error).find((entry) => typeof entry.defaultUserMessage === 'string')?.defaultUserMessage;
}

/** Without a definite answer from the server, the change may have been saved. */
export function isOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
}
