/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { JOURNAL_SIDES, JournalAccount, JournalLine, JournalSide, emptyLine } from './journal-lines';

/** A row that was pasted from a spreadsheet. */
export interface PastedLine {
  /** The cells that have text. */
  text: string;
  /** What the row has as its account. */
  accountText: string;
  account: JournalAccount | null;
  debit: number | null;
  credit: number | null;
  /** True when an amount can't be read, or when the row does not have an amount on exactly one side. */
  hasAmountProblem: boolean;
}

/** The character that separates the decimals in the language of the user. */
export function decimalSeparator(languageName: string): string {
  try {
    return new Intl.NumberFormat(languageName).formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? '.';
  } catch {
    return '.';
  }
}

/**
 * Reads an amount such as 1234.5, 1,234.50 or 1.234,50.
 * @param text Text of the cell.
 * @param decimal Decimal separator of the user, which decides whether 1,234 is a thousand or about one.
 * @returns The amount, null for an empty cell, or NaN when the text is not a positive amount.
 */
export function readAmount(text: string, decimal: string): number | null {
  const amount = text.replace(/[\s'’\p{Sc}]/gu, '');
  if (!amount || amount === '-') {
    return null;
  }
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(amount)) {
    return NaN;
  }
  const lastSeparator = Math.max(amount.lastIndexOf('.'), amount.lastIndexOf(','));
  if (lastSeparator < 0) {
    return Number(amount);
  }
  const separator = amount[lastSeparator];
  const separatorCount = amount.split(separator).length - 1;
  const hasBoth = amount.includes('.') && amount.includes(',');
  const looksGrouped = /^[1-9]\d{0,2}([.,]\d{3})+$/.test(amount);
  const isDecimal = separatorCount === 1 && (hasBoth || !looksGrouped || separator === decimal);
  const whole = isDecimal ? amount.slice(0, lastSeparator) : amount;
  if (whole && /[.,]/.test(whole) && !/^\d{1,3}(([.,])\d{3})(\2\d{3})*$/.test(whole)) {
    return NaN;
  }
  const decimals = isDecimal ? amount.slice(lastSeparator + 1) : '';
  return Number(`${whole.replace(/[.,]/g, '') || '0'}.${decimals || '0'}`);
}

/** Finds an account by its GL code or its name. */
export function findAccount(text: string, accounts: readonly JournalAccount[]): JournalAccount | null {
  const search = text.trim().toLowerCase();
  if (!search) {
    return null;
  }
  const only = (matches: JournalAccount[]) => (matches.length === 1 ? matches[0] : null);
  // Spreadsheets drop the zeros at the start of a code.
  const withoutZeros = (code: string) => code.toLowerCase().replace(/^0+(?=.)/, '');
  return (
    accounts.find((account) => account.glCode.toLowerCase() === search) ??
    accounts.find((account) => accountLabel(account).toLowerCase() === search) ??
    only(accounts.filter((account) => account.name.trim().toLowerCase() === search)) ??
    only(accounts.filter((account) => withoutZeros(account.glCode) === withoutZeros(search)))
  );
}

export function accountLabel(account: JournalAccount): string {
  return `(${account.glCode}) ${account.name}`;
}

/** True when the text has more than one cell, so it comes from a spreadsheet. */
export function hasCells(text: string): boolean {
  return /[\t\n]/.test(text.trim());
}

/** Spreadsheets put some cells in quotes, and then double the quotes inside them. */
function readCell(cell: string): string {
  const quoted = /^"(.*)"$/.exec(cell.trim());
  return quoted ? quoted[1].replace(/""/g, '"') : cell.trim();
}

/**
 * True when the last two cells are titled debit and credit, in English or in the language of the user.
 * Any other row is kept, as it can be a line with a mistake.
 */
function isHeader(cells: readonly string[], sideTitles: Record<JournalSide, string>): boolean {
  const amounts = cells.slice(-2).map((cell) => cell.toLowerCase());
  return (
    cells.length > 2 &&
    JOURNAL_SIDES.every((side, index) => [
        side,
        sideTitles[side].toLowerCase()
      ].some((title) => title && amounts[index].includes(title)))
  );
}

/**
 * Reads rows that were copied from a spreadsheet.
 *
 * The first column has the GL code or the name of the account, and the last two have the debit and the credit.
 * Columns between them, such as the account name, are ignored. A row with two columns has only a debit.
 */
export function readPastedLines(
  text: string,
  accounts: readonly JournalAccount[],
  decimal: string,
  sideTitles: Record<JournalSide, string>
): PastedLine[] {
  const separator = text.includes('\t') ? '\t' : ';';
  const rows = text
    .split(/\r?\n/)
    .filter((row) => row.split(separator).some((cell) => cell.trim()))
    .map((row) => row.split(separator).map(readCell));
  return rows
    .filter((cells, index) => index > 0 || !isHeader(cells, sideTitles) || findAccount(cells[0], accounts))
    .map((cells) => {
      const amounts = cells.length > 2 ? cells.slice(-2) : [
              cells[1] ?? '',
              ''
            ];
      const [
        debit,
        credit
      ] = amounts.map((cell) => readAmount(cell, decimal));
      // Exports often have a zero on the side that is not used.
      const [
        usedDebit,
        usedCredit
      ] = [
        debit === 0 ? null : debit,
        credit === 0 ? null : credit
      ];
      const hasAmountProblem =
        Number.isNaN(debit) || Number.isNaN(credit) || (usedDebit === null) === (usedCredit === null);
      return {
        text: cells.filter((cell) => cell).join(' '),
        accountText: cells[0],
        account: findAccount(cells[0], accounts),
        debit: hasAmountProblem ? null : usedDebit,
        credit: hasAmountProblem ? null : usedCredit,
        hasAmountProblem
      };
    });
}

export function toJournalLines(rows: readonly PastedLine[]): JournalLine[] {
  return rows.map((row) => ({
    ...emptyLine(),
    glAccountId: row.account?.id ?? null,
    debit: row.debit,
    credit: row.credit,
    unreadText: row.account && !row.hasAmountProblem ? null : row.text
  }));
}
