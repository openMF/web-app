/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface SchedulerJob {
  jobId: number;
  displayName: string;
  shortName?: string;
  /** Absent for a job that is not scheduled, such as an inactive one. */
  nextRunTime?: Date | string;
  cronExpression: string;
  active: boolean;
  currentlyRunning: boolean;
  /** Absent for a job that has never run. */
  lastRunHistory?: LastRunHistory;
}

export interface LastRunHistory {
  version: number;
  jobRunStartTime: Date | string;
  jobRunEndTime: Date | string;
  status: string;
  jobRunErrorMessage: string;
  triggerType: string;
  jobRunErrorLog: string;
}
