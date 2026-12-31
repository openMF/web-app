/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Custom Imports */
import { BulkImport, BulkImportStage } from './view-bulk-import/bulk-imports';

/** An uploaded file and how many of its rows were imported, as the server lists it. */
export interface ImportRun {
  importId: number;
  name?: string;
  importTime?: number[] | string | null;
  endTime?: number[] | string | null;
  completed?: boolean;
  totalRecords?: number | null;
  successCount?: number | null;
  failureCount?: number | null;
}

/**
 * - `STOPPED`: the server never finished it. An import takes minutes, so one from an earlier day is not
 *   running any more.
 */
export type RunStatus = 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'IN_PROGRESS' | 'STOPPED';

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  COMPLETED: 'labels.inputs.Completed',
  PARTIAL: 'bulkImport.completedWithErrors',
  FAILED: 'labels.catalogs.Failed',
  IN_PROGRESS: 'labels.text.In Progress',
  STOPPED: 'bulkImport.notFinished'
};

export const RUN_STATUS_ICONS: Record<RunStatus, string> = {
  COMPLETED: 'check-circle',
  PARTIAL: 'exclamation-triangle',
  FAILED: 'times-circle',
  IN_PROGRESS: 'clock',
  STOPPED: 'pause'
};

export type RunFilter = 'ALL' | 'COMPLETED' | 'FAILED' | 'UNFINISHED';

export const RUN_FILTERS: RunFilter[] = [
  'ALL',
  'COMPLETED',
  'FAILED',
  'UNFINISHED'
];

export const RUN_FILTER_LABELS: Record<RunFilter, string> = {
  ALL: 'labels.text.All',
  COMPLETED: 'labels.inputs.Completed',
  FAILED: 'bulkImport.withErrors',
  UNFINISHED: 'bulkImport.notFinished'
};

const FILTER_OF_STATUS: Record<RunStatus, RunFilter> = {
  COMPLETED: 'COMPLETED',
  PARTIAL: 'FAILED',
  FAILED: 'FAILED',
  IN_PROGRESS: 'UNFINISHED',
  STOPPED: 'UNFINISHED'
};

/** The steps of a migration, in order. */
export const BULK_IMPORT_STAGES: { stage: BulkImportStage; label: string }[] = [
  { stage: 'ORGANIZATION', label: 'labels.menus.Organization' },
  { stage: 'PEOPLE', label: 'labels.text.People' },
  { stage: 'ACCOUNTS', label: 'labels.heading.Accounts' },
  { stage: 'TRANSACTIONS', label: 'labels.heading.Transactions' }
];

/** Rows by what became of them. */
export interface RowCounts {
  total: number;
  imported: number;
  failed: number;
  /** Rows without a result. */
  open: number;
}

/** An import run together with the kind of records it was for. */
export interface ActivityEntry {
  bulkImport: BulkImport;
  run: ImportRun;
}

export function countRows(run: ImportRun): RowCounts {
  const imported = Math.max(0, run.successCount ?? 0);
  const failed = Math.max(0, run.failureCount ?? 0);
  const total = Math.max(run.totalRecords ?? 0, imported + failed);
  return { total, imported, failed, open: total - imported - failed };
}

export function addRowCounts(runs: ImportRun[]): RowCounts {
  return runs.map(countRows).reduce(
    (sum, counts) => ({
      total: sum.total + counts.total,
      imported: sum.imported + counts.imported,
      failed: sum.failed + counts.failed,
      open: sum.open + counts.open
    }),
    { total: 0, imported: 0, failed: 0, open: 0 }
  );
}

/** The day of a server date, as a number that can be compared. Zero when there is none. */
export function dayOf(value: ImportRun['importTime']): number {
  if (value == null || value === '') {
    return 0;
  }
  const date = Array.isArray(value) ? new Date(value[0], (value[1] ?? 1) - 1, value[2] ?? 1) : new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function statusOf(run: ImportRun, now: Date = new Date()): RunStatus {
  if (!run.completed) {
    // The server only gives the day, in the time zone of the organization, which can be a day off from here.
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
    return dayOf(run.importTime) < yesterday ? 'STOPPED' : 'IN_PROGRESS';
  }
  const { imported, failed } = countRows(run);
  if (!failed) {
    return 'COMPLETED';
  }
  return imported ? 'PARTIAL' : 'FAILED';
}

export function matchesRunFilter(filter: RunFilter, run: ImportRun): boolean {
  return filter === 'ALL' || FILTER_OF_STATUS[statusOf(run)] === filter;
}

/** Newest first. Imports of the same day are in the order of their ids. */
export function sortRuns<T extends ImportRun>(runs: T[]): T[] {
  return [...runs].sort((a, b) => b.importId - a.importId);
}
