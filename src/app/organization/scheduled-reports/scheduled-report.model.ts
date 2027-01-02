/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ListBadge } from 'app/shared/list-page/list-page.model';

/** A report that Fineract runs on a schedule and sends by email. */
export interface ScheduledReport {
  id: number;
  name: string;
  description?: string;
  startDateTime?: string | number;
  /** How often it runs, such as `FREQ=WEEKLY;INTERVAL=1;BYDAY=MO`. Empty when it runs once. */
  recurrence?: string;
  timeline?: { createdOnDate?: string | number[]; createdByUsername?: string };
  /** Email addresses, separated by commas. */
  emailRecipients?: string;
  emailSubject?: string;
  emailMessage?: string;
  emailAttachmentFileFormat?: { id: number; value: string };
  stretchyReport?: { id: number; reportName?: string };
  /** The values the report runs with, as JSON. */
  stretchyReportParamMap?: string;
  previousRunDateTime?: string | number;
  nextRunDateTime?: string | number;
  previousRunStatus?: string;
  previousRunErrorMessage?: string;
  numberOfRuns?: number;
  isActive?: boolean;
}

/** Results of a run, with their translation key and colour. */
export const RUN_RESULTS: Record<string, { label: string; badge: ListBadge }> = {
  success: { label: 'labels.catalogs.Success', badge: 'active' },
  error: { label: 'labels.catalogs.Failed', badge: 'inactive' }
};

/** Translation key of the result of the previous run, or an empty text when it did not run yet. */
export function runResultLabel(report: ScheduledReport): string {
  return RUN_RESULTS[report.previousRunStatus?.toLowerCase() ?? '']?.label ?? '';
}

/** The email addresses with a space after each comma, so that a long list can wrap. */
export function recipients(report: ScheduledReport): string {
  return (report.emailRecipients ?? '')
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)
    .join(', ');
}

/** The names and values the report runs with. Empty when there are none or the text is not valid JSON. */
export function reportParameters(report: ScheduledReport): { name: string; value: string }[] {
  try {
    const parameters: unknown = JSON.parse(report.stretchyReportParamMap || '{}');
    if (!parameters || typeof parameters !== 'object') {
      return [];
    }
    return Object.entries(parameters).map(
      ([
        name,
        value
      ]) => ({ name, value: String(value) })
    );
  } catch {
    return [];
  }
}
