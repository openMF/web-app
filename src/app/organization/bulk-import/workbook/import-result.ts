/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** The texts that the server writes into a file once it has been imported. They are not translated. */
const STATUS_HEADER = 'Status';
const REPORT_HEADERS = [
  'Report',
  'Failure Report'
];
const IMPORTED = 'Imported';

/** How many of the first cells name a row. */
const NAMING_COLUMNS = 3;

/** A row that was not imported. */
export interface FailedRow {
  /** Row number, as Excel shows it. */
  number: number;
  /** The first values of the row, to recognise it by. */
  title: string;
}

/** Rows that were not imported for the same reason. */
export interface FailureReason {
  reason: string;
  rows: FailedRow[];
}

/**
 * Reads why rows were not imported from the file that the server returns: a "Status" column with either
 * "Imported" or the reason. Loans, groups and centers say there which step failed, and why in a "Report" column.
 * The most frequent reason comes first.
 */
export function failureReasonsOf(rows: string[][]): FailureReason[] {
  const header = Array.from(rows[0] ?? [], (name) => (name ?? '').trim());
  const statusColumn = header.indexOf(STATUS_HEADER);
  if (statusColumn < 0) {
    return [];
  }
  const reportColumn = header.findIndex((name, column) => column > statusColumn && REPORT_HEADERS.includes(name));

  const reasons = new Map<string, FailedRow[]>();
  rows.forEach((row, index) => {
    const status = clean(row[statusColumn]);
    if (index === 0 || status === IMPORTED) {
      return;
    }
    const report = reportColumn < 0 ? '' : clean(row[reportColumn]);
    const reason = [
      status,
      report
    ]
      .filter(Boolean)
      .join(': ');
    if (reason) {
      const failed = reasons.get(reason) ?? [];
      failed.push({ number: index + 1, title: titleOf(row, statusColumn) });
      reasons.set(reason, failed);
    }
  });
  return Array.from(
    reasons,
    ([
      reason,
      failed
    ]) => ({ reason, rows: failed })
  ).sort((a, b) => b.rows.length - a.rows.length);
}

function titleOf(row: string[], statusColumn: number): string {
  return Array.from(row.slice(0, Math.min(NAMING_COLUMNS, statusColumn)), clean)
    .filter((value) => value && value !== '0')
    .join(' · ');
}

function clean(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}
