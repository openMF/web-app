/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnInit,
  Output
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, map, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { _ as extract, TranslateService } from '@ngx-translate/core';
import { downloadBlob } from 'app/core/utils/file-download.utils';
import { Dates } from 'app/core/utils/dates';
import {
  EditablePeriod,
  RepaymentSchedule,
  RepaymentSchedulePeriod,
  ScheduleChangeRecord,
  ScheduleDeleteRecord
} from 'app/loans/models/loan-account.model';
import { AccountMoneyPipe } from 'app/clients/clients-view/account-management/account-money.pipe';
import { LoansService } from 'app/loans/loans.service';
import {
  LoanScheduleVatBreakdown,
  LoanScheduleVatPeriod,
  matchScheduleVat,
  matchesOutsideCharges
} from 'app/loans/models/loan-schedule-vat.model';
import { addDecimal, decimalToString, toDecimal } from 'app/organization/base-teller/workspace/teller-decimal';
import { LoanStatus } from 'app/loans/models/loan-status.model';
import { Currency } from 'app/shared/models/general.model';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { SettingsService } from 'app/settings/settings.service';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { NgClass } from '@angular/common';
import { MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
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
} from '@angular/material/table';
import { MatTooltip } from '@angular/material/tooltip';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ScheduleColumn, scheduleTable } from './repayment-schedule-columns';

type VatLoadState = 'idle' | 'loading' | 'available' | 'partial' | 'unavailable' | 'forbidden';
type ScheduleAmount = number | string | null;

const vatStatusKeys: Partial<Record<VatLoadState, string>> = {
  loading: extract('repaymentSchedule.loadingVat'),
  partial: extract('repaymentSchedule.partialVat'),
  unavailable: extract('repaymentSchedule.vatUnavailable'),
  forbidden: extract('repaymentSchedule.vatForbidden')
};
const vatLegend = extract('repaymentSchedule.vatLegend');
const vatBasis = extract('repaymentSchedule.vatBasis');

type BreakdownState = 'unavailable' | 'notApplicable';

const breakdownMarkers: Record<BreakdownState, string> = { unavailable: '…', notApplicable: '—' };
const breakdownLabels: Record<BreakdownState, string> = {
  unavailable: extract('repaymentSchedule.unavailable'),
  notApplicable: extract('repaymentSchedule.notApplicable')
};

interface LoanScheduleData {
  id?: number;
  repaymentSchedule?: RepaymentSchedule;
  currency?: Currency;
  status?: LoanStatus;
}

