/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Custom Imports */
import { BulkImport, bulkImportsOfSheet } from '../view-bulk-import/bulk-imports';
import { WorkbookText } from './xls-reader';

/** How many rows and columns of a chosen file are shown before it is uploaded. */
export const PREVIEW_ROWS = 5;
export const PREVIEW_COLUMNS = 8;

/**
 * What is wrong with a chosen file.
 *
 * - `OTHER_TEMPLATE`: it is the template of another import.
 * - `UNKNOWN_TEMPLATE`: it is a workbook, but not one of the templates.
 * - `UNREADABLE`: it is damaged, has a password or is not a workbook.
 */
export type ImportFileProblem = 'NO_ROWS' | 'OTHER_TEMPLATE' | 'UNKNOWN_TEMPLATE' | 'UNREADABLE';

/** A cell of the preview. Excel stores a date as a number, which `day` turns back into year, month and day. */
export interface PreviewCell {
  text: string;
  day?: number[];
}

export interface ImportFileCheck {
  problem: ImportFileProblem | null;
  /** Whether the file must not be uploaded, because the server would refuse it or misread it. */
  blocked: boolean;
  sheetName: string;
  /** The imports that the checked sheet belongs to. */
  matches: BulkImport[];
  rowCount: number;
  columns: string[];
  rows: { number: number; cells: PreviewCell[] }[];
}

const LOOKUP_COLUMN = /^lookup\b/i;
const DATE_COLUMN = /\b(date|on)\b/i;
const MILLISECONDS_PER_DAY = 86_400_000;
/** Day zero of the numbers that Excel stores dates as. */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
/** The numbers of 1 January 1900 and 31 December 9999. */
const EXCEL_DAYS = { first: 1, last: 2_958_465 };

/**
 * Finds the position of the sheet with the data: the first one that has the name of a template, or else the first.
 * Other sheets, such as notes, can come before it, because the server looks for the sheet by name. Sheets after it
 * are lists to look values up in, even when they have the name of another template.
 */
export function dataSheetOf(sheetNames: string[]): number {
  return Math.max(
    0,
    sheetNames.findIndex((name) => bulkImportsOfSheet(name).length > 0)
  );
}

/** Checks a file before it is uploaded for the given import. The rows must be those of its `dataSheetOf`. */
export function checkWorkbook(workbook: WorkbookText, target: BulkImport): ImportFileCheck {
  const sheetName = workbook.sheetNames[dataSheetOf(workbook.sheetNames)] ?? '';
  const matches = bulkImportsOfSheet(sheetName);
  const rowCount = countDataRows(workbook.rows);
  const check = { sheetName, matches, rowCount, ...previewOf(workbook.rows, rowCount) };

  if (matches.length && !matches.includes(target)) {
    return { ...check, problem: 'OTHER_TEMPLATE', blocked: true };
  }
  if (!matches.length) {
    return { ...check, problem: 'UNKNOWN_TEMPLATE', blocked: false };
  }
  return rowCount ? { ...check, problem: null, blocked: false } : { ...check, problem: 'NO_ROWS', blocked: true };
}

export function unreadableCheck(): ImportFileCheck {
  return {
    problem: 'UNREADABLE',
    blocked: false,
    sheetName: '',
    matches: [],
    rowCount: 0,
    columns: [],
    rows: []
  };
}

/** Whether a column is filled in by the user. The others hold the lists that the template looks values up in. */
function isInputColumn(header: string | undefined): boolean {
  return !!header?.trim() && !LOOKUP_COLUMN.test(header.trim());
}

/**
 * Counts the rows below the header. Like the server, it stops at the first row without a value in the first
 * or a required column. Unused rows of a template hold formulas whose result is 0.
 */
export function countDataRows(rows: string[][]): number {
  const header = rows[0] ?? [];
  const columns = [0];
  header.forEach((name, column) => {
    if (column > 0 && isInputColumn(name) && name.includes('*')) {
      columns.push(column);
    }
  });
  const hasValue = (row: string[] | undefined) =>
    columns.some((column) => {
      const value = row?.[column]?.trim();
      return !!value && (column === 0 || value !== '0');
    });

  let count = 0;
  while (count + 1 < rows.length && hasValue(rows[count + 1])) {
    count++;
  }
  return count;
}

/** The first rows of the file, with the columns that have a value in them. */
function previewOf(rows: string[][], rowCount: number): Pick<ImportFileCheck, 'columns' | 'rows'> {
  const header = rows[0] ?? [];
  const shown = rows.slice(1, 1 + Math.min(rowCount, PREVIEW_ROWS));
  const columns: number[] = [];
  header.forEach((name, column) => {
    if (columns.length < PREVIEW_COLUMNS && isInputColumn(name) && shown.some((row) => row?.[column]?.trim())) {
      columns.push(column);
    }
  });
  return {
    columns: columns.map((column) => header[column].replace(/\*/g, '').trim()),
    rows: shown.map((row, index) => ({
      number: index + 2,
      cells: columns.map((column) => toCell(row[column] ?? '', header[column]))
    }))
  };
}

function toCell(value: string, header: string): PreviewCell {
  const days = Number(value);
  if (DATE_COLUMN.test(header) && value && days >= EXCEL_DAYS.first && days <= EXCEL_DAYS.last) {
    const date = new Date(EXCEL_EPOCH + Math.floor(days) * MILLISECONDS_PER_DAY);
    return { text: value, day: [
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        date.getUTCDate()
      ] };
  }
  return { text: value };
}
