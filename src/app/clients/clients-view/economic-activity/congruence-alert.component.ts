/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faCircleCheck, faCircleInfo, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { TranslatePipe } from '@ngx-translate/core';
import { Congruence } from './economic-activity.models';

/** What the card shows for the pair on screen. */
export type CongruenceView = 'review' | 'acknowledged' | 'pending' | 'noRule' | null;

/**
 * "Review the congruence": shown when the backend rates the occupation and activity on screen as
 * incompatible and nobody has confirmed the pair yet. A pair without a rule is never presented as
 * compatible, and an acknowledgement waiting for a checker is not presented as done.
 */
@Component({
  selector: 'mifosx-congruence-alert',
  imports: [
    TranslatePipe,
    MatButton,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (view()) {
      @case ('review') {
        <section class="side-card congruence review" role="alert" aria-labelledby="congruence-title">
          <header>
            <h3 id="congruence-title">
              <fa-icon [icon]="warnIcon" aria-hidden="true"></fa-icon>
              {{ 'labels.economicActivity.congruence.title' | translate }}
            </h3>
          </header>
          <p>
            {{
              'labels.economicActivity.congruence.incompatible'
                | translate: { occupation: occupationName() || '—', activity: activityName() || '—' }
            }}
          </p>
          @if (blocking()) {
            <p class="footnote">{{ 'labels.economicActivity.congruence.blocking' | translate }}</p>
          }
          @if (requiresApproval() && canAcknowledge()) {
            <p class="footnote">{{ 'labels.economicActivity.congruence.requiresApproval' | translate }}</p>
          }
          @if (!canAcknowledge()) {
            <p class="footnote">{{ 'labels.economicActivity.congruence.noPermission' | translate }}</p>
          }
          <div class="actions">
            @if (canAcknowledge()) {
              <button
                mat-flat-button
                color="primary"
                type="button"
                data-testid="congruence-confirm"
                [disabled]="busy()"
                (click)="confirm.emit()"
              >
                {{ 'labels.economicActivity.congruence.confirm' | translate }}
              </button>
            }
            <button
              mat-stroked-button
              type="button"
              data-testid="congruence-change"
              [disabled]="busy() || !canChange()"
              (click)="changeActivity.emit()"
            >
              {{ 'labels.economicActivity.congruence.change' | translate }}
            </button>
          </div>
        </section>
      }
      @case ('pending') {
        <section class="side-card congruence review" role="status">
          <h3>
            <fa-icon [icon]="infoIcon" aria-hidden="true"></fa-icon>
            {{ 'labels.economicActivity.congruence.title' | translate }}
          </h3>
          <p>{{ 'labels.economicActivity.congruence.pending' | translate }}</p>
        </section>
      }
      @case ('acknowledged') {
        <p class="congruence-note" role="status">
          <fa-icon [icon]="checkIcon" aria-hidden="true"></fa-icon>
          {{ 'labels.economicActivity.congruence.acknowledged' | translate }}
        </p>
      }
      @case ('noRule') {
        <p class="congruence-note" role="status">
          <fa-icon [icon]="infoIcon" aria-hidden="true"></fa-icon>
          {{ 'labels.economicActivity.congruence.noRule' | translate }}
        </p>
      }
    }
  `,
  styleUrls: ['./economic-activity-side-card.scss'],
  styles: `
    .congruence.review {
      border-color: var(--ds-partial);
      background: var(--ds-partial-bg);

      h3 {
        margin-block-end: 8px;
        color: var(--ds-text-1);
      }

      h3 fa-icon {
        color: var(--ds-partial);
      }
    }

    .congruence.review > header {
      margin-block-end: 8px;
    }

    .congruence-note {
      display: flex;
      gap: 8px;
      align-items: center;
      margin: 0;
      color: var(--mat-sys-on-surface-variant, var(--ds-text-2));
      font-size: 0.875rem;
    }
  `
})
export class CongruenceAlertComponent {
  readonly congruence = input<Congruence | null>(null);
  readonly occupationName = input<string | null>(null);
  readonly activityName = input<string | null>(null);
  readonly canAcknowledge = input(false);
  readonly canChange = input(true);
  readonly requiresApproval = input(false);
  readonly blocking = input(false);
  /** An acknowledgement of this pair is waiting for a checker. */
  readonly pending = input(false);
  readonly busy = input(false);
  readonly confirm = output<void>();
  readonly changeActivity = output<void>();

  readonly warnIcon = faTriangleExclamation;
  readonly infoIcon = faCircleInfo;
  readonly checkIcon = faCircleCheck;

  readonly view = computed<CongruenceView>(() => {
    const congruence = this.congruence();
    if (!congruence) return null;
    if (congruence.status === 'INCOMPATIBLE') {
      if (congruence.acknowledged) return 'acknowledged';
      return this.pending() ? 'pending' : 'review';
    }
    return congruence.status === 'NO_RULE' ? 'noRule' : null;
  });
}
