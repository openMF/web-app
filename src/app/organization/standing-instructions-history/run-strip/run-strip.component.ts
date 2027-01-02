/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** Custom Services */
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { BarOutcome, DayWindow, Run, RunBar, dateOfDay, toBars } from '../run-history';

export const OUTCOME_LABELS: Record<BarOutcome, string> = {
  NONE: 'standingInstructionRuns.outcome.NONE',
  SUCCEEDED: 'standingInstructionRuns.outcome.SUCCEEDED',
  PARTIAL: 'labels.catalogs.Partial',
  FAILED: 'standingInstructionRuns.outcome.FAILED',
  MIXED: 'standingInstructionRuns.outcome.MIXED'
};

/**
 * Strip with one bar for each day of the period: tall for a failed run, medium for a partial one,
 * short for a successful one.
 *
 * It is hidden from screen readers. The text beside it says the same.
 */
@Component({
  selector: 'mifosx-run-strip',
  templateUrl: './run-strip.component.html',
  styleUrl: './run-strip.component.scss',
  providers: [DateFormatPipe],
  host: { 'aria-hidden': 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RunStripComponent {
  private translateService = inject(TranslateService);
  private dateFormat = inject(DateFormatPipe);

  readonly runs = input.required<Run[]>();
  readonly window = input.required<DayWindow>();

  readonly bars = computed(() => toBars(this.runs(), this.window()));

  /** Text shown when the pointer is on a bar, such as `30 December 2026: Failed`. */
  describe(bar: RunBar): string {
    const from = this.dateFormat.transform(dateOfDay(bar.fromDay));
    const to = this.dateFormat.transform(dateOfDay(bar.toDay));
    const label = (outcome: BarOutcome) => this.translateService.instant(OUTCOME_LABELS[outcome]);
    const outcome =
      bar.succeeded + bar.partial + bar.failed > 1
        ? [
            bar.failed ? `${label('FAILED')} ${bar.failed}` : '',
            bar.partial ? `${label('PARTIAL')} ${bar.partial}` : '',
            bar.succeeded ? `${label('SUCCEEDED')} ${bar.succeeded}` : ''
          ]
            .filter(Boolean)
            .join(', ')
        : label(bar.outcome);
    return `${bar.fromDay === bar.toDay ? from : `${from} – ${to}`}: ${outcome}`;
  }
}
