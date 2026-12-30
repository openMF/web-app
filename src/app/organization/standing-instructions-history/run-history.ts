/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date as Fineract sends it: `2026-12-30` or `[2026, 12, 30]`. */
export type FineractDate = string | number[];

interface NamedParty {
  id: number;
  displayName: string;
}

interface AccountType {
  id: number;
  value?: string;
}

interface AccountSummary {
  id: number;
  accountNo?: string;
  productName?: string;
}

/** One run of a standing instruction, as Fineract lists it. */
export interface RunRecord {
  standingInstructionId: number;
  name?: string;
  fromClient?: NamedParty;
  fromAccountType?: AccountType;
  fromAccount?: AccountSummary;
  toClient?: NamedParty;
  toAccountType?: AccountType;
  toAccount?: AccountSummary;
  status: string;
  executionTime: FineractDate;
  /** Only runs that moved money have an amount. */
  amount?: number;
  errorLog?: string;
}

/** Page of runs from Fineract. */
export interface RunPage {
  totalFilteredRecords: number;
  pageItems: RunRecord[];
}

/** Why a run failed, read from the message Fineract stored for it. */
export type FailureReason = 'NOT_ENOUGH_MONEY' | 'INVALID' | 'PLATFORM' | 'OTHER';

export interface Run {
  /** Days since 1 January 1970, so days can be compared and counted. */
  day: number;
  failed: boolean;
  /** Moved only a part of the amount, because the account had no more money. */
  partial: boolean;
  amount: number | null;
  reason: FailureReason | null;
  /** Message Fineract stored for a failed run. */
  message: string;
}

/** State of a standing instruction in the period shown. */
export type Health = 'FAILING' | 'RECOVERED' | 'WORKING';
export type HealthFilter = 'ALL' | Health;

/** One of the two accounts of a standing instruction. */
export interface TransferParty {
  clientId: number | null;
  clientName: string;
  accountId: number | null;
  accountNo: string;
  productName: string;
  isLoan: boolean;
  /** Router link of the account, or `null` when the account has no client to open it from. */
  link: (string | number)[] | null;
}

/** A standing instruction with its runs in the period shown, latest first. */
export interface InstructionHistory {
  id: number;
  name: string;
  from: TransferParty;
  to: TransferParty;
  runs: Run[];
  failedCount: number;
  partialCount: number;
  succeededCount: number;
  amountMoved: number;
  health: Health;
  /** Failed runs since the last one that moved money. */
  failuresInARow: number;
}

/** Runs in a row that ended the same way. */
export interface RunStretch {
  fromDay: number;
  toDay: number;
  count: number;
  failed: boolean;
  partial: boolean;
  reason: FailureReason | null;
  amount: number;
}

/** First and last day shown. */
export interface DayWindow {
  from: number;
  to: number;
}

export type BarOutcome = 'NONE' | 'SUCCEEDED' | 'PARTIAL' | 'FAILED' | 'MIXED';

/** One bar of the strip: the runs of a day, or of several days in a long period. */
export interface RunBar {
  fromDay: number;
  toDay: number;
  succeeded: number;
  partial: number;
  failed: number;
  outcome: BarOutcome;
}

