/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

/** Custom Imports */
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat } from 'app/shared/list-page/list-page-format';
import { ListBadge, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { OrganizationService } from '../organization.service';
import { RecurrenceRulePipe } from './recurrence-rule.pipe';
import { ScheduledReport, recipients, runResultLabel } from './scheduled-report.model';

const status = (report: ScheduledReport): ListBadge => (report.isActive ? 'active' : 'inactive');

/** Seconds or text, so that the reports sort by time. Reports without the time come first. */
const time = (value: string | number | undefined): number =>
  typeof value === 'number' ? value : value ? new Date(value).getTime() / 1000 : 0;

/**
 * Lists the reports that are sent by email on a schedule.
 */
@Component({
  selector: 'mifosx-scheduled-reports',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: [
    ...LIST_PAGE_FORMAT_PROVIDERS,
    DatetimeFormatPipe,
    RecurrenceRulePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ScheduledReportsComponent {
  private organizationService = inject(OrganizationService);
  private format = inject(ListPageFormat);
  private datetimeFormat = inject(DatetimeFormatPipe);
  private recurrenceRule = inject(RecurrenceRulePipe);

  readonly config: ListPageConfig<ScheduledReport> = {
    title: 'labels.heading.Scheduled Reports',
    description: 'labels.text.Reports that are sent by email on a schedule',
    icon: 'clock',
    load: () => this.organizationService.getScheduledReports(),
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (report) => report.name },
      {
        id: 'reportName',
        label: 'labels.inputs.Report Name',
        value: (report) => report.stretchyReport?.reportName ?? ''
      },
      {
        id: 'recurrence',
        label: 'labels.inputs.Repeats',
        value: (report) => this.recurrenceRule.transform(report.recurrence),
        hideWithDetails: true
      },
      {
        id: 'nextRun',
        label: 'labels.inputs.Next Run',
        value: (report) => this.datetimeFormat.transform(report.nextRunDateTime),
        sortBy: (report) => time(report.nextRunDateTime),
        hideWithDetails: true
      },
      {
        id: 'previousRunStatus',
        label: 'labels.inputs.Previous Run Status',
        value: (report) => this.runResult(report),
        hideWithDetails: true
      },
      this.format.statusColumn(status)
    ],
    filters: [this.format.statusFilter(status)],
    details: (report) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Report Name', value: report.stretchyReport?.reportName },
          { label: 'labels.inputs.Repeats', value: this.recurrenceRule.transform(report.recurrence) },
          { label: 'labels.inputs.Next Run', value: this.datetimeFormat.transform(report.nextRunDateTime) },
          { label: 'labels.inputs.Previous Run', value: this.datetimeFormat.transform(report.previousRunDateTime) },
          { label: 'labels.inputs.Previous Run Status', value: this.runResult(report) }
        ]
      },
      {
        title: 'labels.heading.Email',
        items: [
          { label: 'labels.inputs.Email Recipients', value: recipients(report) },
          { label: 'labels.inputs.Email Subject', value: report.emailSubject }
        ]
      }
    ]
  };

  private runResult(report: ScheduledReport): string {
    const label = runResultLabel(report);
    return label && this.format.translate(label);
  }
}
