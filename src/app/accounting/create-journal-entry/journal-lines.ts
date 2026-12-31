/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AbstractControl, FormArray, FormControl, FormGroup, ValidationErrors } from '@angular/forms';
import { amountValueValidator } from 'app/shared/validators/amount-value.validator';
import { positiveAmountValidator } from 'app/shared/validators/positive-amount.validator';

export type JournalSide = 'debit' | 'credit';

export const JOURNAL_SIDES: readonly JournalSide[] = [
  'debit',
  'credit'
];

/** A GL account that takes manual entries. */
export interface JournalAccount {
  id: number;
  name: string;
  glCode: string;
  type?: { id: number; value: string };
}

/** An accounting rule, with the accounts it allows on each side. */
export interface JournalRule {
  id: number;
  name: string;
  description?: string;
  officeId?: number;
  officeName?: string;
  debitAccounts?: { id: number; name: string; glCode: string }[];
  creditAccounts?: { id: number; name: string; glCode: string }[];
}

/** An accounting closure of an office. */
export interface JournalClosure {
  officeId: number;
  closingDate: string | number[];
  deleted?: boolean;
}

/** One line of the journal entry: an account with an amount on one of the two sides. */
export interface JournalLine {
  glAccountId: number | null;
  debit: number | null;
  credit: number | null;
  /** The side an accounting rule wants the amount on. */
  side: JournalSide | null;
  /** The accounts an accounting rule offers for the line. */
  suggestedIds: readonly number[];
  /** The pasted row, when its account or amount could not be read. */
  unreadText: string | null;
}

export type JournalLineForm = FormGroup<{
  [Field in keyof JournalLine]: FormControl<JournalLine[Field]>;
}>;

export interface JournalTotals {
  debit: number;
  credit: number;
  /** How far the two sides are apart. */
  difference: number;
  /** The side that needs the difference, or null when both sides are equal. */
  shortSide: JournalSide | null;
  isBalanced: boolean;
}

/** What the journal entry does to one account. */
export interface AccountPosting {
  account: JournalAccount;
  debits: number[];
  credits: number[];
  /** The side with the higher total, or null when the postings cancel out. */
  netSide: JournalSide | null;
  net: number;
  increases: boolean;
}

/** Fineract stores amounts with six decimals. */
const DECIMALS = 6;

export function hasAmount(amount: unknown): boolean {
  return amount !== null && amount !== undefined && amount !== '';
}

/**
 * Turns an amount into a whole number of its smallest unit, so that sums are exact.
 * With plain numbers, 0.1 + 0.2 would not balance 0.3.
 */
function toUnits(amount: unknown): bigint {
  const value = hasAmount(amount) ? Number(amount) : 0;
  if (!Number.isFinite(value)) {
    return 0n;
  }
  let text = String(value);
  if (text.includes('e')) {
    // From 1e21, toFixed has an exponent as well. Such numbers have no decimals.
    text = Math.abs(value) < 1 ? value.toFixed(DECIMALS) : BigInt(value).toString();
  }
  const [
    whole,
    decimals = ''
  ] = text.split('.');
  return BigInt(whole + decimals.slice(0, DECIMALS).padEnd(DECIMALS, '0'));
}

/** Writes the units as an amount with all its decimals. Dividing them as a number would lose the last ones. */
function unitsText(units: bigint): string {
  const digits = String(units < 0n ? -units : units).padStart(DECIMALS + 1, '0');
  return `${units < 0n ? '-' : ''}${digits.slice(0, -DECIMALS)}.${digits.slice(-DECIMALS)}`;
}

const fromUnits = (units: bigint): number => Number(unitsText(units));
const sumUnits = (amounts: readonly unknown[]): bigint =>
  amounts.reduce<bigint>((sum, amount) => sum + toUnits(amount), 0n);

/** How many decimals are needed to show all the amounts in full. */
export function decimalsOf(amounts: readonly unknown[]): number {
  return Math.max(0, ...amounts.map((amount) => unitsText(toUnits(amount)).replace(/0+$/, '').split('.')[1].length));
}

export function emptyLine(): JournalLine {
  return { glAccountId: null, debit: null, credit: null, side: null, suggestedIds: [], unreadText: null };
}

/**
 * True when nothing was entered on the line, so it is not part of the entry.
 * A pasted row that could not be read is not blank: it has to be corrected or removed.
 */
export function isBlank(line: JournalLine): boolean {
  return line.glAccountId === null && !hasAmount(line.debit) && !hasAmount(line.credit) && !line.unreadText;
}

export function sideOf(line: JournalLine): JournalSide | null {
  if (hasAmount(line.debit)) {
    return 'debit';
  }
  return hasAmount(line.credit) ? 'credit' : line.side;
}

export function totalsOf(lines: readonly JournalLine[]): JournalTotals {
  const debit = sumUnits(lines.map((line) => line.debit));
  const credit = sumUnits(lines.map((line) => line.credit));
  const difference = debit - credit;
  return {
    debit: fromUnits(debit),
    credit: fromUnits(credit),
    difference: fromUnits(difference < 0n ? -difference : difference),
    shortSide: difference === 0n ? null : difference > 0n ? 'credit' : 'debit',
    isBalanced: difference === 0n && debit > 0n
  };
}

