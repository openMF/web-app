/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** Groups of codes under `treasury.codes` in the translations. */
export type TreasuryCodeGroup =
  | 'authorization'
  | 'processing'
  | 'risk'
  | 'requirement'
  | 'reason'
  | 'problem'
  | 'problemDetail'
  | 'integrationProblem'
  | 'limit'
  | 'outcome'
  | 'classification'
  | 'channel'
  | 'transactionType'
  | 'action'
  | 'event'
  | 'integration'
  | 'job'
  | 'run'
  | 'day'
  | 'environment'
  | 'file'
  | 'issue'
  | 'stage'
  | 'result'
  | 'decision'
  | 'configuration'
  | 'section'
  | 'limitExceeded'
  | 'connection'
  | 'issueKind'
  | 'issueResolution'
  | 'statement'
  | 'source'
  | 'direction'
  | 'method'
  | 'finding'
  | 'blocker'
  | 'reconciliation'
  | 'evidence'
  | 'eventSource'
  | 'dimension'
  | 'resource'
  | 'accessory'
  | 'stpEvent'
  | 'report'
  | 'metric'
  | 'unavailable';

/** Which texts name the statuses of an event, by what the event changed. */
export function dimensionStatusGroup(dimension: string | null): TreasuryCodeGroup {
  switch (dimension) {
    case 'CLASSIFICATION':
      return 'transactionType';
    case 'AUTHORIZATION':
      return 'authorization';
    case 'RECONCILIATION':
      return 'reconciliation';
    default:
      return 'processing';
  }
}

/** Text of a backend code. A code this app does not know yet is shown as it came, never hidden. */
@Pipe({ name: 'treasuryLabel', pure: false })
export class TreasuryLabelPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(code: string | null | undefined, group: TreasuryCodeGroup): string {
    if (!code) {
      return '—';
    }
    const key = `treasury.codes.${group}.${code}`;
    const text = this.translate.instant(key);
    return typeof text === 'string' && text !== key ? text : code;
  }
}
