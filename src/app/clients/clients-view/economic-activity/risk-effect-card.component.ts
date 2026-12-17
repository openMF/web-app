/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { RiskBadgeComponent } from 'app/shared/economic-classification/risk-badge/risk-badge.component';
import { RiskProfile } from './economic-activity.models';

/** Where the shown risk comes from. */
export type RiskSource = 'preview' | 'committed' | 'none';

/**
 * "Effect on the risk profile": the activity, occupation and transactional-profile factors and the
 * client's overall risk, exactly as the backend calculated them. A missing factor is shown as
 * unavailable, never as low, and the page never combines the factors itself.
 */
@Component({
  selector: 'mifosx-risk-effect-card',
  imports: [
    TranslatePipe,
    MatButton,
    RiskBadgeComponent,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="side-card risk-effect" aria-labelledby="risk-effect-title">
      <header>
        <h3 id="risk-effect-title">{{ 'labels.economicActivity.risk.title' | translate }}</h3>
        @switch (source()) {
          @case ('preview') {
            <span class="source-tag preview">{{ 'labels.economicActivity.risk.preview' | translate }}</span>
          }
          @case ('committed') {
            <span class="source-tag">{{ 'labels.economicActivity.risk.saved' | translate }}</span>
          }
        }
      </header>

      <div aria-live="polite" [attr.aria-busy]="loading()">
        @if (loading() && !risk()) {
          <p class="state" role="status">{{ 'labels.economicActivity.risk.calculating' | translate }}</p>
        } @else if (failure(); as key) {
          <div class="state" role="alert">
            <p>{{ key | translate }}</p>
            <button mat-stroked-button type="button" (click)="retry.emit()">
              {{ 'labels.economicActivity.retry' | translate }}
            </button>
          </div>
        } @else if (source() === 'none') {
          <p class="state">{{ 'labels.economicActivity.risk.chooseBoth' | translate }}</p>
        } @else if (!risk()) {
          <p class="state">{{ 'labels.economicActivity.risk.notCalculated' | translate }}</p>
        } @else {
          <dl [class.stale]="loading()">
            <div class="row">
              <dt>{{ 'labels.economicActivity.risk.activity' | translate }}</dt>
              <dd><mifosx-risk-badge [level]="risk()?.activityRisk"></mifosx-risk-badge></dd>
            </div>
            <div class="row">
              <dt>{{ 'labels.economicActivity.risk.occupation' | translate }}</dt>
              <dd><mifosx-risk-badge [level]="risk()?.occupationRisk"></mifosx-risk-badge></dd>
            </div>
            <div class="row">
              <dt>
                {{ 'labels.economicActivity.risk.transactional' | translate }}
                @if (transactionalNote(); as note) {
                  <span class="note">{{ note | translate }}</span>
                }
              </dt>
              <dd><mifosx-risk-badge [level]="risk()?.transactionalRisk"></mifosx-risk-badge></dd>
            </div>
            <div class="row overall">
              <dt>{{ 'labels.economicActivity.risk.overall' | translate }}</dt>
              <dd><mifosx-risk-badge [level]="risk()?.overallRisk"></mifosx-risk-badge></dd>
            </div>
          </dl>
          @if (overallNote(); as note) {
            <p class="footnote">{{ note | translate }}</p>
          }
          @if (source() === 'committed' && risk()?.calculatedOn) {
            <p class="footnote">
              {{ 'labels.economicActivity.risk.calculatedOn' | translate: { date: risk()?.calculatedOn | dateFormat } }}
            </p>
          }
        }
      </div>
    </section>
  `,
  styleUrls: ['./economic-activity-side-card.scss']
})
export class RiskEffectCardComponent {
  readonly risk = input<RiskProfile | null>(null);
  readonly source = input<RiskSource>('none');
  readonly loading = input(false);
  /** Translation key of a failed preview or read. */
  readonly failure = input<string | null>(null);
  readonly retry = output<void>();

  readonly transactionalNote = computed(() => {
    const risk = this.risk();
    if (!risk || risk.transactionalRisk) return null;
    switch (risk.transactionalRiskStatus) {
      case 'SOURCE_UNAVAILABLE':
        return 'labels.economicActivity.risk.transactionalStatus.SOURCE_UNAVAILABLE';
      case 'MISSING':
        return 'labels.economicActivity.risk.transactionalStatus.MISSING';
      case 'UNMAPPED':
        return 'labels.economicActivity.risk.transactionalStatus.UNMAPPED';
      default:
        return 'labels.economicActivity.risk.transactionalStatus.UNKNOWN';
    }
  });

  readonly overallNote = computed(() =>
    this.risk() && !this.risk()?.overallRisk ? 'labels.economicActivity.risk.overallUnavailable' : null
  );
}
