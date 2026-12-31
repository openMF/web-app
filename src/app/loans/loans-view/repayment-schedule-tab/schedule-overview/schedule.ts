/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { RepaymentSchedule, RepaymentSchedulePeriod } from 'app/loans/models/loan-account.model';

/** OPEN loans collect installments. PENDING ones are not disbursed yet, CLOSED ones no longer collect. */
export type LoanPhase = 'PENDING' | 'OPEN' | 'CLOSED';

export type InstallmentState = 'PAID' | 'WRITTEN_OFF' | 'OVERDUE' | 'CURRENT' | 'UPCOMING' | 'UNPAID';

export type InstallmentFilter = 'ALL' | 'OVERDUE' | 'UPCOMING' | 'PAID';

export const STATE_LABELS: Record<InstallmentState, string> = {
  PAID: 'labels.inputs.Paid',
  WRITTEN_OFF: 'labels.inputs.Written Off',
  OVERDUE: 'labels.inputs.Overdue',
  CURRENT: 'labels.inputs.Current',
  UPCOMING: 'labels.text.Upcoming',
  UNPAID: 'labels.inputs.Outstanding'
};

export const STATE_ICONS: Record<InstallmentState, string> = {
  PAID: 'check-circle',
  WRITTEN_OFF: 'ban',
  OVERDUE: 'exclamation-circle',
  CURRENT: 'clock',
  UPCOMING: 'calendar',
  UNPAID: 'circle'
};

/** What was due, settled and is left. `due` is the sum of the other four. */
export interface Amounts {
  due: number;
  paid: number;
  waived: number;
  writtenOff: number;
  outstanding: number;
}

/** One component of an installment, such as its interest. */
export interface InstallmentPart extends Amounts {
  labelKey: string;
}

export interface Installment extends Amounts {
  number: number;
  fromDate: Date | null;
  dueDate: Date;
  paidDate: Date | null;
  days: number | null;
  state: InstallmentState;
  downPayment: boolean;
  /**
   * Days between the due date and the payment, or today while the installment is overdue.
   * Negative when it was paid early, null when neither applies.
   */
  daysLate: number | null;
  paidInAdvance: number;
  paidLate: number;
  balance: number;
  parts: InstallmentPart[];
}

export interface Disbursement extends Amounts {
  date: Date;
  amount: number;
  balance: number;
  /** False while the money is only planned to be paid out. */
  disbursed: boolean;
}

export interface ScheduleSummary {
  progress: number;
  overdueAmount: number;
  overdueCount: number;
  overdueSince: Installment | null;
  next: Installment | null;
}

export type ScheduleRow =
  | { kind: 'YEAR'; year: number; totals: Amounts; expanded: boolean }
  | { kind: 'DISBURSEMENT'; disbursement: Disbursement }
  | { kind: 'INSTALLMENT'; installment: Installment };

export type ScheduleEntry = Exclude<ScheduleRow, { kind: 'YEAR' }>;

/** Schedules with more installments than this are grouped by year. */
export const YEAR_GROUPS_FROM = 24;

/** Amounts below this are rounding noise. */
const NOTHING = 0.000001;

type ParseDate = (value: number[]) => Date;

/** Loan status as Fineract returns it. */
export interface LoanStatusFlags {
  id?: number;
  active?: boolean;
  pendingApproval?: boolean;
  waitingForDisbursal?: boolean;
  closed?: boolean;
  overpaid?: boolean;
}

/** Withdrawn and rejected applications, which have no flag of their own. */
const DECLINED_STATUS_IDS = [
  400,
  500
];

/** What Fineract tells about the disbursements of a loan. The details list the tranches, if it has any. */
export interface LoanDisbursements {
  timeline?: { actualDisbursementDate?: number[] | null } | null;
  disbursementDetails?: Tranche[] | null;
}

interface Tranche {
  principal?: number | null;
  expectedDisbursementDate?: number[] | null;
  actualDisbursementDate?: number[] | null;
}

export function loanPhase(status: LoanStatusFlags | null | undefined): LoanPhase {
  if (status?.pendingApproval || status?.waitingForDisbursal) {
    return 'PENDING';
  }
  // While its client is transferred to another office a loan has no flag set, but it still collects.
  return status?.closed || status?.overpaid || DECLINED_STATUS_IDS.includes(status?.id) ? 'CLOSED' : 'OPEN';
}

export function daysBetween(from: Date, to: Date): number {
  // Through UTC, because a day is not always 24 hours long in local time.
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  return day(to) - day(from);
}

