/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Imports */
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { RecurrenceRulePipe } from '../recurrence-rule.pipe';
import { ScheduledReport, recipients, reportParameters, runResultLabel } from '../scheduled-report.model';

/**
 * Shows a report that is sent by email on a schedule.
 */
@Component({
  selector: 'mifosx-view-scheduled-report',
  templateUrl: './view-scheduled-report.component.html',
  styleUrls: ['./view-scheduled-report.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    RecurrenceRulePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewScheduledReportComponent {
  private route = inject(ActivatedRoute);

  readonly report = toSignal(this.route.data.pipe(map((data) => data['scheduledReport'] as ScheduledReport)), {
    requireSync: true
  });
  readonly recipients = computed(() => recipients(this.report()));
  readonly parameters = computed(() => reportParameters(this.report()));
  readonly runResult = computed(() => runResultLabel(this.report()));
}
