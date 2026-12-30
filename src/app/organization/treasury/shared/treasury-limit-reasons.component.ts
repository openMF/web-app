/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { TreasuryLabelPipe } from './treasury-label.pipe';

const OUTCOMES: Record<string, string> = {
  _WARNING_REACHED: 'WARNING',
  _LIMIT_EXCEEDED: 'EXCEEDED',
  _CEILING_EXCEEDED: 'PROHIBITED',
  _LIMIT_NOT_CONFIGURED: 'NOT_CONFIGURED'
};

/** Splits a reason such as `DAILY_LIMIT_EXCEEDED` into the limit and what happened to it. */
export function limitReason(code: string): { limit: string; outcome: string } | null {
  if (code === 'WARNING_AMOUNT_REACHED') {
    return { limit: 'BATCH', outcome: 'WARNING' };
  }
  const suffix = Object.keys(OUTCOMES).find((ending) => code.endsWith(ending));
  return suffix ? { limit: code.slice(0, -suffix.length), outcome: OUTCOMES[suffix] } : null;
}

/** Why the backend asks for more than the standard signatures, or refuses a batch. */
@Component({
  selector: 'mifosx-treasury-limit-reasons',
  imports: [TreasuryLabelPipe],
  template: `<ul>
    @for (reason of texts(); track reason.code) {
      <li>
        @if (reason.parts; as parts) {
          {{ parts.limit | treasuryLabel: 'limit' }}: {{ parts.outcome | treasuryLabel: 'outcome' }}
        } @else {
          {{ reason.code | treasuryLabel: 'reason' }}
        }
      </li>
    }
  </ul>`,
  styles: `
    ul {
      margin: 0;
      padding-inline-start: 16px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryLimitReasonsComponent {
  readonly reasons = input.required<string[]>();
  readonly texts = computed(() => this.reasons().map((code) => ({ code, parts: limitReason(code) })));
}
