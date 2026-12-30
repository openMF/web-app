/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { TreasuryCodeGroup, TreasuryLabelPipe } from './treasury-label.pipe';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const TONES: Record<string, Tone> = {
  // Authorization
  PENDING_CHECKER: 'info',
  PENDING_EXCEPTION: 'warning',
  AUTHORIZED: 'success',
  REJECTED: 'error',
  // Versions of the configuration
  PENDING_APPROVAL: 'warning',
  APPROVED: 'success',
  // Processing. An authorized or a transmitted batch is not a paid one, so only the last two are green.
  READY_FOR_TRANSMISSION: 'info',
  TRANSMITTING: 'info',
  TRANSMITTED: 'info',
  ACKNOWLEDGED: 'info',
  UNCERTAIN: 'warning',
  ACCEPTED: 'success',
  SETTLED: 'success',
  FAILED: 'error',
  // Risk and limits
  GREEN: 'success',
  AMBER: 'warning',
  RED: 'error',
  WITHIN: 'success',
  WARNING: 'warning',
  EXCEEDED: 'error',
  PROHIBITED: 'error',
  NOT_CONFIGURED: 'warning',
  // Integrations. Being configured is no proof that a bank answered, so none of them is green.
  TEST: 'info',
  PRODUCTION: 'info',
  UNAVAILABLE: 'warning',
  STOPPED: 'warning',
  NOT_RUN: 'warning',
  // Executions and business dates
  RUNNING: 'info',
  COMPLETED: 'success',
  SUCCEEDED: 'success',
  COMPLETED_WITH_EXCEPTIONS: 'warning',
  INTERRUPTED: 'error',
  FAILED_PROCESSING: 'error',
  PENDING_AUTHORIZATION: 'warning',
  PENDING_BANK_RESPONSE: 'warning',
  RECONCILIATION_REQUIRED: 'warning',
  OPEN: 'warning',
  WAITING: 'info',
  RETRY_SCHEDULED: 'info',
  REVIEW_REQUIRED: 'warning',
  MATCHED: 'info',
  SUGGESTED: 'warning',
  UNMATCHED: 'warning',
  DISCREPANCY: 'error',
  RECONCILED: 'success',
  OPERATIONAL: 'success'
};
const ICONS: Record<Tone, string> = {
  neutral: 'radio_button_unchecked',
  info: 'schedule',
  success: 'check_circle',
  warning: 'warning',
  error: 'error'
};

/** Status of the backend as text and icon, so that it never depends on its colour alone. */
@Component({
  selector: 'mifosx-treasury-status',
  imports: [
    MatIcon,
    TreasuryLabelPipe
  ],
  template: `<mat-icon aria-hidden="true">{{ icon() }}</mat-icon
    >{{ code() | treasuryLabel: group() }}`,
  styleUrls: ['./treasury-status.component.scss'],
  host: { '[class]': 'tone()' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryStatusComponent {
  readonly group = input.required<TreasuryCodeGroup>();
  readonly code = input.required<string>();
  readonly tone = computed<Tone>(() => TONES[this.code()] ?? 'neutral');
  readonly icon = computed(() => ICONS[this.tone()]);
}