/** Date shown under the strips. */
export interface AxisTick {
  day: number;
  /** Position from the start of the strip, in percent. */
  position: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** ID Fineract gives the loan account type. */
const LOAN_ACCOUNT_TYPE = 1;
/** Longest period that gets one bar for each day. */
const MAX_DAILY_BARS = 92;
const MAX_LONG_PERIOD_BARS = 60;
const MAX_TICKS = 6;

const HEALTH_ORDER: Record<Health, number> = { FAILING: 0, RECOVERED: 1, WORKING: 2 };

/** Number of a calendar day, whatever the time zone. */
export function dayNumber(value: FineractDate | Date | null | undefined): number | null {
  if (value instanceof Date) {
    return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / MS_PER_DAY;
  }
  const [
    year,
    month,
    day
  ] = Array.isArray(value) ? value : (value ?? '').slice(0, 10).split('-').map(Number);
  return year && month && day ? Date.UTC(year, month - 1, day) / MS_PER_DAY : null;
}

/** Date of a day number, at midnight in the time zone of this computer. */
export function dateOfDay(day: number): Date {
  const date = new Date(day * MS_PER_DAY);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Fineract stores one of a few fixed texts, followed by the details of the error. */
export function failureReason(message: string | null | undefined): FailureReason {
  const text = message ?? '';
  if (/insufficient\s*account\s*balance/i.test(text)) {
    return 'NOT_ENOUGH_MONEY';
  }
  if (/^\s*validation exception/i.test(text)) {
    return 'INVALID';
  }
  return /^\s*platform exception/i.test(text) ? 'PLATFORM' : 'OTHER';
}

function toRun(record: RunRecord): Run {
  const status = record.status?.toLowerCase();
  const partial = status === 'partial';
  const failed = !partial && status !== 'success';
  return {
    day: dayNumber(record.executionTime) ?? 0,
    failed,
    partial,
    amount: record.amount ?? null,
    reason: failed ? failureReason(record.errorLog) : null,
    message: failed ? (record.errorLog ?? '').trim() : ''
  };
}

function toParty(client: NamedParty, type: AccountType, account: AccountSummary): TransferParty {
  const isLoan = type?.id === LOAN_ACCOUNT_TYPE;
  return {
    clientId: client?.id ?? null,
    clientName: client?.displayName ?? '',
    accountId: account?.id ?? null,
    accountNo: account?.accountNo ?? '',
    productName: account?.productName ?? '',
    isLoan,
    link: client?.id && account?.id ? [
            '/clients',
            client.id,
            isLoan ? 'loans-accounts' : 'savings-accounts',
            account.id,
            'general'
          ] : null
  };
}

function toHistory(records: RunRecord[]): InstructionHistory {
  const [first] = records;
  // Runs only have a date, so those of the same day keep the order they came in, which is latest first.
  const runs = records.map(toRun).sort((a, b) => b.day - a.day);
  const failedCount = runs.filter((run) => run.failed).length;
  const partialCount = runs.filter((run) => run.partial).length;
  const lastMoved = runs.findIndex((run) => !run.failed);
  const failuresInARow = lastMoved === -1 ? runs.length : lastMoved;
  return {
    id: first.standingInstructionId,
    name: first.name ?? '',
    from: toParty(first.fromClient, first.fromAccountType, first.fromAccount),
    to: toParty(first.toClient, first.toAccountType, first.toAccount),
    runs,
    failedCount,
    partialCount,
    succeededCount: runs.length - failedCount - partialCount,
    amountMoved: runs.reduce((total, run) => total + (run.failed ? 0 : (run.amount ?? 0)), 0),
    health: failuresInARow ? 'FAILING' : failedCount ? 'RECOVERED' : 'WORKING',
    failuresInARow
  };
}

/**
 * Groups the runs by standing instruction. Those that need attention come first.
 * @param records Runs, with those of the same day latest first.
 */
export function groupByInstruction(records: RunRecord[]): InstructionHistory[] {
  const byInstruction = new Map<number, RunRecord[]>();
  records.forEach((record) => {
    const group = byInstruction.get(record.standingInstructionId);
    if (group) {
      group.push(record);
    } else {
      byInstruction.set(record.standingInstructionId, [record]);
    }
  });
  return Array.from(byInstruction.values(), toHistory).sort(
    (a, b) =>
      HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] ||
      b.failuresInARow - a.failuresInARow ||
      b.failedCount - a.failedCount ||
      a.from.clientName.localeCompare(b.from.clientName) ||
      a.id - b.id
  );
}

/** Whether the clients, accounts or name of a standing instruction contain every word of the search. */
export function matchesSearch(history: InstructionHistory, search: string): boolean {
  const text = [
    history.name,
    ...[
      history.from,
      history.to
    ].flatMap((party) => [
      party.clientName,
      party.clientId,
      party.accountNo,
      party.productName
    ])
  ]
    .join(' ')
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** Joins runs in a row that ended the same way, so 50 equal failures read as one line. */
export function toStretches(runs: Run[]): RunStretch[] {
  const stretches: RunStretch[] = [];
  runs.forEach((run) => {
    const current = stretches[stretches.length - 1];
    if (current && current.failed === run.failed && current.partial === run.partial && current.reason === run.reason) {
      current.fromDay = run.day;
      current.count += 1;
      current.amount += run.amount ?? 0;
    } else {
      stretches.push({
        fromDay: run.day,
        toDay: run.day,
        count: 1,
        failed: run.failed,
        partial: run.partial,
        reason: run.reason,
        amount: run.amount ?? 0
      });
    }
  });
  return stretches;
}

/** Days that one bar stands for: one day, or several when a bar for each day would be too thin to read. */
export function daysPerBar(window: DayWindow): number {
  const days = window.to - window.from + 1;
  return days <= MAX_DAILY_BARS ? 1 : Math.max(7, Math.ceil(days / MAX_LONG_PERIOD_BARS));
}

function outcomeOf({ succeeded, partial, failed }: RunBar): BarOutcome {
  if (failed) {
    return succeeded || partial ? 'MIXED' : 'FAILED';
  }
  if (partial) {
    return 'PARTIAL';
  }
  return succeeded ? 'SUCCEEDED' : 'NONE';
}

/** Bars of a strip, oldest first. The last bar ends on the last day of the period. */
export function toBars(runs: Run[], window: DayWindow): RunBar[] {
  const size = daysPerBar(window);
  const count = Math.ceil((window.to - window.from + 1) / size);
  const bars = Array.from({ length: count }, (_, index): RunBar => {
    const toDay = window.to - (count - 1 - index) * size;
    return {
      fromDay: Math.max(window.from, toDay - size + 1),
      toDay,
      succeeded: 0,
      partial: 0,
      failed: 0,
      outcome: 'NONE'
    };
  });
  runs.forEach((run) => {
    const bar = bars[count - 1 - Math.floor((window.to - run.day) / size)];
    if (bar) {
      bar[run.failed ? 'failed' : run.partial ? 'partial' : 'succeeded'] += 1;
    }
  });
  bars.forEach((bar) => (bar.outcome = outcomeOf(bar)));
  return bars;
}

/** Dates shown under the strips, evenly spread and centred on the bar they name. */
export function toTicks(window: DayWindow): AxisTick[] {
  const size = daysPerBar(window);
  const count = Math.ceil((window.to - window.from + 1) / size);
  const step = Math.max(1, Math.ceil(count / MAX_TICKS));
  const ticks: AxisTick[] = [];
  for (let index = count - 1; index >= 0; index -= step) {
    ticks.unshift({ day: window.to - (count - 1 - index) * size, position: ((index + 0.5) / count) * 100 });
  }
  return ticks;
}
