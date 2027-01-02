/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** The parts an installment is made of. */
export type Part = 'penalty' | 'fee' | 'interest' | 'principal';

/** An amount for each part. */
export type Parts = Record<Part, number>;

/** Where an installment stands on the day of the payment. */
export type Timing = 'pastDue' | 'due' | 'inAdvance';

/** Which installment a payment goes to first once nothing is due any more. */
export type FutureRule = 'NEXT_INSTALLMENT' | 'LAST_INSTALLMENT' | 'NEXT_LAST_INSTALLMENT';

export interface AllocationStep {
  timing: Timing;
  part: Part;
}

/** The order in which a loan's payments are split. */
export interface AllocationRules {
  steps: AllocationStep[];
  /** True when an installment is settled before the next one, false when a part is settled in all of them first. */
  byInstallment: boolean;
  futureRule: FutureRule;
}

export interface Installment {
  number: number;
  fromDate: Date;
  dueDate: Date;
  /** Everything the installment asked for, without what was waived or written off. */
  total: number;
  /** What is still owed of each part. */
  owed: Parts;
}

/** What a payment does to one installment. */
export interface Covered {
  installment: Installment;
  parts: Parts;
  amount: number;
  /** What the installment still owes after the payment. */
  left: number;
}

export interface RepaymentPlan {
  /** The installments the payment reaches, in schedule order. */
  covered: Covered[];
  parts: Parts;
  /** The money that is more than the loan owes. */
  surplus: number;
}

export const PARTS: readonly Part[] = [
  'penalty',
  'fee',
  'interest',
  'principal'
];

const TIMINGS: readonly Timing[] = [
  'pastDue',
  'due',
  'inAdvance'
];

/**
 * The strategies that settle one installment after the other, always in the same order of parts.
 * The others have rules of their own that the loan does not tell, so no split is shown for them.
 */
const FIXED_ORDERS: Readonly<Record<string, readonly Part[]>> = {
  'mifos-standard-strategy': [
    'penalty',
    'fee',
    'interest',
    'principal'
  ],
  'interest-principal-penalties-fees-order-strategy': [
    'interest',
    'principal',
    'penalty',
    'fee'
  ],
  'principal-interest-penalties-fees-order-strategy': [
    'principal',
    'interest',
    'penalty',
    'fee'
  ]
};

const ADVANCED_STRATEGY = 'advanced-payment-allocation-strategy';

const FUTURE_RULES: readonly string[] = [
  'NEXT_INSTALLMENT',
  'LAST_INSTALLMENT',
  'NEXT_LAST_INSTALLMENT'
];

export function noParts(): Parts {
  return { penalty: 0, fee: 0, interest: 0, principal: 0 };
}

export function sumParts(parts: Parts): number {
  return PARTS.reduce((sum, part) => sum + parts[part], 0);
}

/** Rounds to the decimals of the currency, so sums of amounts do not drift. */
export function roundMoney(amount: number, decimals: number): number {
  return shiftDecimals(Math.round(shiftDecimals(amount, decimals)), -decimals);
}

/** Moves the decimal point in the written number, because multiplying 10.075 by 100 gives a little less than 1007.5. */
function shiftDecimals(value: number, places: number): number {
  const [
    digits,
    exponent = '0'
  ] = String(value).split('e');
  return Number(`${digits}e${Number(exponent) + places}`);
}

/** Whether the payment order is configured on the loan product. */
export function isAdvancedAllocation(strategyCode: string | null | undefined): boolean {
  return strategyCode === ADVANCED_STRATEGY;
}

/**
 * The payment order of a loan, or null when it is not known.
 * @param loan The loan with its strategy.
 * @param productAllocations The payment allocations of the loan product, for the advanced strategy.
 */
export function allocationRules(loan: any, productAllocations?: any[] | null): AllocationRules | null {
  const strategyCode = loan?.transactionProcessingStrategyCode;
  const order = FIXED_ORDERS[strategyCode];
  if (order) {
    return {
      steps: TIMINGS.flatMap((timing) => order.map((part) => ({ timing, part }))),
      byInstallment: true,
      futureRule: 'NEXT_INSTALLMENT'
    };
  }
  if (!isAdvancedAllocation(strategyCode)) {
    return null;
  }
  const allocation =
    productAllocations?.find((candidate) => candidate.transactionType === 'REPAYMENT') ??
    productAllocations?.find((candidate) => candidate.transactionType === 'DEFAULT');
  if (!allocation || !FUTURE_RULES.includes(allocation.futureInstallmentAllocationRule)) {
    return null;
  }
  const steps = [...(allocation.paymentAllocationOrder ?? [])]
    .sort((a: any, b: any) => a.order - b.order)
    .map((entry: any) => toStep(entry.paymentAllocationRule));
  if (!steps.length || steps.some((step) => !step)) {
    return null;
  }
  return {
    steps,
    byInstallment: loan.loanScheduleProcessingType?.code !== 'VERTICAL',
    futureRule: allocation.futureInstallmentAllocationRule
  };
}

function toStep(rule: string): AllocationStep | null {
  const match = /^(PAST_DUE|DUE|IN_ADVANCE)_(PENALTY|FEE|INTEREST|PRINCIPAL)$/.exec(rule ?? '');
  if (!match) {
    return null;
  }
  const timings: Record<string, Timing> = { PAST_DUE: 'pastDue', DUE: 'due', IN_ADVANCE: 'inAdvance' };
  return { timing: timings[match[1]], part: match[2].toLowerCase() as Part };
}

