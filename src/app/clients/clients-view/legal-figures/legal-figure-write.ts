/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { CommandProcessingResult, CapitalWrite } from './legal-figures.models';
import { figureErrorCodes } from './legal-figure-labels';

export const errorPrefix = 'error.msg.legal.figure.';

// Client-side deadline for a write; past it the request is abandoned and its outcome is unknown.
export const writeDeadline = 30_000;

export function idempotencyKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const messages: Record<string, string> = {
  'section.not.allowed.for.roles': 'inapplicable',
  'duplicate.rfc': 'duplicateRfc',
  'shares.exceed.capital': 'overAllocation',
  'shares.capital.unavailable': 'capitalMissing',
  'shareholding.catalog.unavailable': 'economicUnavailable',
  'board.president.exists': 'presidentExists',
  'version.stale': 'staleFigure',
  'capital.stale': 'staleCapital',
  'capital.below.assigned': 'belowAssigned',
  'capital.invalidates.beneficial.owner': 'invalidatesOwner',
  'rfc.invalid': 'rfc',
  'curp.invalid': 'curp',
  'curp.required.for.nationality': 'requiredField',
  'catalog.invalid': 'invalidOption',
  'identification.expired': 'expiredId',
  'identification.folio.invalid': 'invalidFormat',
  'linked.client.identity.mismatch': 'linkInvalid',
  'linked.client.self': 'linkInvalid',
  'linked.client.person.type': 'linkInvalid',
  'control.criteria.required': 'criterionRequired',
  'invalid.integer': 'integer',
  'invalid.format': 'invalidFormat',
  'invalid.text': 'invalidFormat',
  'invalid.date': 'invalidFormat',
  'invalid.option': 'invalidOption',
  required: 'requiredField',
  'roles.required': 'requiredField',
  'roles.invalid.for.person.type': 'inapplicable',
  'email.invalid': 'invalidFormat',
  'date.in.future': 'futureDate',
  'position.other.required': 'requiredField',
  'identification.expiry.required': 'requiredField'
};

export function writeErrorKey(code: string | undefined, fallback = 'writeFailed') {
  return (
    'errors.legalFigures.' + (messages[code?.startsWith(errorPrefix) ? code.slice(errorPrefix.length) : ''] ?? fallback)
  );
}

export function uncertainWrite(error: HttpErrorResponse | TimeoutError, reconciling: boolean) {
  if (error instanceof TimeoutError) return true;
  return (
    error.status === 0 ||
    error.status === 200 ||
    error.status >= 500 ||
    error.status === 408 ||
    error.status === 425 ||
    error.status === 429 ||
    (error.status === 409 && !figureErrorCodes(error).some((code) => code.startsWith(errorPrefix))) ||
    (reconciling && (error.status === 401 || error.status === 403 || error.status === 404))
  );
}

export function writeOutcome(result: CommandProcessingResult | null, target?: number, capital?: CapitalWrite) {
  const resource = result?.resourceId;
  const matches = target === undefined || resource === target;
  if (
    result &&
    resource &&
    matches &&
    result.rollbackTransaction !== true &&
    (capital ? result.changes?.totalShares === capital.totalShares : Number.isInteger(result.changes?.version))
  ) {
    return 'committed';
  }
  if (result?.commandId && (resource == null || matches) && (result.rollbackTransaction === true || !result.changes)) {
    return 'pending';
  }
  return 'uncertain';
}
