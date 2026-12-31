/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, Subscription, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import {
  AllocationRules,
  Installment,
  Parts,
  RepaymentPlan,
  allocationRules,
  isAdvancedAllocation,
  noParts,
  owedBy,
  planRepayment,
  readInstallments,
  roundMoney,
  settlesInOrder,
  sumParts,
  timingOn,
  withoutPenalties
} from './repayment-plan';

/** An amount the user can fill in with one click. */
export interface QuickAmount {
  id: 'dueByDate' | 'next' | 'everything';
  labelKey: string;
  amount: number;
  /** The installments the amount pays. */
  installments: Installment[];
}

/** An amount the user picked, and what it was picked to pay. */
export interface PickedAmount {
  amount: number;
  /** The number of the last installment it pays, or null when it pays everything the loan owes. */
  upTo: number | null;
}

export interface WaivedPenalty {
  dueDate?: Date;
  amount: number;
}

interface PayoffQuote {
  amount: number;
  parts: Parts;
}

interface LoadedLoan {
  loan: any;
  allocations: any[] | null;
}

/** What the Make Repayment page knows about the loan, and what the entered amount would pay. */
@Injectable()
export class RepaymentPlanStore {
  private loansService = inject(LoansService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);

  private loanId = '';
  private loading?: Subscription;
  private readonly allocations = signal<any[] | null>(null);
  /** Undefined while the quote is on its way, null when it could not be loaded. */
  private readonly quote = signal<PayoffQuote | null | undefined>(undefined);

  readonly state = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  readonly loan = signal<any>(null);
  readonly amount = signal(0);
  /** The form hands over a new Date object with every change, which must not load the quote again. */
  readonly date = signal<Date | null>(null, { equal: (a, b) => a?.getTime() === b?.getTime() });
  readonly waived = signal<WaivedPenalty[]>([]);

  readonly decimals = computed<number>(() => this.loan()?.currency?.decimalPlaces ?? 2);
  readonly currencyCode = computed<string>(() => this.loan()?.currency?.code ?? '');
  readonly digits = computed(() => `1.${this.decimals()}-${this.decimals()}`);

  /** The interest of these loans depends on the day they are paid, so only Fineract knows what closes them. */
  readonly recalculates = computed<boolean>(() => !!this.loan()?.isInterestRecalculationEnabled);

  private readonly schedule = computed(() =>
    readInstallments(this.loan()?.repaymentSchedule, (value) => this.dateUtils.parseDate(value))
  );
  readonly installments = computed(() => withoutPenalties(this.schedule(), this.waived(), this.decimals()));
  readonly open = computed(() => this.installments().filter((installment) => sumParts(installment.owed) > 0));

  readonly rules = computed<AllocationRules | null>(() => allocationRules(this.loan(), this.allocations()));
  /** Only Fineract knows which installments a penalty without a due date is waived from. */
  private readonly unknownWaive = computed(() => this.waived().some(({ dueDate }) => !dueDate));
  readonly inOrder = computed(() => settlesInOrder(this.rules()) && !this.unknownWaive());

  /** What closes the loan on the chosen date, or null when it is not known. */
  readonly payoff = computed<PayoffQuote | null>(() => {
    if (!this.recalculates()) {
      const parts = this.open().reduce((sum, { owed }) => {
        (Object.keys(sum) as (keyof Parts)[]).forEach((part) => {
          sum[part] = roundMoney(sum[part] + owed[part], this.decimals());
        });
        return sum;
      }, noParts());
      return { amount: owedBy(this.open(), this.decimals()), parts };
    }
    const quote = this.quote();
    if (!quote) {
      return null;
    }
    const waived = Math.min(
      quote.parts.penalty,
      this.waived().reduce((sum, penalty) => sum + penalty.amount, 0)
    );
    return {
      amount: roundMoney(quote.amount - waived, this.decimals()),
      parts: { ...quote.parts, penalty: roundMoney(quote.parts.penalty - waived, this.decimals()) }
    };
  });

  /** Whether the entered amount pays everything the loan owes. */
  readonly closesLoan = computed(() => {
    const payoff = this.payoff();
    return !!payoff && this.amount() > 0 && this.amount() >= payoff.amount;
  });

  readonly surplus = computed(() =>
    this.closesLoan() ? roundMoney(this.amount() - this.payoff().amount, this.decimals()) : 0
  );

  readonly plan = computed<RepaymentPlan | null>(() => {
    const rules = this.rules();
    const date = this.date();
    if (!rules || !date || !(this.amount() > 0) || this.unknownWaive()) {
      return null;
    }
    // Closing a loan early leaves out interest that is still on the schedule, so its parts come from the quote.
    if (this.closesLoan() && this.recalculates()) {
      return { covered: [], parts: this.payoff().parts, surplus: this.surplus() };
    }
    const plan = planRepayment(this.open(), rules, this.amount(), date, this.decimals());
    // Paying an installment early lowers its interest too, and only Fineract knows by how much.
    const paysEarly = plan.covered.some(({ installment }) => timingOn(installment, date) === 'inAdvance');
    return this.recalculates() && paysEarly ? null : plan;
  });

  readonly paidCount = computed(() => this.installments().length - this.open().length);

  readonly overdue = computed(() => this.dueOn((timing) => timing === 'pastDue'));

