/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { SchedulerJob } from './models/scheduler-job.model';

/** Outcome of a job's most recent run, or `never` when Fineract has no run recorded for it. */
export type JobRunState = 'success' | 'failed' | 'never';

/** The quick filters above the jobs table. */
export type JobStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE' | 'FAILED' | 'NEVER_RUN' | 'RUNNING';

export const JOB_STATUS_FILTERS: readonly JobStatusFilter[] = [
  'ALL',
  'ACTIVE',
  'INACTIVE',
  'FAILED',
  'NEVER_RUN',
  'RUNNING'
];

export const JOB_STATUS_FILTER_LABELS: Record<JobStatusFilter, string> = {
  ALL: extract('labels.inputs.All'),
  ACTIVE: extract('labels.catalogs.Active'),
  INACTIVE: extract('labels.catalogs.Inactive'),
  FAILED: extract('labels.catalogs.Failed'),
  NEVER_RUN: extract('labels.catalogs.Never run'),
  RUNNING: extract('labels.catalogs.Running')
};

export const JOB_RUN_STATE_LABELS: Record<JobRunState, string> = {
  success: extract('labels.catalogs.Succeeded'),
  failed: extract('labels.catalogs.Failed'),
  never: extract('labels.catalogs.Never run')
};

/** Outcome of the job's most recent run. Any status Fineract reports other than `success` counts as a failure. */
export function jobRunState(job: SchedulerJob): JobRunState {
  if (!job?.lastRunHistory) return 'never';
  return job.lastRunHistory.status === 'success' ? 'success' : 'failed';
}

/** Whether the job belongs under the given quick filter. */
export function matchesStatusFilter(job: SchedulerJob, filter: JobStatusFilter): boolean {
  switch (filter) {
    case 'ACTIVE':
      return job.active === true;
    case 'INACTIVE':
      return job.active !== true;
    case 'FAILED':
      return jobRunState(job) === 'failed';
    case 'NEVER_RUN':
      return jobRunState(job) === 'never';
    case 'RUNNING':
      return job.currentlyRunning === true;
    default:
      return true;
  }
}

/** Whether the job's name or short name contains the search text. The text is expected trimmed and lower case. */
export function matchesSearch(job: SchedulerJob, search: string): boolean {
  if (!search) return true;
  return [
    job.displayName,
    job.shortName
  ].some((text) => (text ?? '').toLowerCase().includes(search));
}

/** How many jobs fall under each quick filter. */
export function countJobsByStatus(jobs: readonly SchedulerJob[]): Record<JobStatusFilter, number> {
  const counts = Object.fromEntries(
    JOB_STATUS_FILTERS.map((filter) => [
      filter,
      0
    ])
  ) as Record<JobStatusFilter, number>;
  for (const job of jobs) {
    for (const filter of JOB_STATUS_FILTERS) {
      if (matchesStatusFilter(job, filter)) counts[filter]++;
    }
  }
  return counts;
}

/** Milliseconds since the epoch, or `null` for a missing or unparseable time. */
export function timeOf(value: Date | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Length of the last run as `hh:mm:ss`, rounded up to whole seconds so a run that took a fraction of a second does
 * not read as zero. `null` when either end is missing or the run ends before it starts.
 */
export function lastRunDuration(job: SchedulerJob): string | null {
  const start = timeOf(job?.lastRunHistory?.jobRunStartTime);
  const end = timeOf(job?.lastRunHistory?.jobRunEndTime);
  if (start === null || end === null || end < start) return null;
  const totalSeconds = Math.ceil((end - start) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [
    hours,
    minutes,
    seconds
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

/** One distinct cause of a failed run, with how many times Fineract reported it. */
export interface JobErrorCause {
  /** The exception's class name without its package, e.g. `InsufficientAccountBalanceException`. */
  type: string;
  message: string;
  count: number;
}

/** A short, readable account of why a run failed, taken from Fineract's error message. */
export interface JobErrorSummary {
  headline: string;
  causes: JobErrorCause[];
}

const SUMMARY_MAX_LENGTH = 240;
const MAX_CAUSES = 5;

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > SUMMARY_MAX_LENGTH ? `${clean.slice(0, SUMMARY_MAX_LENGTH - 1)}…` : clean;
}

/**
 * Summarizes a failed run's error message, which can run to tens of thousands of characters of stack traces.
 *
 * Spring Batch reports failures as `exitCode=FAILED;exitDescription=<headline>` followed by numbered causes such as
 * `1.org.example.SomeException: message`. The headline and each distinct cause are kept; stack frames are dropped.
 * A message in any other form is reduced to its first line that is not a stack frame. Returns `null` when there is no
 * message.
 */
export function summarizeJobError(message: string | null | undefined): JobErrorSummary | null {
  if (!message || !message.trim()) return null;
  const lines = message
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('at ') && !line.startsWith(';exitException'));

  const description = /exitDescription=([^;\n]*)/.exec(message);
  const headline = shorten(description?.[1] || lines[0] || message);

  // Causes are told apart by their full exception class and message, so shortening them for display never merges two.
  const causesByIdentity = new Map<string, JobErrorCause>();
  for (const line of lines) {
    const cause = /^\d+\.\s*([\w.$]+):\s*(.*)$/.exec(line);
    if (!cause) continue;
    const fullMessage = cause[2].replace(/\s+/g, ' ').trim();
    const identity = `${cause[1]}\n${fullMessage}`;
    const existing = causesByIdentity.get(identity);
    if (existing) {
      existing.count++;
    } else if (causesByIdentity.size < MAX_CAUSES) {
      causesByIdentity.set(identity, {
        type: cause[1].split('.').pop() ?? cause[1],
        message: shorten(fullMessage),
        count: 1
      });
    }
  }
  return { headline, causes: [...causesByIdentity.values()] };
}

/** Value the jobs table sorts each sortable column by. Jobs that have never run or are not scheduled sort first. */
export function jobSortValue(job: SchedulerJob, column: string): string | number {
  switch (column) {
    case 'displayName':
      return (job.displayName ?? '').toLowerCase();
    case 'status':
      return (job.active ? 2 : 0) + (job.currentlyRunning ? 1 : 0);
    case 'lastRun':
      return timeOf(job.lastRunHistory?.jobRunStartTime) ?? 0;
    case 'nextRunTime':
      return timeOf(job.nextRunTime) ?? 0;
    default:
      return '';
  }
}

/** Active jobs first, then by name. */
export function compareJobsForDisplay(a: SchedulerJob, b: SchedulerJob): number {
  return (
    Number(b.active === true) - Number(a.active === true) || (a.displayName ?? '').localeCompare(b.displayName ?? '')
  );
}
