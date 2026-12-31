/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';

import { TreasuryNotice, treasuryErrorCode } from '../treasury-errors';
import { TreasuryConfiguration } from './treasury-policy.models';

/** A value the server refused, as far as this app knows where it belongs. */
export interface RefusedValue {
  /** Name of the limit or rule; null when the server names something this screen does not show. */
  field: string | null;
  serviceCode: string | null;
  dailyLimit: number | null;
  /** What the server says about it, with the server's name for the value where `field` is null. */
  detail: string;
}

interface ValidationEntry {
  parameterName?: string;
  defaultUserMessage?: string;
}

/** Text for a proposal or decision that the server refused. Nothing was changed by it. */
export function configurationRefusal(error: unknown): TreasuryNotice {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  switch (treasuryErrorCode(error)) {
    case 'configuration.pending':
      return refused('pending');
    case 'self.approval':
      return refused('selfApproval');
    case 'configuration.version.not.found':
      return refused('notFound');
  }
  switch (status) {
    case 400:
      return refused('invalid');
    case 401:
    case 403:
      return refused('forbidden');
    case 409:
      return refused('outdated');
    default:
      return refused('other');
  }
}

function refused(reason: string): TreasuryNotice {
  return { key: `treasury.configuration.refused.${reason}`, tone: 'error' };
}

/** Another proposal or decision came first, so what is on the screen is no longer the starting point. */
export function isOutdated(error: unknown): boolean {
  return (
    treasuryErrorCode(error) === 'configuration.pending' || (error instanceof HttpErrorResponse && error.status === 409)
  );
}

/** Values named by a validation error, such as `services[0].limits.maximumBatchAmount`. */
export function refusedValues(error: unknown, configuration: TreasuryConfiguration): RefusedValue[] {
  const entries: ValidationEntry[] =
    error instanceof HttpErrorResponse && error.status === 400 && Array.isArray(error.error?.errors)
      ? error.error.errors
      : [];
  return entries.map(({ parameterName = '', defaultUserMessage = '' }) => {
    const limit = /^services\[(\d+)\]\.limits\.(\w+)$/.exec(parameterName);
    const daily = /^dailyLimits\[(\d+)\]\.(\w+)$/.exec(parameterName);
    const rule = /^authorization\.(\w+)$/.exec(parameterName);
    const field = limit?.[2] ?? daily?.[2] ?? rule?.[1] ?? null;
    return {
      field,
      serviceCode: limit ? (configuration.services[Number(limit[1])]?.code ?? null) : null,
      dailyLimit: daily ? Number(daily[1]) + 1 : null,
      detail: [
        field ? '' : parameterName,
        defaultUserMessage
      ]
        .filter(Boolean)
        .join(': ')
    };
  });
}