  readonly owedBefore = computed(() => this.payoff()?.amount ?? owedBy(this.open(), this.decimals()));
  readonly owedAfter = computed(() =>
    this.closesLoan() ? 0 : Math.max(0, roundMoney(this.owedBefore() - this.amount(), this.decimals()))
  );
  readonly overdueBefore = computed(() => owedBy(this.overdue(), this.decimals()));
  readonly overdueAfter = computed<number | null>(() => {
    const plan = this.plan();
    if (this.closesLoan()) {
      return 0;
    }
    if (!plan) {
      return this.amount() > 0 ? null : this.overdueBefore();
    }
    const paid = plan.covered
      .filter(({ installment }) => this.overdue().includes(installment))
      .reduce((sum, { amount }) => sum + amount, 0);
    return roundMoney(this.overdueBefore() - paid, this.decimals());
  });

  readonly quickAmounts = computed<QuickAmount[]>(() => {
    const open = this.open();
    if (!open.length || !this.date()) {
      return [];
    }
    const due = this.dueOn((timing) => timing !== 'inAdvance');
    const everything = this.payoff()?.amount;
    const amounts: QuickAmount[] = [
      {
        id: 'next',
        labelKey: 'labels.catalogs.Next installment',
        amount: owedBy([open[0]], this.decimals()),
        installments: [open[0]]
      },
      {
        id: 'dueByDate',
        labelKey: 'repaymentPlan.dueByDate',
        amount: owedBy(due, this.decimals()),
        installments: due
      }
    ];
    // One amount is offered once: with a single installment due, both of the above are the same.
    const offered = amounts.filter(
      ({ amount, installments }) =>
        amount > 0 &&
        !this.unknownWaive() &&
        this.settles(installments, amount) &&
        (everything === undefined || amount < everything) &&
        !(installments === due && due.length === 1 && due[0] === open[0])
    );
    return everything ? [
          ...offered,
          { id: 'everything', labelKey: 'repaymentPlan.everything', amount: everything, installments: open }
        ] : offered;
  });

  /** The last repayment, when it is later than the chosen date. Fineract then splits the later ones again. */
  readonly laterRepayment = computed<Date | null>(() => {
    const date = this.date();
    const latest = (this.loan()?.transactions ?? [])
      .filter((transaction: any) => transaction.type?.repayment && !transaction.manuallyReversed)
      .map((transaction: any) => this.dateUtils.parseDate(transaction.date))
      .reduce((last: Date | null, day: Date) => (!last || day > last ? day : last), null);
    return date && latest && latest > date ? latest : null;
  });

  constructor() {
    toObservable(computed(() => ({ date: this.date(), wanted: this.state() === 'ready' && this.recalculates() })))
      .pipe(
        switchMap(({ date, wanted }) => {
          this.quote.set(undefined);
          return wanted && date ? this.loadQuote(date) : of(undefined);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((quote) => this.quote.set(quote));
  }

  load(loanId: string): void {
    this.loanId = loanId;
    this.state.set('loading');
    // An older answer that arrives late must not replace a newer one.
    this.loading?.unsubscribe();
    this.loading = this.loansService
      .getRepaymentPlanLoan(loanId)
      .pipe(
        switchMap((loan) => this.withAllocations(loan)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ loan, allocations }) => {
          this.allocations.set(allocations);
          this.loan.set(loan);
          this.state.set('ready');
        },
        error: () => this.state.set('failed')
      });
  }

  /** Loads the loan again, after a failure or after a penalty was waived. */
  reload(): void {
    this.load(this.loanId);
  }

  /** The amount that pays everything up to and including an installment, or the whole loan when it is null. */
  amountUpTo(number: number | null): number {
    const payoff = this.payoff()?.amount;
    if (number === null) {
      return payoff ?? 0;
    }
    // A penalty without a due date stays in, because it may belong to a later installment.
    const dated = this.waived().filter(({ dueDate }) => dueDate);
    const amount = owedBy(
      withoutPenalties(this.schedule(), dated, this.decimals()).filter((installment) => installment.number <= number),
      this.decimals()
    );
    return Math.min(amount, payoff ?? amount);
  }

  /** Without the order of the product there is no split, but the rest of the page still works. */
  private withAllocations(loan: any): Observable<LoadedLoan> {
    if (!isAdvancedAllocation(loan?.transactionProcessingStrategyCode)) {
      return of({ loan, allocations: null });
    }
    return this.loansService.getLoanProductPaymentAllocation(loan.loanProductId).pipe(
      catchError(() => of(null)),
      map((allocations) => ({ loan, allocations }))
    );
  }

  private loadQuote(date: Date): Observable<PayoffQuote | null> {
    return this.loansService.getLoanPayoffQuote(this.loanId, date).pipe(
      map((quote: any) => ({
        amount: quote.amount ?? 0,
        parts: {
          penalty: quote.penaltyChargesPortion ?? 0,
          fee: quote.feeChargesPortion ?? 0,
          interest: quote.interestPortion ?? 0,
          principal: quote.principalPortion ?? 0
        }
      })),
      catchError(() => of(null))
    );
  }

  /** Whether an amount pays the given installments in full. When the payment order is not known, nothing speaks against it. */
  private settles(installments: Installment[], amount: number): boolean {
    const rules = this.rules();
    if (!rules) {
      return true;
    }
    const { covered } = planRepayment(this.open(), rules, amount, this.date(), this.decimals());
    return installments.every((installment) =>
      covered.some((entry) => entry.installment === installment && entry.left === 0)
    );
  }

  private dueOn(matches: (timing: ReturnType<typeof timingOn>) => boolean): Installment[] {
    const date = this.date();
    return date ? this.open().filter((installment) => matches(timingOn(installment, date))) : [];
  }
}
