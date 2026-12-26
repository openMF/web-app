/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  Pipe,
  PipeTransform,
  computed,
  inject,
  input,
  output
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import { SimulationMoneyPipe } from '../investment-simulator/investment-simulation-result.component';

export type ServicingTone = 'complete' | 'partial' | 'blocked' | 'neutral';

const tones: Record<string, ServicingTone> = {
  ACTIVE: 'complete',
  MATURED: 'complete',
  EFFECTIVE: 'complete',
  NOT_DUE: 'complete',
  PRINCIPAL_ONLY: 'complete',
  PRINCIPAL_AND_INTEREST: 'complete',
  SETTLE_TO_MAIN_ACCOUNT: 'partial',
  RENEW: 'partial',
  DRAFT: 'partial',
  NOT_STARTED: 'partial',
  PENDING_AUTHORIZATION: 'partial',
  FUNDED: 'complete',
  SUBMITTED_AND_PENDING_APPROVAL: 'partial',
  APPROVED: 'partial',
  DUE: 'partial',
  PROJECTED: 'partial',
  NOT_LINKED: 'partial',
  REVIEW_REQUIRED: 'blocked',
  BLOCKED: 'blocked',
  UNVERIFIED: 'blocked',
  REVERSED: 'blocked',
  REVERSAL: 'blocked',
  CLOSED: 'neutral',
  PRE_MATURE_CLOSURE: 'blocked',
  REJECTED: 'blocked',
  WITHDRAWN_BY_APPLICANT: 'blocked',
  REQUEST_ELIGIBLE: 'complete',
  REQUEST_INELIGIBLE: 'blocked',
  REQUEST_PENDING: 'partial',
  REQUEST_APPROVED: 'complete',
  REQUEST_REJECTED: 'blocked',
  MAPPINGS_VERIFIED: 'complete',
  MAPPING_DISABLED: 'blocked',
  OPEN: 'partial'
};

export function servicingTone(code: string | null | undefined): ServicingTone {
  return (code && tones[code]) || 'neutral';
}

/**
 * Native account status for display. NOT_LINKED is reserved for applications without a linked account ID; a linked
 * account whose status was not reported reads UNVERIFIED rather than a guessed state.
 */
export function nativeStatusCode(status: string | null | undefined, ...linkedIds: unknown[]): string {
  if (status) return status;
  return linkedIds.some((id) => positiveId(id)) ? 'UNVERIFIED' : 'NOT_LINKED';
}

/**
 * Translates backend servicing codes. Unknown codes are never hidden: they render as a generic message that
 * still names the code, so new backend blockers stay visible until translated.
 */
@Pipe({ name: 'servicingCode', standalone: true, pure: false })
export class ServicingCodePipe implements PipeTransform {
  private readonly translate = inject(TranslateService);
  transform(code: string | null | undefined, group: 'blockers' | 'status' | 'events' | 'codes' = 'status'): string {
    if (!code) return this.translate.instant('Investment.management.notAvailable');
    const keyCode = group === 'blockers' ? code.split(':', 1)[0] : code;
    const candidates = [
      `Investment.management.${group}.${keyCode}`,
      ...(group === 'blockers' || group === 'codes' ? [
            `Investment.codes.${code}`,
            `Investment.contracting.blockers.${code}`
          ] : []),
      ...(group === 'events' ? [`Investment.contracting.events.${code}`] : [])
    ];
    for (const key of candidates) {
      const text = this.translate.instant(key);
      if (text !== key) return text;
    }
    return this.translate.instant('Investment.management.unknownCode', { code });
  }
}

/**
 * Exact backend decimals, never rounded: trailing zeros are trimmed to the currency digits (or two places
 * when unknown) and significant digits are always kept, so "125.000000" shows as 125.00 while "125.123456"
 * keeps every digit. A missing value reads "Unavailable".
 */
@Pipe({ name: 'servicingMoney', standalone: true, pure: false })
export class ServicingMoneyPipe extends SimulationMoneyPipe implements PipeTransform {
  override transform(value: string | null | undefined, currency?: string, digits?: number | null): string {
    return super.transform(value, currency, exactScale(value, digits));
  }
}

export function exactScale(value: string | null | undefined, digits?: number | null): number | null {
  if (typeof value !== 'string') return null;
  const fraction = /^-?\d+(?:\.(\d+))?$/.exec(value)?.[1] ?? '';
  const significant = fraction.replace(/0+$/, '').length;
  const minimum = Number.isInteger(digits) && digits! >= 0 ? digits! : Math.min(2, fraction.length);
  return Math.max(significant, minimum);
}

/** True when the ISO date is on or after the reference date (lexical comparison of yyyy-MM-dd). */
export function onOrAfter(date: string | null | undefined, reference: string | null | undefined): boolean {
  return !!date && !!reference && /^\d{4}-\d{2}-\d{2}/.test(date) && date.slice(0, 10) >= reference.slice(0, 10);
}

@Component({
  selector: 'mifosx-servicing-status',
  standalone: true,
  imports: [ServicingCodePipe],
  template: `<span class="status-pill" [attr.data-tone]="resolvedTone()">{{ code() | servicingCode: group() }}</span>`,
  styleUrl: './investment-management.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServicingStatusComponent {
  readonly code = input<string | null | undefined>(null);
  readonly group = input<'status' | 'events'>('status');
  /** Overrides the tone derived from the code. */
  readonly tone = input<ServicingTone | null>(null);
  readonly resolvedTone = computed(() => this.tone() ?? servicingTone(this.code()));
}

/** Loading, permission and failure states of one independently authorized evidence source. */
@Component({
  selector: 'mifosx-servicing-evidence-state',
  standalone: true,
  imports: [
    TranslateModule,
    MatButtonModule,
    MatProgressSpinnerModule
  ],
  template: `
    @if (denied()) {
      <p class="servicing-notice" data-tone="partial" role="note">
        {{ 'Investment.management.permissionRequired' | translate: { permission: permission() } }}
      </p>
    } @else if (loading()) {
      <div class="investment-loading" role="status">
        <mat-spinner diameter="24" />{{ 'Investment.loading' | translate }}
      </div>
    } @else if (error()) {
      <div class="servicing-notice" data-tone="partial" role="alert">
        {{ error() | translate }}
        @if (retryable()) {
          <button mat-button type="button" (click)="retry.emit()">{{ 'labels.buttons.Retry' | translate }}</button>
        }
      </div>
    }
  `,
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServicingEvidenceStateComponent {
  readonly loading = input(false);
  readonly error = input('');
  readonly denied = input(false);
  readonly permission = input('');
  readonly retryable = input(true);
  readonly retry = output<void>();
}

let nextBlockerList = 0;
/** Actual backend blockers, translated, with the code kept for support and reconciliation. */
@Component({
  selector: 'mifosx-servicing-blockers',
  standalone: true,
  imports: [
    TranslateModule,
    ServicingCodePipe
  ],
  template: `
    @if (blockers().length) {
      <section class="servicing-blockers" [attr.aria-labelledby]="headingId">
        <h3 [id]="headingId">{{ heading() | translate }}</h3>
        <ul>
          @for (blocker of blockers(); track blocker) {
            <li>
              {{ blocker | servicingCode: 'blockers' }}
              <code class="servicing-code">{{ blocker }}</code>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './investment-management.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServicingBlockersComponent {
  readonly blockers = input<string[]>([]);
  readonly heading = input('Investment.management.blockersHeading');
  readonly headingId = 'servicing-blockers-' + nextBlockerList++;
}
