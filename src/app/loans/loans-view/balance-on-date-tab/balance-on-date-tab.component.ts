/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { ShowOnDirtyErrorStateMatcher } from '@angular/material/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { Observable, Subject, catchError, defer, forkJoin, map, of, repeat, startWith, switchMap, timer } from 'rxjs';

/** Custom Imports */
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { BalanceOnDateLoan, LoanBalanceRow, compareLoanBalances } from 'app/loans/models/loan-at-date.model';
import { MxIvaStatement, MxIvaStatementView, statementView } from 'app/loans/mx-iva/mx-iva-statement.model';
import { MxIvaService } from 'app/loans/mx-iva/mx-iva.service';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Wait after a change of the date, so typing one does not send a request for each key. */
export const BALANCE_ON_DATE_DELAY_MS = 300;

function millisecondsToMidnight(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** Why the MX IVA statement could not be read: no permission, date rejected, or no answer. */
type StatementIssue = 'forbidden' | 'rejected' | 'unavailable';

/** What the tab shows for the date in the field. The rows exist only for the date they were read for. */
type BalanceOnDateState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  /** A date after the business date when the MX IVA statement cannot be read: there is nothing to show. */
  | { status: 'futureUnavailable' }
  /**
   * Native balances. With the MX IVA plugin they are shown only when its statement could not be read,
   * and `statementIssue` says why, so the missing statement is never silent.
   */
  | { status: 'ready'; date: Date; today: Date; rows: LoanBalanceRow[]; statementIssue?: StatementIssue }
  /** MX IVA plugin statement, with the layout of the source system (past, today or future dates). */
  | { status: 'statement'; date: Date; statement: MxIvaStatement; view: MxIvaStatementView };

/**
 * Balance on Date tab of the loan account view: the outstanding balances and arrears of the loan on
 * a past date, next to the ones of today.
 */
@Component({
  selector: 'mifosx-balance-on-date-tab',
  templateUrl: './balance-on-date-tab.component.html',
  styleUrls: ['./balance-on-date-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BalanceOnDateTabComponent {
  private route = inject(ActivatedRoute);
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private mxIvaService = inject(MxIvaService);

  /** With the MX IVA plugin the tab shows its statement, which also projects later dates. */
  readonly statementEnabled = this.mxIvaService.enabled;

  /** Changes at midnight: without a configured business date, the business date is the day of this computer. */
  private readonly systemDay = signal(0);
  /** Loan account details, resolved by the parent loan view. */
  private readonly loan = signal<BalanceOnDateLoan | null>(null);
  readonly state = signal<BalanceOnDateState>({ status: 'idle' });
  readonly currency = computed(() => this.loan()?.currency);
  /** Digits shown for amounts of the loan currency. */
  readonly amountDigits = computed(() => {
    const decimals = this.currency()?.decimalPlaces ?? 2;
    return `1.${decimals}-${decimals}`;
  });

  /**
   * First day the loan has a balance. Fineract answers zeros for the days before it, which would read
   * as a repaid loan, so those days cannot be chosen.
   */
  readonly minDate = computed(() => {
    const disbursedOn = this.loan()?.timeline?.actualDisbursementDate;
    return disbursedOn ? this.dateUtils.parseDate(disbursedOn) : null;
  });
  /**
   * Fineract does not reject later days, but its answer for them is not a statement. Without the MX IVA
   * plugin the last day is the business date; with it there is no last day.
   */
  readonly maxDate = computed(
    () => {
      this.systemDay();
      return this.statementEnabled ? null : this.settingsService.businessDate;
    },
    { equal: (a, b) => a?.getTime() === b?.getTime() }
  );

  /** Business date, for the hint of the range when later dates are allowed. */
  readonly businessDate = computed(
    () => {
      this.systemDay();
      return this.settingsService.businessDate;
    },
    { equal: (a, b) => a.getTime() === b.getTime() }
  );

  /** The date picker adds its own validators for the range and for text that is not a date. */
  readonly dateControl = new FormControl<Date | null>(null);
  readonly errorStateMatcher = new ShowOnDirtyErrorStateMatcher();
  readonly displayedColumns = [
    'label',
    'onDate',
    'today'
  ];

  /** Date to read, or `null` to clear the figures. A newer date cancels the request still pending. */
  private readonly dateToRead$ = new Subject<Date | null>();

  constructor() {
    this.dateToRead$
      .pipe(
        switchMap((date) => (date ? this.readBalance(date) : of<BalanceOnDateState>({ status: 'idle' }))),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.state.set(state));
    defer(() => timer(millisecondsToMidnight()))
      .pipe(repeat(), takeUntilDestroyed())
      .subscribe(() => this.systemDay.update((day) => day + 1));
    this.dateControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadBalance());
    // The tab can be reused for another loan, whose figures start from an empty date.
    this.route.parent.data.pipe(takeUntilDestroyed()).subscribe((data: { loanDetailsData?: BalanceOnDateLoan }) => {
      this.loan.set(data.loanDetailsData ?? null);
      this.dateControl.reset();
    });
  }

  /**
   * Only a disbursed loan has balances to look back at. A Working Capital loan opened at this address
   * has an id from another sequence, so nothing is read for it.
   */
  get supported(): boolean {
    return (
      LoanProductService.fromQueryParam(this.route.snapshot.queryParamMap?.get('productType')) ===
        LOAN_PRODUCT_TYPE.LOAN && this.minDate() !== null
    );
  }

  /** Reads the balance on the date in the field, or clears the figures when it is empty or not allowed. */
  loadBalance(): void {
    const date = this.dateControl.valid && this.supported ? this.dateControl.value : null;
    this.dateToRead$.next(date);
  }

  private readBalance(date: Date): Observable<BalanceOnDateState> {
    if (!this.statementEnabled) {
      return this.readNativeBalance(date);
    }
    const loan = this.loan();
    return timer(BALANCE_ON_DATE_DELAY_MS).pipe(
      switchMap(() =>
        this.mxIvaService.getStatement(loan.id, date).pipe(
          switchMap((result): Observable<BalanceOnDateState> => {
            if (result.state === 'ready' && result.statement) {
              return of<BalanceOnDateState>({
                status: 'statement',
                date,
                statement: result.statement,
                view: statementView(result.statement)
              });
            }
            // Without the statement only the native balance remains, which does not cover later dates.
            if (date.getTime() > this.settingsService.businessDate.getTime()) {
              return of<BalanceOnDateState>({ status: 'futureUnavailable' });
            }
            const issue: StatementIssue =
              result.state === 'forbidden' || result.state === 'rejected' ? result.state : 'unavailable';
            return this.readNativeBalance(date, 0, issue);
          })
        )
      ),
      startWith<BalanceOnDateState>({ status: 'loading' })
    );
  }

  /** Reads the native balance on a past date next to the one of today. */
  private readNativeBalance(
    date: Date,
    delayMs = BALANCE_ON_DATE_DELAY_MS,
    statementIssue?: StatementIssue
  ): Observable<BalanceOnDateState> {
    const loan = this.loan();
    return (delayMs > 0 ? timer(delayMs) : of(0)).pipe(
      switchMap(() => {
        // The current balance is read with the date it belongs to: the business date can move on while the
        // loan stays open, and the details resolved with the page would then be the ones of an earlier day.
        const today = this.settingsService.businessDate;
        // Each read keeps its own error, so a failed one does not cancel the other while its session is renewed.
        return forkJoin({
          atDate: this.loansService.getLoanAtDate(loan.id, date).pipe(catchError(() => of(null))),
          current: this.loansService.getCurrentLoanBalance(loan.id).pipe(catchError(() => of(null)))
        }).pipe(
          map(({ atDate, current }): BalanceOnDateState =>
            atDate && current
              ? { status: 'ready', date, today, rows: compareLoanBalances(atDate, current.summary), statementIssue }
              : { status: 'error' }
          )
        );
      }),
      startWith<BalanceOnDateState>({ status: 'loading' })
    );
  }
}
