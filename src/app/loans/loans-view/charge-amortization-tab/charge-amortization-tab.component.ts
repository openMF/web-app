/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatFooterCell,
  MatFooterCellDef,
  MatFooterRow,
  MatFooterRowDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';
import { _ as extract } from '@ngx-translate/core';

/** rxjs Imports */
import { Observable, Subject, catchError, map, of, startWith, switchMap } from 'rxjs';

/** Custom Imports */
import { LoansService } from 'app/loans/loans.service';
import {
  ChargeAmortizationLoan,
  LoanChargeAmortizationPeriod,
  LoanDeferredCharge,
  sumAmounts
} from 'app/loans/models/loan-charge-amortization.model';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Query parameter with the loan charge whose schedule is shown first. */
const LOAN_CHARGE_ID_PARAM = 'loanChargeId';

/** Choice of the fee selector that stands for all fees together. */
const ALL_FEES = 'all';

const NOT_ENABLED_CODE = 'error.msg.loan.is.not.enabled.charge.amortization';
const EFFECTIVE_RATE_CODE = 'error.msg.loan.deferred.charge.schedule.effective.rate.not.supported';

/** Why there is nothing to show. Only `error` can be solved by trying again. */
type LoadIssue = 'error' | 'forbidden' | 'notDeferred' | 'effectiveRate';

type LoadState<T> =
  { status: 'idle' | 'loading' } | { status: 'ready'; rows: T[] } | { status: 'issue'; issue: LoadIssue };

/** A fee with the name it has on the loan, and its id when the name does not tell it apart. */
type FeeRow = LoanDeferredCharge & { name: string | null; idSuffix: string };

const ISSUE_LABELS: Record<LoadIssue, string> = {
  error: extract('labels.text.Charge amortization could not be loaded'),
  forbidden: extract('labels.text.Charge amortization not permitted'),
  notDeferred: extract('labels.text.Loan without deferred fee income'),
  effectiveRate: extract('labels.text.Amortization schedule not available for effective rate')
};

function loadIssue(error: HttpErrorResponse): LoadIssue {
  const codes: unknown[] = Array.isArray(error?.error?.errors)
    ? error.error.errors.map(
        (item: { userMessageGlobalisationCode?: string } | null) => item?.userMessageGlobalisationCode
      )
    : [];
  if (codes.includes(NOT_ENABLED_CODE)) {
    return 'notDeferred';
  }
  if (codes.includes(EFFECTIVE_RATE_CODE)) {
    return 'effectiveRate';
  }
  return error?.status === 403 ? 'forbidden' : 'error';
}

/**
 * Charge Amortization tab of the loan account view: how much income of each amortized fee is recognized
 * and still deferred, and the projected against the actual income of each period.
 */