/** Reads the schedule in its own order: disbursements and installments, oldest first. */
export function readSchedule(
  schedule: RepaymentSchedule | null | undefined,
  phase: LoanPhase,
  today: Date,
  parseDate: ParseDate,
  loan: LoanDisbursements | null | undefined
): ScheduleEntry[] {
  const tranches = [...(loan?.disbursementDetails ?? [])];
  const isDisbursed = (period: RepaymentSchedulePeriod): boolean => {
    const index = tranches.findIndex(
      ({ principal, expectedDisbursementDate, actualDisbursementDate }) =>
        principal === period.principalDisbursed &&
        String(actualDisbursementDate ?? expectedDisbursementDate) === String(period.dueDate)
    );
    // Each tranche has one row, so two alike on the same day are told apart by taking them in order.
    const [tranche] = index < 0 ? [] : tranches.splice(index, 1);
    return !!(tranche ?? loan?.timeline)?.actualDisbursementDate;
  };
  const entries = (schedule?.periods ?? []).map((period): ScheduleEntry =>
    period.period
      ? { kind: 'INSTALLMENT', installment: readInstallment(period, phase, today, parseDate) }
      : { kind: 'DISBURSEMENT', disbursement: readDisbursement(period, parseDate, isDisbursed(period)) }
  );
  return keepOneCurrent(entries);
}

/** An installment starts on the day the one before is due. On that day only the one that is due is current. */
function keepOneCurrent(entries: ScheduleEntry[]): ScheduleEntry[] {
  const isCurrent = (entry: ScheduleEntry) => entry.kind === 'INSTALLMENT' && entry.installment.state === 'CURRENT';
  const current = entries.find(isCurrent);
  return entries.map((entry) =>
    entry.kind === 'INSTALLMENT' && entry !== current && isCurrent(entry)
      ? { ...entry, installment: { ...entry.installment, state: 'UPCOMING' } }
      : entry
  );
}

function readDisbursement(period: RepaymentSchedulePeriod, parseDate: ParseDate, disbursed: boolean): Disbursement {
  const due = period.totalDueForPeriod ?? 0;
  const paid = period.totalPaidForPeriod ?? 0;
  return {
    date: parseDate(period.dueDate),
    amount: period.principalDisbursed ?? 0,
    balance: period.principalLoanBalanceOutstanding ?? 0,
    disbursed,
    // Only charges collected at disbursement are due here, and Fineract leaves out what is left of them.
    due,
    paid,
    waived: 0,
    writtenOff: 0,
    outstanding: period.totalOutstandingForPeriod ?? Math.max(0, due - paid)
  };
}

function readInstallment(
  period: RepaymentSchedulePeriod,
  phase: LoanPhase,
  today: Date,
  parseDate: ParseDate
): Installment {
  const dueDate = parseDate(period.dueDate);
  const fromDate = period.fromDate ? parseDate(period.fromDate) : null;
  const paidDate = period.obligationsMetOnDate ? parseDate(period.obligationsMetOnDate) : null;
  const state = installmentState(period, phase, fromDate, dueDate, today);
  let daysLate: number | null = null;
  if (state === 'OVERDUE') {
    daysLate = daysBetween(dueDate, today);
  } else if (state === 'PAID' && paidDate) {
    daysLate = daysBetween(dueDate, paidDate);
  }
  return {
    number: period.period,
    fromDate,
    dueDate,
    paidDate,
    days: period.daysInPeriod ?? null,
    state,
    downPayment: !!period.downPaymentPeriod,
    daysLate,
    due: period.totalDueForPeriod ?? 0,
    paid: period.totalPaidForPeriod ?? 0,
    waived: period.totalWaivedForPeriod ?? 0,
    writtenOff: period.totalWrittenOffForPeriod ?? 0,
    outstanding: period.totalOutstandingForPeriod ?? 0,
    paidInAdvance: period.totalPaidInAdvanceForPeriod ?? 0,
    paidLate: period.totalPaidLateForPeriod ?? 0,
    balance: period.principalLoanBalanceOutstanding ?? 0,
    parts: [
      {
        labelKey: 'labels.inputs.Principal',
        due: period.principalDue ?? 0,
        paid: period.principalPaid ?? 0,
        waived: 0,
        writtenOff: period.principalWrittenOff ?? 0,
        outstanding: period.principalOutstanding ?? 0
      },
      {
        labelKey: 'labels.inputs.Interest',
        due: period.interestDue ?? 0,
        paid: period.interestPaid ?? 0,
        waived: period.interestWaived ?? 0,
        writtenOff: period.interestWrittenOff ?? 0,
        outstanding: period.interestOutstanding ?? 0
      },
      {
        labelKey: 'labels.inputs.Fees',
        due: period.feeChargesDue ?? 0,
        paid: period.feeChargesPaid ?? 0,
        waived: period.feeChargesWaived ?? 0,
        writtenOff: period.feeChargesWrittenOff ?? 0,
        outstanding: period.feeChargesOutstanding ?? 0
      },
      {
        labelKey: 'labels.inputs.Penalties',
        due: period.penaltyChargesDue ?? 0,
        paid: period.penaltyChargesPaid ?? 0,
        waived: period.penaltyChargesWaived ?? 0,
        writtenOff: period.penaltyChargesWrittenOff ?? 0,
        outstanding: period.penaltyChargesOutstanding ?? 0
      }
    ]
  };
}

