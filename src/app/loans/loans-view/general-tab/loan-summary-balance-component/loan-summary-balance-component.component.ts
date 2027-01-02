/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  inject
} from '@angular/core';
import { LoanProductBaseComponent } from 'app/products/loan-products/common/loan-product-base.component';
import { Currency } from 'app/shared/models/general.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CurrencyPipe } from '@angular/common';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { _ as extract } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { hasChargeAmortization } from 'app/loans/models/loan-charge-amortization.model';
import { MxIvaAmountPipe } from 'app/loans/mx-iva/mx-iva-amount.pipe';
import { addExact } from 'app/loans/mx-iva/mx-iva-amount';
import { MxIvaBreakdown, MxIvaLoanSummary, MxIvaSummaryColumn, MxIvaViewState } from 'app/loans/mx-iva/mx-iva.model';
import { MxIvaService } from 'app/loans/mx-iva/mx-iva.service';

const VAT_LABELS: Partial<Record<MxIvaViewState, string>> = {
  loading: extract('mxIva.loading'),
  forbidden: extract('mxIva.forbidden'),
  stale: extract('mxIva.stale'),
  unavailable: extract('mxIva.unavailableService')
};

const NATIVE_CONCEPTS = [
  'principal',
  'interest',
  'fees',
  'penalties',
  'total'
] as const;

const VAT_ROWS = [
  { concept: 'principal', label: extract('mxIva.summary.principal') },
  { concept: 'ordinaryInterest', label: extract('mxIva.ordinaryInterest') },
  { concept: 'ordinaryInterestVat', label: extract('mxIva.summary.ordinaryInterestVat'), vat: 'ordinary' },
  { concept: 'fees', label: extract('mxIva.summary.fees') },
  { concept: 'feeVat', label: extract('mxIva.summary.feeVat'), vat: 'commission' },
  { concept: 'moratoryInterest', label: extract('mxIva.lateInterest') },
  { concept: 'moratoryInterestVat', label: extract('mxIva.summary.moratoryInterestVat'), vat: 'moratory' },
  { concept: 'otherPenalties', label: extract('mxIva.otherPenalties') },
  { concept: 'total', label: extract('labels.inputs.Total') }
] as const satisfies ReadonlyArray<{ concept: keyof MxIvaLoanSummary; label: string; vat?: string }>;

const isZero = (value: string | null): boolean => value !== null && /^-?0+(\.0+)?$/.test(value);

function matchesAmount(exact: string | null | undefined, native: number | string | null | undefined): boolean {
  if (exact == null || native == null) {
    return false;
  }
  const nativeText = String(native);
  const negativeNative = nativeText.startsWith('-') ? nativeText.slice(1) : '-' + nativeText;
  return isZero(addExact(exact, negativeNative));
}

interface SummaryColumn {
  key: MxIvaSummaryColumn;
  label: string;
}

interface SummaryRow {
  property: string;
  isTotal?: boolean;
  label?: string;
  vat?: string;
  vatRate?: string | null;
  [amount: string]: any;
}