@Component({
  selector: 'mifosx-repayment-schedule-tab',
  templateUrl: './repayment-schedule-tab.component.html',
  styleUrls: ['./repayment-schedule-tab.component.scss'],
  providers: [
    DateFormatPipe,
    AccountMoneyPipe
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatFooterCellDef,
    MatFooterCell,
    NgClass,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatFooterRowDef,
    MatFooterRow,
    MatIconButton,
    MatTooltip,
    AccountMoneyPipe,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RepaymentScheduleTabComponent implements OnInit, OnChanges {
  private route = inject(ActivatedRoute);
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private dialog = inject(MatDialog);
  private cdr = inject(ChangeDetectorRef);
  private exportDateFormat = inject(DateFormatPipe);
  private exactMoney = inject(AccountMoneyPipe);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /** Currency Code */
  @Input() currencyCode: string;
  /** Loan Repayment Schedule to be Edited */
  @Input() forEditing = false;
  /** Loan Repayment Schedule Details Data */
  @Input() repaymentScheduleDetails: RepaymentSchedule | null = null;
  private resolvedLoan?: LoanScheduleData;
  schedule: RepaymentSchedule | null = null;
  table = scheduleTable(null);
  isProjection = false;
  vatState: VatLoadState = 'idle';
  readonly vatStatusKeys = vatStatusKeys;
  private vatPeriods = new Map<RepaymentSchedulePeriod, LoanScheduleVatPeriod>();
  private vatTotals?: LoanScheduleVatBreakdown['totals'];
  scheduleCurrencyCode: string;
  currencyDigits: number;

  /** Columns to be displayed in editable schedule table. */
  displayedColumnsEdit: string[] = [
    'number',
    'date',
    'balanceOfLoan',
    'principalDue',
    'interest',
    'fees',
    'due',
    'actions'
  ];

  /** Emits the installment change so the editing parent can build the schedule variations payload. */
  @Output() editPeriod = new EventEmitter<ScheduleChangeRecord>();
  /** Emits the delete/restore toggle of an installment for `exceptions.deletedinstallments`. */
  @Output() deletePeriod = new EventEmitter<ScheduleDeleteRecord>();

  ngOnInit(): void {
    if (this.forEditing) {
      return;
    }
    this.route.parent?.data
      .pipe(
        switchMap((data) => {
          this.resolvedLoan = data['loanDetailsData'];
          this.updateSchedule();
          const loanId = this.resolvedLoan?.id;
          if (
            !loanId ||
            this.repaymentScheduleDetails ||
            !this.schedule?.periods?.length ||
            this.route.parent.snapshot?.queryParams?.['productType'] === LOAN_PRODUCT_TYPE.WORKING_CAPITAL
          ) {
            return of({ state: 'unavailable' as const, vat: null });
          }
          this.vatState = 'loading';
          this.cdr.markForCheck();
          return this.loansService.getRepaymentScheduleVat(loanId).pipe(
            map((vat) => ({ state: 'available' as const, vat })),
            catchError((error: unknown) => {
              const forbidden = error instanceof HttpErrorResponse && error.status === 403;
              return of({ state: forbidden ? ('forbidden' as const) : ('unavailable' as const), vat: null });
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ state, vat }) => {
        this.vatState = state;
        if (vat && this.schedule && !this.repaymentScheduleDetails) {
          this.applyVat(vat);
        } else if (state === 'available') {
          this.vatState = 'unavailable';
        }
        this.cdr.markForCheck();
      });
  }

  ngOnChanges(): void {
    if (!this.forEditing) {
      this.updateSchedule();
    }
  }

  private updateSchedule(): void {
    const loan = this.resolvedLoan;
    this.schedule = this.repaymentScheduleDetails ?? loan?.repaymentSchedule ?? null;
    this.table = scheduleTable(this.schedule);
    this.vatState = 'unavailable';
    this.vatPeriods = new Map();
    this.vatTotals = undefined;
    this.isProjection = Boolean(
      this.repaymentScheduleDetails || loan?.status?.pendingApproval || loan?.status?.waitingForDisbursal
    );
    const currency = this.schedule?.currency ?? loan?.currency;
    this.scheduleCurrencyCode = currency?.code ?? this.currencyCode;
    this.currencyDigits = currency?.decimalPlaces;
  }

  private applyVat(vat: LoanScheduleVatBreakdown): void {
    this.vatPeriods.clear();
    this.vatTotals = undefined;
    if (
      vat.loanId !== this.resolvedLoan?.id ||
      (this.scheduleCurrencyCode && vat.currencyCode !== this.scheduleCurrencyCode) ||
      !Array.isArray(vat.periods) ||
      !vat.periods.length
    ) {
      this.vatState = 'unavailable';
      return;
    }
    const { matched, complete } = matchScheduleVat(this.schedule.periods, vat.periods);
    if (!complete) {
      this.vatState = 'unavailable';
      return;
    }

    this.scheduleCurrencyCode ??= vat.currencyCode;
    this.currencyDigits ??= vat.currencyDigits;
    this.vatPeriods = matched;
    const outside = vat.totals?.outsideInstallments;
    const outsideMatches =
      outside?.status === 'NOT_APPLICABLE' || matchesOutsideCharges(this.schedule.periods, outside);
    this.vatTotals = vat.totals && { ...vat.totals, outsideInstallments: outsideMatches ? outside : undefined };
    this.vatState = vat.dataAvailability === 'COMPLETE' && this.vatTotals && outsideMatches ? 'available' : 'partial';
  }

  get hasVatBreakdown(): boolean {
    return this.vatPeriods.size > 0;
  }

  get outsideChargesAmount(): string {
    const outside = this.vatTotals?.outsideInstallments;
    return outside?.status === 'RECORDED' ? (outside.amount ?? null) : null;
  }

  get outsideChargesVat(): string {
    return this.vatTotals?.outsideInstallments?.vat ?? null;
  }

  amount(column: ScheduleColumn, installment?: RepaymentSchedulePeriod): ScheduleAmount {
    const category = (installment ? this.vatPeriods.get(installment) : this.vatTotals)?.[column.category];
    const isDisbursement = installment?.principalDisbursed != null && installment.period == null;
    const value = column.vat ? category?.vat : category?.amount;
    if (
      value != null &&
      (category.status !== 'UNAVAILABLE' || (column.category === 'ordinaryInterest' && !column.vat))
    ) {
      if (column.category === 'otherPenalties') {
        // Other penalties have one column. Preserve their gross amount, including recorded VAT.
        const net = toDecimal(value);
        const vat = toDecimal(category.vat);
        if (net && vat) {
          return decimalToString(addDecimal(net, vat));
        }
      } else {
        return value;
      }
    }
    if (
      category?.status === 'NOT_APPLICABLE' ||
      (column.category === 'lateInterest' && (this.isProjection || isDisbursement) && !category)
    ) {
      return breakdownMarkers.notApplicable;
    }
    if (column.vat || column.category === 'lateInterest') {
      return breakdownMarkers.unavailable;
    }
    if (column.category === 'otherPenalties') {
      const late = (installment ? this.vatPeriods.get(installment) : this.vatTotals)?.lateInterest;
      if (late?.amount != null) {
        return breakdownMarkers.unavailable;
      }
    }
    const native = installment ? installment[column.periodAmount] : this.schedule?.[column.totalAmount];
    return typeof native === 'number' ? native : null;
  }

  isExactMoney(amount: ScheduleAmount): amount is string {
    return typeof amount === 'string';
  }

  markerLabel(amount: ScheduleAmount): string | undefined {
    if (amount === breakdownMarkers.unavailable) return breakdownLabels.unavailable;
    if (amount === breakdownMarkers.notApplicable) return breakdownLabels.notApplicable;
    return undefined;
  }

  hasOrdinaryInterestBreakdown(installment: RepaymentSchedulePeriod): boolean {
    return this.vatPeriods.get(installment)?.ordinaryInterest?.amount != null;
  }

  projectedVatRate(installment: RepaymentSchedulePeriod): string | null {
    const ordinary = this.vatPeriods.get(installment)?.ordinaryInterest;
    return ordinary?.status === 'PROJECTED' ? (ordinary.vatRate ?? null) : null;
  }

  vatLabel(column: ScheduleColumn, installment?: RepaymentSchedulePeriod): string {
    const status = (installment ? this.vatPeriods.get(installment) : this.vatTotals)?.[column.category]?.status;
    if (status === 'PROJECTED') return extract('repaymentSchedule.projectedVat');
    if (status === 'RECORDED') return extract('repaymentSchedule.recordedVat');
    return '';
  }

  installmentStyle(installment: RepaymentSchedulePeriod): string {
    if (installment.complete) {
      return '';
    }
    if (installment.fromDate) {
      const businessDate = this.settingsService.businessDate;
      const fromDate = this.dateUtils.parseDate(installment.fromDate);
      const dueDate = this.dateUtils.parseDate(installment.dueDate);
      if (fromDate <= businessDate && businessDate < dueDate) {
        return 'schedule-current';
      }
      if (businessDate > dueDate) {
        return 'schedule-overdue';
      }
    }
    if (installment.isAdditional) {
      return 'schedule-additional';
    }
    return installment.downPaymentPeriod ? 'schedule-downpayment' : '';
  }

  installmentStatus(installment: RepaymentSchedulePeriod): string {
    if (installment.principalDisbursed != null && installment.period == null) {
      return extract('labels.catalogs.Disbursement');
    }
    if (installment.complete || installment.obligationsMetOnDate) {
      return extract('labels.inputs.Paid');
    }
    if (installment.totalPaidForPeriod > 0 && installment.totalOutstandingForPeriod > 0) {
      return extract('repaymentSchedule.partial');
    }
    return installment.period != null ? extract('repaymentSchedule.pending') : '';
  }

  exportToPDF(): void {
    const { title, note, headings, body, footer, columns, decimalPlaces } = this.exportData();
    const format = new Intl.NumberFormat(this.translate.currentLang || this.translate.defaultLang, {
      minimumFractionDigits: decimalPlaces,
      maximumFractionDigits: decimalPlaces
    });
    const formatRow = (values: ScheduleAmount[]) =>
      values.map((value, index) => {
        const column = columns[index];
        if (value == null) return '';
        if (typeof value === 'number') return column.periodAmount ? format.format(value) : String(value);
        return column.category && !this.markerLabel(value) && value !== ''
          ? this.exactMoney.transform(value, undefined, decimalPlaces)
          : value;
      });

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a3',
      compress: true,
      putOnlyUsedFonts: true
    });
    pdf.setFontSize(14);
    pdf.text(title, 8, 12);
    pdf.setFontSize(9);
    const noteLines: string[] = pdf.splitTextToSize(note, pdf.internal.pageSize.getWidth() - 16);
    pdf.text(noteLines, 8, 18);
    autoTable(pdf, {
      startY: 21 + noteLines.length * 4,
      margin: 8,
      head: headings,
      body: body.map(formatRow),
      foot: [formatRow(footer)],
      showHead: 'everyPage',
      showFoot: 'lastPage',
      rowPageBreak: 'avoid',
      styles: { fontSize: 8, cellPadding: 1.5 },
      columnStyles: Object.fromEntries(
        columns.map((column, index) => [
          index,
          { halign: column.periodAmount || column.category ? 'right' : 'left' }
        ])
      )
    });
    pdf.save(this.exportFilename('pdf'));
  }

  async exportToExcel(): Promise<void> {
    const { title, note, headings, body, footer, columns, decimalPlaces } = this.exportData();
    const filename = this.exportFilename('xlsx');
    const excel = await import('exceljs');
    const workbook = new (excel.Workbook ?? excel.default.Workbook)();
    const worksheet = workbook.addWorksheet('Schedule', { views: [{ state: 'frozen', ySplit: 5 }] });
    worksheet.addRow([title]);
    worksheet.addRow([note]);
    worksheet.mergeCells(1, 1, 1, columns.length);
    worksheet.mergeCells(2, 1, 2, columns.length);

    // Track occupied cells so the same header spans work in Excel and the PDF.
    const occupied: Set<number>[] = headings.map(() => new Set());
    headings.forEach((headers, rowIndex) => {
      const row = rowIndex + 3;
      let column = 1;
      for (const cell of headers) {
        while (occupied[rowIndex].has(column)) {
          column++;
        }
        const lastRow = row + cell.rowSpan - 1;
        const lastColumn = column + cell.colSpan - 1;
        if (cell.rowSpan > 1 || cell.colSpan > 1) {
          worksheet.mergeCells(row, column, lastRow, lastColumn);
        }
        worksheet.getCell(row, column).value = cell.content;
        for (let nextRow = rowIndex + 1; nextRow < rowIndex + cell.rowSpan; nextRow++) {
          for (let nextColumn = column; nextColumn <= lastColumn; nextColumn++) {
            occupied[nextRow].add(nextColumn);
          }
        }
        column = lastColumn + 1;
      }
      worksheet.getRow(row).font = { bold: true };
    });
    // Excel supports at most 15 significant digits in a numeric cell. Preserve larger amounts as text.
    const excelRow = (row: ScheduleAmount[]) =>
      row.map((value, index) =>
        columns[index].category &&
        typeof value === 'string' &&
        /^-?\d+(?:\.\d+)?$/.test(value) &&
        value.replace(/[.-]/g, '').replace(/^0+|0+$/g, '').length <= 15
          ? Number(value)
          : value
      );
    worksheet.addRows(body.map(excelRow));
    worksheet.addRow(excelRow(footer)).font = { bold: true };
    const moneyFormat = decimalPlaces ? `#,##0.${'0'.repeat(decimalPlaces)}` : '#,##0';
    for (const [
      index,
      column
    ] of columns.entries()) {
      const excelColumn = worksheet.getColumn(index + 1);
      excelColumn.width = column.id === 'paiddate' ? 25 : 17;
      if (column.periodAmount || column.category) {
        excelColumn.numFmt = moneyFormat;
      }
    }
    worksheet.eachRow((row) => {
      row.alignment = { vertical: 'middle', wrapText: true };
      row.height = 30;
    });
    const buffer = await workbook.xlsx.writeBuffer();
    downloadBlob(
      new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      filename
    );
  }

  private exportData() {
    const cell = (label: string, colSpan = 1, rowSpan = 1) => ({
      content: this.translate.instant(label) as string,
      colSpan,
      rowSpan
    });
    const { columns, groups, subgroups, subheader } = this.table;
    const headings = [
      groups.map((group) => cell(group.label, group.columns.length)),
      subheader.map((id) => {
        const group = subgroups.find((item) => item.id === id);
        return group
          ? cell(group.label, group.columns.length)
          : cell(columns.find((column) => column.id === id).label, 1, 2);
      }),
      columns.filter((column) => column.groupLabel).map((column) => cell(column.label))
    ];
    const dateFormat = this.exportDateFormat;
    const body = (this.schedule?.periods ?? []).map((period) =>
      columns.map((column) => {
        switch (column.id) {
          case 'number':
            return period.period ?? '';
          case 'days':
            return period.daysInPeriod ?? '';
          case 'date':
            return dateFormat.transform(period.dueDate) as string;
          case 'paiddate': {
            const status = this.installmentStatus(period);
            return [
              dateFormat.transform(period.obligationsMetOnDate),
              status && this.translate.instant(status)
            ]
              .filter(Boolean)
              .join('\n');
          }
          default:
            return this.amount(column, period) ?? '';
        }
      })
    );
    const footer = columns.map((column) => {
      if (column.id === 'date') {
        return this.translate.instant(extract('labels.inputs.Total')) as string;
      }
      return this.amount(column) ?? '';
    });
    const title = [
      this.translate.instant(extract('labels.inputs.Repayment Schedule')),
      this.scheduleCurrencyCode
    ]
      .filter(Boolean)
      .join(' · ');
    const exportVatState = this.vatState === 'loading' ? 'unavailable' : this.vatState;
    return {
      title,
      note: [
        this.translate.instant(vatLegend),
        this.hasVatBreakdown && this.translate.instant(vatBasis),
        vatStatusKeys[exportVatState] && this.translate.instant(vatStatusKeys[exportVatState]),
        this.outsideChargesAmount != null &&
          this.outsideChargesVat != null &&
          this.translate.instant(extract('repaymentSchedule.outsideCharges'), {
            amount: this.exactMoney.transform(
              this.outsideChargesAmount,
              this.scheduleCurrencyCode,
              this.currencyDigits
            ),
            vat: this.exactMoney.transform(this.outsideChargesVat, this.scheduleCurrencyCode, this.currencyDigits)
          })
      ]
        .filter(Boolean)
        .join(' '),
      headings,
      body,
      footer,
      columns,
      decimalPlaces: this.currencyDigits ?? Number(this.settingsService.decimals)
    };
  }

  private exportFilename(extension: string): string {
    const businessDate = this.dateUtils.formatDate(this.settingsService.businessDate, Dates.DEFAULT_DATEFORMAT);
    return `repaymentschedule-${businessDate}.${extension}`;
  }

  editInstallment(period: RepaymentSchedulePeriod): void {
    const periods = this.repaymentScheduleDetails?.periods;
    if (!period.period || !periods) {
      return;
    }
    const editable = period as EditablePeriod;
    if (editable.deleted) {
      return;
    }
    // The variations API identifies installments by their unmodified due date,
    // so keep the original values across repeated edits of the same row.
    editable.originalDueDate ??= this.dateUtils.formatDate(period.dueDate, this.settingsService.dateFormat);
    editable.originalTotalDueForPeriod ??= period.totalDueForPeriod;
    editable.originalDueDateValue ??= period.dueDate;

    // Fineract requires distinct, ascending due dates, so bound the picker between neighbors.
    const index = periods.indexOf(period);
    const previousPeriod = index > 0 ? periods[index - 1] : null;
    const nextPeriod = index >= 0 && index < periods.length - 1 ? periods[index + 1] : null;
    const minDate = previousPeriod ? this.shiftDays(this.dateUtils.parseDate(previousPeriod.dueDate), 1) : undefined;
    const maxDate = nextPeriod
      ? this.shiftDays(this.dateUtils.parseDate(nextPeriod.dueDate), -1)
      : this.shiftDays(this.dateUtils.parseDate(period.dueDate), 366);

    const formfields: FormfieldBase[] = [
      new DatepickerBase({
        controlName: 'dueDate',
        label: 'Due Date',
        value: this.dateUtils.parseDate(period.dueDate),
        type: 'date',
        required: true,
        minDate: minDate,
        maxDate: maxDate
      }),
      new InputBase({
        controlName: 'installmentAmount',
        label: 'Installment Amount',
        value: period.totalDueForPeriod,
        type: 'number',
        required: true
      })
    ];

    const data = {
      title: `Period ${period.period} - ${editable.originalDueDate}`,
      formfields: formfields
    };
    const editDialogRef = this.dialog.open(FormDialogComponent, { data, width: '50rem' });
    editDialogRef
      .afterClosed()
      .subscribe((response: { data?: { value?: { dueDate?: Date; installmentAmount?: number } } }) => {
        const value = response?.data?.value;
        if (!value) {
          return;
        }
        const amount = Number(value.installmentAmount);
        if (Number.isFinite(amount) && amount > 0) {
          period.totalDueForPeriod = amount;
        }
        if (value.dueDate instanceof Date) {
          period.dueDate = [
            value.dueDate.getFullYear(),
            value.dueDate.getMonth() + 1,
            value.dueDate.getDate()
          ];
        }

        const displayDueDate = this.dateUtils.formatDate(period.dueDate, this.settingsService.dateFormat);
        const change: ScheduleChangeRecord = { dueDate: editable.originalDueDate };
        if (period.totalDueForPeriod !== editable.originalTotalDueForPeriod) {
          change.installmentAmount = period.totalDueForPeriod;
        }
        if (displayDueDate !== editable.originalDueDate) {
          change.modifiedDueDate = displayDueDate;
        }
        editable.changed = change.installmentAmount !== undefined;
        editable.dueDateChanged = change.modifiedDueDate !== undefined;
        this.editPeriod.emit(change);
        // Dialog close happens outside this component's template events, so OnPush needs an explicit mark.
        this.cdr.markForCheck();
      });
  }

  private shiftDays(date: Date, days: number): Date {
    const shifted = new Date(date);
    shifted.setDate(shifted.getDate() + days);
    return shifted;
  }

  /**
   * Marks an installment for deletion (or restores it). Deleting reverts any
   * pending row edit first so a due date never appears in both the
   * `modifiedinstallments` and `deletedinstallments` variation arrays.
   */
  toggleDeleteInstallment(period: RepaymentSchedulePeriod): void {
    if (!period.period) {
      return;
    }
    const editable = period as EditablePeriod;
    editable.originalDueDate ??= this.dateUtils.formatDate(period.dueDate, this.settingsService.dateFormat);
    editable.originalTotalDueForPeriod ??= period.totalDueForPeriod;
    editable.originalDueDateValue ??= period.dueDate;

    if (!editable.deleted) {
      period.totalDueForPeriod = editable.originalTotalDueForPeriod;
      period.dueDate = editable.originalDueDateValue;
      editable.changed = false;
      editable.dueDateChanged = false;
    }
    editable.deleted = !editable.deleted;
    this.deletePeriod.emit({ dueDate: editable.originalDueDate, deleted: editable.deleted });
    this.cdr.markForCheck();
  }

  /** Totals of the editable schedule, excluding installments marked for deletion. */
  editTotals(): { principal: number; interest: number; fees: number; due: number } {
    const totals = { principal: 0, interest: 0, fees: 0, due: 0 };
    (this.repaymentScheduleDetails?.periods ?? []).forEach((period) => {
      if (!period.period || (period as EditablePeriod).deleted) {
        return;
      }
      totals.principal += period.principalDue || 0;
      totals.interest += period.interestOriginalDue || 0;
      totals.fees += period.feeChargesDue || 0;
      totals.due += period.totalDueForPeriod || 0;
    });
    return totals;
  }

  /** True when the principal spread across the remaining installments covers the loan amount. */
  principalCoversLoan(): boolean {
    return Math.abs(this.editTotals().principal - (this.repaymentScheduleDetails?.totalPrincipalExpected ?? 0)) < 0.005;
  }
}