/** Reads the installments of a schedule. The disbursement rows have no number and are left out. */
export function readInstallments(schedule: any, toDate: (value: any) => Date): Installment[] {
  return (schedule?.periods ?? [])
    .filter((period: any) => period.period)
    .map((period: any) => ({
      number: period.period,
      fromDate: toDate(period.fromDate),
      dueDate: toDate(period.dueDate),
      total:
        (period.totalDueForPeriod ?? 0) - (period.totalWaivedForPeriod ?? 0) - (period.totalWrittenOffForPeriod ?? 0),
      owed: {
        penalty: period.penaltyChargesOutstanding ?? 0,
        fee: period.feeChargesOutstanding ?? 0,
        interest: period.interestOutstanding ?? 0,
        principal: period.principalOutstanding ?? 0
      }
    }));
}

/**
 * The installments without the penalties that will be waived together with the repayment.
 * A penalty belongs to the installment whose period its due date is in. One without a due date does not tell its
 * installment, so it comes off the first ones that still owe a penalty, which keeps the totals right.
 */
export function withoutPenalties(
  installments: Installment[],
  penalties: { dueDate?: Date; amount: number }[],
  decimals: number
): Installment[] {
  const result = installments.map((installment) => ({ ...installment, owed: { ...installment.owed } }));
  const waive = (installment: Installment, amount: number): number => {
    const waived = Math.min(amount, installment.owed.penalty);
    installment.owed.penalty = roundMoney(installment.owed.penalty - waived, decimals);
    installment.total = roundMoney(installment.total - waived, decimals);
    return roundMoney(amount - waived, decimals);
  };
  penalties
    .filter(({ dueDate }) => dueDate)
    .forEach(({ dueDate, amount }) => {
      const installment = result.find(
        (candidate, index) => dueDate <= candidate.dueDate && (dueDate > candidate.fromDate || index === 0)
      );
      if (installment) {
        waive(installment, amount);
      }
    });
  penalties
    .filter(({ dueDate }) => !dueDate)
    .forEach(({ amount }) => result.reduce((rest, installment) => waive(installment, rest), amount));
  return result;
}

export function timingOn(installment: Installment, date: Date): Timing {
  if (installment.dueDate < date) {
    return 'pastDue';
  }
  return installment.dueDate > date ? 'inAdvance' : 'due';
}

/** What the given installments owe together. */
export function owedBy(installments: Installment[], decimals: number): number {
  return roundMoney(
    installments.reduce((sum, installment) => sum + sumParts(installment.owed), 0),
    decimals
  );
}

/** Splits a payment over the installments the way Fineract does when it is saved. */
export function planRepayment(
  installments: Installment[],
  rules: AllocationRules,
  amount: number,
  date: Date,
  decimals: number
): RepaymentPlan {
  const owed = new Map(
    installments.map((installment) => [
      installment,
      { ...installment.owed }
    ])
  );
  const paid = new Map(
    installments.map((installment) => [
      installment,
      noParts()
    ])
  );
  let rest = roundMoney(amount, decimals);

  const pay = (installment: Installment, part: Part) => {
    const share = Math.min(rest, owed.get(installment)[part]);
    if (share > 0) {
      rest = roundMoney(rest - share, decimals);
      owed.get(installment)[part] = roundMoney(owed.get(installment)[part] - share, decimals);
      paid.get(installment)[part] = roundMoney(paid.get(installment)[part] + share, decimals);
    }
  };

  const inOrder = (timing: Timing) =>
    payingOrder(
      installments.filter((installment) => timingOn(installment, date) === timing),
      timing,
      rules.futureRule,
      date
    );

  if (rules.byInstallment) {
    // The order of the timings is the order in which they first appear in the rules.
    const timings = [...new Set(rules.steps.map((step) => step.timing))];
    timings.forEach((timing) => {
      const parts = rules.steps.filter((step) => step.timing === timing).map((step) => step.part);
      inOrder(timing).forEach((installment) => parts.forEach((part) => pay(installment, part)));
    });
  } else {
    rules.steps.forEach(({ timing, part }) => inOrder(timing).forEach((installment) => pay(installment, part)));
  }

  const covered = installments
    .map((installment) => ({
      installment,
      parts: paid.get(installment),
      amount: roundMoney(sumParts(paid.get(installment)), decimals),
      left: roundMoney(sumParts(owed.get(installment)), decimals)
    }))
    .filter((entry) => entry.amount > 0);
  const parts = noParts();
  covered.forEach((entry) =>
    PARTS.forEach((part) => (parts[part] = roundMoney(parts[part] + entry.parts[part], decimals)))
  );
  return { covered, parts, surplus: rest };
}

function payingOrder(installments: Installment[], timing: Timing, futureRule: FutureRule, date: Date): Installment[] {
  if (timing !== 'inAdvance' || futureRule === 'NEXT_INSTALLMENT') {
    return installments;
  }
  const lastFirst = [...installments].reverse();
  if (futureRule === 'LAST_INSTALLMENT') {
    return lastFirst;
  }
  // The running installment comes first, the others from the end of the loan.
  const running = installments.filter((installment) => installment.fromDate <= date);
  return [
    ...running,
    ...lastFirst.filter((installment) => !running.includes(installment))
  ];
}

/** Whether paying more always settles the installments one after the other, from the first to the last. */
export function settlesInOrder(rules: AllocationRules | null): boolean {
  if (!rules?.byInstallment || rules.futureRule !== 'NEXT_INSTALLMENT') {
    return false;
  }
  const timings = [...new Set(rules.steps.map((step) => step.timing))];
  return timings.join() === TIMINGS.join();
}