/** Assets and expenses grow with a debit. The other types grow with a credit. */
export function increases(account: JournalAccount | undefined, side: JournalSide): boolean {
  const growsWithDebit = [
    'ASSET',
    'EXPENSE'
  ].includes(account?.type?.value ?? '');
  return growsWithDebit === (side === 'debit');
}

/** Adds up the lines of each account, in the order the accounts appear in the entry. */
export function postingsOf(
  lines: readonly JournalLine[],
  accounts: ReadonlyMap<number, JournalAccount>
): AccountPosting[] {
  const linesByAccount = new Map<number, JournalLine[]>();
  for (const line of lines) {
    if (line.glAccountId !== null && accounts.has(line.glAccountId)) {
      linesByAccount.set(line.glAccountId, [
        ...(linesByAccount.get(line.glAccountId) ?? []),
        line
      ]);
    }
  }
  return Array.from(
    linesByAccount,
    ([
      id,
      accountLines
    ]) => {
      const account = accounts.get(id)!;
      const totals = totalsOf(accountLines);
      const netSide = totals.shortSide === null ? null : totals.shortSide === 'debit' ? 'credit' : 'debit';
      return {
        account,
        debits: accountLines.filter((line) => hasAmount(line.debit)).map((line) => line.debit!),
        credits: accountLines.filter((line) => hasAmount(line.credit)).map((line) => line.credit!),
        netSide,
        net: totals.difference,
        increases: netSide !== null && increases(account, netSide)
      };
    }
  );
}

/**
 * Puts the difference on the side that is short, so that the entry balances.
 *
 * The amount goes to the first line that has an account but no amount yet, unless a rule wants that line on the
 * other side. Without such a line, a line for the amount is added.
 */
export function balanceLines(lines: readonly JournalLine[]): JournalLine[] {
  const { difference, shortSide } = totalsOf(lines);
  const filled = lines.filter((line) => !isBlank(line) || line.suggestedIds.length > 0);
  if (!shortSide) {
    return filled;
  }
  const isOpen = (line: JournalLine) =>
    !line.unreadText &&
    !hasAmount(line.debit) &&
    !hasAmount(line.credit) &&
    (line.side === null || line.side === shortSide);
  const target = filled.findIndex(isOpen);
  if (target < 0) {
    return [
      ...filled,
      { ...emptyLine(), [shortSide]: difference }
    ];
  }
  return filled.map((line, index) => (index === target ? { ...line, [shortSide]: difference } : line));
}

/**
 * Makes a line for each side of an accounting rule.
 * When the rule allows more than one account on a side, the line offers them instead of picking one.
 */
export function linesOfRule(rule: JournalRule, accounts: ReadonlyMap<number, JournalAccount>): JournalLine[] {
  return JOURNAL_SIDES.map((side) => {
    const ruleAccounts = (side === 'debit' ? rule.debitAccounts : rule.creditAccounts) ?? [];
    const ids = ruleAccounts.map((account) => account.id).filter((id) => accounts.has(id));
    return { ...emptyLine(), side, glAccountId: ids.length === 1 ? ids[0] : null, suggestedIds: ids };
  });
}

/** The last day, as yyyy-MM-dd, for which the accounting of the office is closed. */
export function closedThrough(closures: readonly JournalClosure[], officeId: number | null): string | null {
  const days = closures
    .filter((closure) => closure.officeId === officeId && !closure.deleted && closure.closingDate)
    .map(({ closingDate }) =>
      Array.isArray(closingDate)
        ? closingDate.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-')
        : closingDate
    );
  return days.sort().at(-1) ?? null;
}

// ===== Form =====

/** Refuses amounts that Fineract can't store, as they would be rounded after the balance was checked. */
const AMOUNT_VALIDATORS = [
  positiveAmountValidator(),
  amountValueValidator()
];

/** A line needs both an account and an amount, unless it is blank. */
function journalLineValidator(control: AbstractControl): ValidationErrors | null {
  const line = (control as JournalLineForm).getRawValue();
  if (isBlank(line)) {
    return null;
  }
  if (line.glAccountId === null) {
    return { accountRequired: true };
  }
  return hasAmount(line.debit) || hasAmount(line.credit) ? null : { amountRequired: true };
}

/** Fineract refuses an entry whose debits and credits are not equal. */
export function balancedValidator(control: AbstractControl): ValidationErrors | null {
  const lines = (control as FormArray<JournalLineForm>).getRawValue() as JournalLine[];
  return totalsOf(lines).isBalanced ? null : { unbalanced: true };
}

export function createLineForm(line: JournalLine = emptyLine()): JournalLineForm {
  return new FormGroup(
    {
      glAccountId: new FormControl(line.glAccountId),
      debit: new FormControl(line.debit, AMOUNT_VALIDATORS),
      credit: new FormControl(line.credit, AMOUNT_VALIDATORS),
      side: new FormControl(line.side),
      suggestedIds: new FormControl(line.suggestedIds, { nonNullable: true }),
      unreadText: new FormControl(line.unreadText)
    },
    { validators: journalLineValidator }
  );
}