@Component({
  selector: 'mifosx-loan-summary-balance-component',
  templateUrl: './loan-summary-balance-component.component.html',
  styleUrl: './loan-summary-balance-component.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    MxIvaAmountPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanSummaryBalanceComponentComponent extends LoanProductBaseComponent implements OnChanges {
  @Input() summary: any | null = null;
  @Input() loanId: number | null = null;
  @Input() currency: Currency | null = null;
  @Input() hasChargeBack: boolean = false;

  columns: SummaryColumn[] = [];
  rows: SummaryRow[] = [];
  currencyCode: string | null = null;

  vatState: MxIvaViewState = 'idle';
  vatDigits = 2;
  readonly vatLabels = VAT_LABELS;
  readonly isZero = isZero;
  private readonly mxIvaService = inject(MxIvaService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private vatRequest?: Subscription;

  ngOnChanges(): void {
    this.vatRequest?.unsubscribe();
    this.vatState = 'idle';
    this.currencyCode = this.currency?.code ?? null;
    this.columns = [];
    this.rows = [];
    if (!this.summary) {
      return;
    }
    if (this.loanProductService.isWorkingCapital) {
      this.setWorkingCapitalSummaryTableData();
      return;
    }
    this.setLoanSummaryTableData();
    if (!this.mxIvaService.enabled || !this.loanId) {
      return;
    }
    this.vatState = 'loading';
    this.vatRequest = this.mxIvaService
      .getBreakdown(this.loanId, ['loanSummary'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ state, breakdown }) => {
        this.vatState = state === 'ready' ? this.applyVatBreakdown(breakdown) : state;
        this.changeDetector.markForCheck();
      });
  }

  private applyVatBreakdown(breakdown: MxIvaBreakdown | undefined): MxIvaViewState {
    const summary = breakdown?.loanSummary;
    if (summary?.reconciliationStatus === 'NOT_APPLICABLE') {
      return 'notApplicable';
    }
    if (breakdown?.taxState !== 'TAXABLE' || summary?.reconciliationStatus !== 'RECONCILED' || !summary.nativeAmounts) {
      return 'unavailable';
    }
    if (
      breakdown.loanId !== this.loanId ||
      breakdown.currencyCode !== this.currencyCode ||
      breakdown.currencyDigits !== this.currency?.decimalPlaces ||
      !NATIVE_CONCEPTS.every((concept, index) =>
        this.columns.every(({ key }) => matchesAmount(summary.nativeAmounts[concept]?.[key], this.rows[index][key]))
      )
    ) {
      return 'stale';
    }

    const rows = VAT_ROWS.map((definition): SummaryRow | null => {
      const { concept, label } = definition;
      const amounts = summary[concept];
      if (amounts?.status !== 'AVAILABLE' || this.columns.some(({ key }) => addExact(amounts[key]) === null)) {
        return null;
      }
      return {
        ...amounts,
        property: concept,
        label,
        isTotal: concept === 'total',
        vat: 'vat' in definition ? definition.vat : undefined
      };
    });
    if (rows.some((row) => row === null)) {
      return 'unavailable';
    }
    const replacementTotal = rows.at(-1);
    const nativeTotal = this.rows.at(-1);
    if (!this.columns.every(({ key }) => matchesAmount(replacementTotal[key], nativeTotal[key]))) {
      return 'stale';
    }
    if (
      !this.columns.every(({ key }) =>
        matchesAmount(addExact(...rows.slice(0, -1).map((row) => row[key])), replacementTotal[key])
      )
    ) {
      return 'unavailable';
    }
    this.vatDigits = breakdown.currencyDigits;
    this.rows = rows.filter(
      (row) => row.property !== 'otherPenalties' || this.columns.some(({ key }) => !isZero(row[key]))
    );
    return 'ready';
  }

  setLoanSummaryTableData(): void {
    this.columns = [
      { key: 'original', label: 'Original' },
      { key: 'paid', label: 'Paid' },
      { key: 'waived', label: 'Waived' },
      { key: 'writtenOff', label: 'Written Off' },
      { key: 'outstanding', label: 'Outstanding' },
      { key: 'overdue', label: 'Over Due' }
    ];
    if (this.hasChargeBack) {
      this.columns.splice(2, 0, { key: 'adjustment', label: 'Credit Adjustments' });
    }
    this.rows = [
      {
        property: 'Principal',
        original: this.summary.totalPrincipal,
        adjustment: this.summary.principalAdjustments || 0,
        paid: this.summary.principalPaid,
        waived: this.summary.principalWaived || 0,
        writtenOff: this.summary.principalWrittenOff,
        outstanding: this.summary.principalOutstanding,
        overdue: this.summary.principalOverdue
      },
      {
        property: 'Interest',
        original: this.summary.interestCharged,
        adjustment: 0,
        paid: this.summary.interestPaid,
        waived: this.summary.interestWaived,
        writtenOff: this.summary.interestWrittenOff,
        outstanding: this.summary.interestOutstanding,
        overdue: this.summary.interestOverdue
      },
      {
        property: 'Fees',
        original: this.summary.feeChargesCharged,
        adjustment: 0,
        paid: this.summary.feeChargesPaid,
        waived: this.summary.feeChargesWaived,
        writtenOff: this.summary.feeChargesWrittenOff,
        outstanding: this.summary.feeChargesOutstanding,
        overdue: this.summary.feeChargesOverdue
      },
      {
        property: 'Penalties',
        original: this.summary.penaltyChargesCharged,
        adjustment: 0,
        paid: this.summary.penaltyChargesPaid,
        waived: this.summary.penaltyChargesWaived,
        writtenOff: this.summary.penaltyChargesWrittenOff,
        outstanding: this.summary.penaltyChargesOutstanding,
        overdue: this.summary.penaltyChargesOverdue
      },
      {
        property: 'Total',
        isTotal: true,
        original: this.summary.totalExpectedRepayment,
        adjustment: this.summary.principalAdjustments || 0,
        paid: this.summary.totalRepayment,
        waived: this.summary.totalWaived,
        writtenOff: this.summary.totalWrittenOff,
        outstanding: this.summary.totalOutstanding,
        overdue: this.summary.totalOverdue
      }
    ];
  }

  get totalInterestRefund(): number {
    return Number(this.summary?.totalInterestRefund ?? 0);
  }

  get totalFeeRefund(): number {
    return Number(this.summary?.totalFeeRefund ?? 0);
  }

  get hasTotalInterestRefund(): boolean {
    return this.totalInterestRefund > 0;
  }

  get hasTotalFeeRefund(): boolean {
    return this.totalFeeRefund > 0;
  }

  get showRefundTotals(): boolean {
    return this.loanProductService.isLoanProduct && (this.hasTotalInterestRefund || this.hasTotalFeeRefund);
  }

  get showChargeAmortizationTotals(): boolean {
    return this.loanProductService.isLoanProduct && hasChargeAmortization({ summary: this.summary });
  }

  /** Digits shown for the fee income, as in the Charge Amortization tab. */
  get amountDigits(): string {
    const decimals = this.currency?.decimalPlaces ?? 2;
    return `1.${decimals}-${decimals}`;
  }

  setWorkingCapitalSummaryTableData(): void {
    this.columns = [
      { key: 'original', label: 'Original' },
      { key: 'paid', label: 'Paid' },
      { key: 'outstanding', label: 'Outstanding' }
    ];
    this.rows = [
      {
        property: 'Principal',
        original: this.summary.principal,
        paid: this.summary.principalPaid,
        outstanding: this.summary.principalOutstanding
      },
      {
        property: 'Discount',
        original: this.summary.totalDiscountFee || 0,
        paid: this.summary.realizedIncomeFromDiscountFee || 0,
        outstanding: this.summary.unrealizedIncomeFromDiscountFee || 0
      },
      {
        property: 'Discount Fee Adjustment',
        original: this.summary.totalDiscountFeeAdjustment || 0,
        paid: 0,
        outstanding: 0
      },
      {
        property: 'Fees',
        original: this.summary.fee || 0,
        paid: this.summary.feePaid || 0,
        outstanding: this.summary.feeOutstanding || 0
      },
      {
        property: 'Penalties',
        original: this.summary.penalty || 0,
        paid: this.summary.penaltyPaid || 0,
        outstanding: this.summary.penaltyOutstanding || 0
      },
      {
        property: 'Total',
        isTotal: true,
        original: this.summary.totalExpectedRepayment || 0,
        paid: this.summary.totalRepayment || 0,
        outstanding: this.summary.totalOutstanding || 0
      }
    ];
  }
}