@Component({
  selector: 'mifosx-charge-amortization-tab',
  templateUrl: './charge-amortization-tab.component.html',
  styleUrls: ['./charge-amortization-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatFooterCellDef,
    MatFooterCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatFooterRowDef,
    MatFooterRow
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ChargeAmortizationTabComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly loansService = inject(LoansService);

  /** Loan account details, resolved by the parent loan view. */
  private readonly loan = signal<ChargeAmortizationLoan | null>(null);
  readonly fees = signal<LoadState<FeeRow>>({ status: 'idle' });
  readonly schedule = signal<LoadState<LoanChargeAmortizationPeriod>>({ status: 'idle' });

  readonly allFees = ALL_FEES;
  readonly issueLabels = ISSUE_LABELS;
  readonly feeControl = new FormControl<number | typeof ALL_FEES>(ALL_FEES, { nonNullable: true });
  private readonly selectedFee = signal<number | typeof ALL_FEES>(ALL_FEES);

  readonly feeColumns = [
    'fee',
    'date',
    'amount',
    'adjustment',
    'recognized',
    'unrecognized',
    'chargedOff'
  ];
  readonly scheduleColumns = [
    'period',
    'fromDate',
    'dueDate',
    'projectedAmount',
    'actualAmount'
  ];

  readonly currencyCode = computed(() => this.loan()?.currency?.code);
  private readonly decimals = computed(() => this.loan()?.currency?.decimalPlaces ?? 2);
  /** Digits shown for amounts of the loan currency. */
  readonly amountDigits = computed(() => `1.${this.decimals()}-${this.decimals()}`);

  readonly feeTotals = computed(() => {
    const rows = this.rowsOf(this.fees());
    return {
      amount: this.sum(rows.map((fee) => fee.amount)),
      adjustment: this.sum(rows.map((fee) => fee.adjustment)),
      recognized: this.sum(rows.map((fee) => fee.recognized)),
      unrecognized: this.sum(rows.map((fee) => fee.unrecognized)),
      chargedOff: this.sum(rows.map((fee) => fee.chargedOff))
    };
  });
  readonly scheduleTotals = computed(() => {
    const periods = this.rowsOf(this.schedule());
    return {
      projectedAmount: this.sum(periods.map((period) => period.projectedAmount)),
      actualAmount: this.sum(periods.map((period) => period.actualAmount))
    };
  });
  /**
   * After a charge-off the server can count the charged-off amount as actual, so the actual total is
   * higher than the recognized amount of the same fees. This is said below the schedule.
   */
  readonly actualIncludesChargeOff = computed(() => {
    const selected = this.selectedFee();
    const shown = this.rowsOf(this.fees()).filter((fee) => selected === ALL_FEES || fee.loanChargeId === selected);
    const chargedOff = this.sum(shown.map((fee) => fee.chargedOff));
    const recognized = this.sum(shown.map((fee) => fee.recognized));
    return (
      chargedOff > 0 &&
      this.scheduleTotals().actualAmount ===
        this.sum([
          recognized,
          chargedOff
        ])
    );
  });

  /** Loan to read the fees of, or `null` to show nothing. A newer loan cancels the pending request. */
  private readonly feesToRead$ = new Subject<ChargeAmortizationLoan | null>();
  /** Fee to read the schedule of, or `null` to show nothing. A newer choice cancels the pending request. */
  private readonly scheduleToRead$ = new Subject<number | typeof ALL_FEES | null>();

  constructor() {
    this.scheduleToRead$
      .pipe(
        switchMap((fee) => (fee === null ? of({ status: 'idle' } as const) : this.readSchedule(fee))),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.schedule.set(state));
    this.feesToRead$
      .pipe(
        switchMap((loan) => (loan ? this.readFees(loan) : of({ status: 'idle' } as const))),
        takeUntilDestroyed()
      )
      .subscribe((state: LoadState<FeeRow>) => {
        this.fees.set(state);
        if (state.status === 'ready' && state.rows.length) {
          this.selectFee(this.availableFee(state.rows));
        } else {
          this.scheduleToRead$.next(null);
        }
      });
    this.feeControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((fee) => this.selectFee(fee));
    // The tab can be reused for another loan, whose fees are other ones.
    this.route.parent.data
      .pipe(takeUntilDestroyed())
      .subscribe((data: { loanDetailsData?: ChargeAmortizationLoan }) => {
        this.loan.set(data.loanDetailsData ?? null);
        this.feeControl.setValue(this.requestedFee(), { emitEvent: false });
        this.load();
      });
  }

  /** Reads the fees and then the schedule. Keeps the chosen fee while the loan still has it. */
  load(): void {
    this.feesToRead$.next(this.isTermLoan() ? this.loan() : null);
  }

  /** The ids of Working Capital loans are a separate sequence, so this address would read another loan. */
  private isTermLoan(): boolean {
    return (
      LoanProductService.fromQueryParam(this.route.snapshot.queryParamMap.get('productType')) === LOAN_PRODUCT_TYPE.LOAN
    );
  }

  private requestedFee(): number | typeof ALL_FEES {
    return Number(this.route.snapshot.queryParamMap.get(LOAN_CHARGE_ID_PARAM)) || ALL_FEES;
  }

  private availableFee(fees: FeeRow[]): number | typeof ALL_FEES {
    const chosen = this.feeControl.value;
    return fees.some((fee) => fee.loanChargeId === chosen) ? chosen : ALL_FEES;
  }

  private selectFee(fee: number | typeof ALL_FEES): void {
    this.feeControl.setValue(fee, { emitEvent: false });
    this.selectedFee.set(fee);
    this.scheduleToRead$.next(fee);
  }

  private readFees(loan: ChargeAmortizationLoan): Observable<LoadState<FeeRow>> {
    return this.loansService.getDeferredCharges(loan.id).pipe(
      map((fees): LoadState<FeeRow> => ({ status: 'ready', rows: this.nameFees(fees ?? [], loan) })),
      // A server without the feature does not know this address.
      catchError((error: HttpErrorResponse) =>
        of<LoadState<FeeRow>>({ status: 'issue', issue: error?.status === 404 ? 'notDeferred' : loadIssue(error) })
      ),
      startWith<LoadState<FeeRow>>({ status: 'loading' })
    );
  }

  private readSchedule(fee: number | typeof ALL_FEES): Observable<LoadState<LoanChargeAmortizationPeriod>> {
    return this.loansService.getChargeAmortizationSchedule(this.loan().id, fee === ALL_FEES ? undefined : fee).pipe(
      map((schedule): LoadState<LoanChargeAmortizationPeriod> => ({ status: 'ready', rows: schedule?.periods ?? [] })),
      catchError((error: HttpErrorResponse) =>
        of<LoadState<LoanChargeAmortizationPeriod>>({ status: 'issue', issue: loadIssue(error) })
      ),
      startWith<LoadState<LoanChargeAmortizationPeriod>>({ status: 'loading' })
    );
  }

  /** The balances only have the id of the loan charge, so the name comes from the charges of the loan. */
  private nameFees(fees: LoanDeferredCharge[], loan: ChargeAmortizationLoan): FeeRow[] {
    const names = new Map(
      (loan.charges ?? []).map((charge) => [
        charge.id,
        charge.name
      ])
    );
    const named = fees.map((fee) => ({ ...fee, name: names.get(fee.loanChargeId) || null }));
    return named.map((fee) => ({
      ...fee,
      idSuffix: !fee.name || named.filter((other) => other.name === fee.name).length > 1 ? ` #${fee.loanChargeId}` : ''
    }));
  }

  private rowsOf<T>(state: LoadState<T>): T[] {
    return state.status === 'ready' ? state.rows : [];
  }

  private sum(amounts: (number | null | undefined)[]): number {
    return sumAmounts(amounts, this.decimals());
  }
}