function installmentState(
  period: RepaymentSchedulePeriod,
  phase: LoanPhase,
  fromDate: Date | null,
  dueDate: Date,
  today: Date
): InstallmentState {
  if ((period.totalWrittenOffForPeriod ?? 0) > NOTHING) {
    return 'WRITTEN_OFF';
  }
  if (period.complete) {
    return 'PAID';
  }
  if (phase === 'CLOSED') {
    // A rescheduled loan keeps its unpaid installments, but nobody collects them anymore.
    return 'UNPAID';
  }
  if (phase === 'PENDING') {
    return 'UPCOMING';
  }
  if (daysBetween(dueDate, today) > 0) {
    return 'OVERDUE';
  }
  return fromDate && daysBetween(fromDate, today) >= 0 ? 'CURRENT' : 'UPCOMING';
}

export function installmentsOf(entries: ScheduleEntry[]): Installment[] {
  return entries.flatMap((entry) => (entry.kind === 'INSTALLMENT' ? [entry.installment] : []));
}

export function matchesFilter(installment: Installment, filter: InstallmentFilter): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'UPCOMING':
      return installment.state === 'UPCOMING' || installment.state === 'CURRENT';
    default:
      return installment.state === filter;
  }
}

export function addUp(items: Amounts[]): Amounts {
  const totals: Amounts = { due: 0, paid: 0, waived: 0, writtenOff: 0, outstanding: 0 };
  for (const item of items) {
    totals.due += item.due;
    totals.paid += item.paid;
    totals.waived += item.waived;
    totals.writtenOff += item.writtenOff;
    totals.outstanding += item.outstanding;
  }
  return totals;
}

export function summarize(entries: ScheduleEntry[]): ScheduleSummary {
  const installments = installmentsOf(entries);
  const overdue = installments.filter((installment) => installment.state === 'OVERDUE');
  const totals = addUp(entries.map(amountsOf));
  return {
    progress: totals.due > NOTHING ? Math.min(100, (totals.paid / totals.due) * 100) : 0,
    overdueAmount: addUp(overdue).outstanding,
    overdueCount: overdue.length,
    overdueSince: overdue[0] ?? null,
    next: installments.find((installment) => matchesFilter(installment, 'UPCOMING')) ?? null
  };
}

export function amountsOf(entry: ScheduleEntry): Amounts {
  return entry.kind === 'INSTALLMENT' ? entry.installment : entry.disbursement;
}

function yearOf(entry: ScheduleEntry): number {
  return (entry.kind === 'INSTALLMENT' ? entry.installment.dueDate : entry.disbursement.date).getFullYear();
}

/** Entries the table lists under a filter. Disbursements only belong to the whole schedule. */
export function filterEntries(entries: ScheduleEntry[], filter: InstallmentFilter): ScheduleEntry[] {
  return filter === 'ALL'
    ? entries
    : entries.filter((entry) => entry.kind === 'INSTALLMENT' && matchesFilter(entry.installment, filter));
}

export function isGroupedByYear(entries: ScheduleEntry[]): boolean {
  return entries.length > YEAR_GROUPS_FROM && yearOf(entries[0]) !== yearOf(entries[entries.length - 1]);
}

/** Puts each year of a long schedule under its own row with the totals of the year. */
export function groupByYear(entries: ScheduleEntry[], expandedYears: ReadonlySet<number>): ScheduleRow[] {
  const years = new Map<number, ScheduleEntry[]>();
  for (const entry of entries) {
    const year = yearOf(entry);
    years.set(year, [
      ...(years.get(year) ?? []),
      entry
    ]);
  }
  return [...years].flatMap(
    ([
      year,
      ofYear
    ]): ScheduleRow[] => {
      const expanded = expandedYears.has(year);
      const header: ScheduleRow = { kind: 'YEAR', year, totals: addUp(ofYear.map(amountsOf)), expanded };
      return expanded ? [
            header,
            ...ofYear
          ] : [header];
    }
  );
}

/** The year to open first: where the oldest overdue or the next installment is. */
export function yearToOpen(entries: ScheduleEntry[]): number | null {
  const { overdueSince, next } = summarize(entries);
  const installments = installmentsOf(entries);
  const target = overdueSince ?? next ?? installments[installments.length - 1];
  return target ? target.dueDate.getFullYear() : null;
}

/** Round axis values, up to one that covers the largest amount. */
export function axisTicks(max: number): number[] {
  if (!(max > 0)) {
    return [];
  }
  const rough = max / 3;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [
    1,
    2,
    2.5,
    5,
    10
  ]
    .map((factor) => factor * magnitude)
    .find((value) => value >= rough);
  const count = Math.ceil(max / step - 1e-9);
  return Array.from({ length: count }, (_, index) => step * (index + 1));
}
