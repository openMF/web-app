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
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormControl, Validators } from '@angular/forms';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import {
  MatTableDataSource,
  MatTable,
  MatColumnDef,
  MatCellDef,
  MatCell,
  MatHeaderCellDef,
  MatHeaderCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { MatDialog } from '@angular/material/dialog';
import { SettingsService } from 'app/settings/settings.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import {
  WorkingCapitalUndoChargeOffDialogComponent,
  WorkingCapitalUndoChargeOffDialogResult,
  buildWorkingCapitalUndoChargeOffPayload
} from '../working-capital/loan-account-actions/undo-charge-off-dialog/undo-charge-off-dialog.component';
import { TranslateService } from '@ngx-translate/core';
import { resolveRecoveryPaymentErrorMessage } from '../working-capital/recovery-payment-error.helper';
import { LoanTransaction } from 'app/products/loan-products/models/loan-account.model';
import { LoanTransactionType } from 'app/loans/models/loan-transaction-type.model';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { NgClass } from '@angular/common';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ExternalIdentifierComponent } from '../../../shared/external-identifier/external-identifier.component';
import { MatMenuTrigger, MatMenu, MatMenuItem } from '@angular/material/menu';
import { MatIcon } from '@angular/material/icon';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProductBaseComponent } from 'app/products/loan-products/common/loan-product-base.component';
import { isAccrualKindTransaction, isDiscountFeeKindTransaction } from '../loan-transaction-type.helper';
import {
  adjustmentReopensLoan,
  canAdjustLoanTransaction,
  canAdjustWorkingCapitalDiscountFee,
  canAdjustWorkingCapitalTransaction,
  canAdjustWorkingCapitalTransactionByDelta,
  canReverseLoanTransaction,
  canUndoLoanAccountTransfer,
  isAccountTransferTransaction,
  loanAllowsReversal,
  WORKING_CAPITAL_ADJUST_BY_DELTA_PERMISSION,
  WORKING_CAPITAL_ADJUST_PERMISSION,
  WORKING_CAPITAL_UNDO_PERMISSION,
  WORKING_CAPITAL_UNDO_WRITE_OFF_PERMISSION
} from '../loan-transaction-adjust.helper';
import {
  appendReversalFields,
  buildReversalDialogConfig,
  REOPEN_LOAN_WARNING_KEY
} from '../loan-transaction-reversal.helper';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';

@Component({
  selector: 'mifosx-transactions-tab',
  templateUrl: './transactions-tab.component.html',
  styleUrls: ['./transactions-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatSlideToggle,
    MatTable,
    MatSort,
    MatColumnDef,
    MatCellDef,
    MatCell,
    NgClass,
    ExternalIdentifierComponent,
    MatMenuTrigger,
    MatIcon,
    MatMenu,
    MatMenuItem,
    FaIconComponent,
    MatHeaderCellDef,
    MatHeaderCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionsTabComponent extends LoanProductBaseComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private dialog = inject(MatDialog);
  private loansService = inject(LoansService);
  private translateService = inject(TranslateService);
  private settingsService = inject(SettingsService);
  private alertService = inject(AlertService);
  private pendingApproval = inject(PendingApprovalService);
  private accountTransfersService = inject(AccountTransfersService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Loan Details Data */
  transactionsData: LoanTransaction[] = [];
  loanDetailsData: any;
  /** Form control to handle accural parameter */
  hideAccrualsParam: FormControl<boolean>;
  hideReversedParam: FormControl<boolean>;
  /** Stores the status of the loan account */
  status: string;
  /** Columns to be displayed in original schedule table. */
  displayedColumns: string[] = [];
  groupHeaderColumns: string[] = [];
  breakdownColspan = 0;

  dataSource: MatTableDataSource<any>;
  totalTransactions = 0;
  totalPages = 0;
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  loanId: number;
  /**
   * Retrieves the loans with associations data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    super();
    this.loanId = this.route.parent.parent.snapshot.params['loanId'];
    this.route.parent.parent.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { loanDetailsData: any }) => {
        this.loanDetailsData = data.loanDetailsData;
        this.status = data.loanDetailsData.status.value;
      });
    if (this.loanProductService.isWorkingCapital) {
      this.loanDetailsData.transactions = [];
      this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { loanTransactionData: any }) => {
        this.loanDetailsData.transactions = data.loanTransactionData.content ?? [];
        this.totalTransactions = data.loanTransactionData.totalElements ?? 0;
        this.totalPages = data.loanTransactionData.totalPages ?? 0;
        this.cdr.markForCheck();
      });
    }
  }

  ngOnInit() {
    if (this.loanProductService.isLoanProduct) {
      this.displayedColumns = [
        'row',
        'id',
        'externalId',
        'date',
        'transactionType',
        'amount',
        'principal',
        'interest',
        'fee',
        'penalties',
        'loanBalance',
        'actions'
      ];
      this.breakdownColspan = 5; // amount, principal, interest, fee, penalties
      this.groupHeaderColumns = [
        'group-row',
        'group-id',
        'group-externalId',
        'group-date',
        'group-transactionType',
        'group-breakdown',
        'group-loanBalance',
        'group-actions'
      ];
    } else {
      this.displayedColumns = [
        'row',
        'id',
        'externalId',
        'date',
        'transactionType',
        'amount',
        'principal',
        'fee',
        'penalties',
        'actions'
      ];
      this.breakdownColspan = 4; // amount, principal, fee, penalties
      this.groupHeaderColumns = [
        'group-row',
        'group-id',
        'group-externalId',
        'group-date',
        'group-transactionType',
        'group-breakdown',
        'group-actions'
      ];
    }
    this.transactionsData = this.loanDetailsData.transactions;
    this.hideAccrualsParam = new FormControl<boolean>(true, { nonNullable: true });
    this.hideReversedParam = new FormControl<boolean>(false, { nonNullable: true });
    this.setLoanTransactions();
    if (this.loanProductService.isWorkingCapital) {
      this.paginator.length = this.totalTransactions;
      this.paginator.page.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
        this.loadWorkingCapitalTransactions(event.pageIndex, event.pageSize);
      });
    }
  }

  setLoanTransactions() {
    this.transactionsData.forEach((element: any) => {
      if (!(element.date instanceof Date)) {
        // Working Capital sends the date as transactionDate. Without the fallback
        // parseDate would receive undefined, which moment resolves to today.
        const rawDate = element.date ?? element.transactionDate;
        element.date = rawDate ? this.dateUtils.parseDate(rawDate) : null;
      }
    });
    this.onFilterChange();
  }

  /**
   * Checks Status of the loan account
   */
  checkStatus() {
    if (
      this.status === 'Active' ||
      this.status === 'Closed (obligations met)' ||
      this.status === 'Overpaid' ||
      this.status === 'Closed (rescheduled)' ||
      this.status === 'Closed (written off)'
    ) {
      return true;
    }
    return false;
  }

  onFilterChange() {
    const filtersAvailable = this.checkStatus();
    this.filterTransactions(
      filtersAvailable && this.hideReversedParam.value,
      filtersAvailable && this.hideAccrualsParam.value
    );
  }

  filterTransactions(hideReversed: boolean, hideAccrual: boolean): void {
    let transactions: LoanTransaction[] = this.transactionsData;

    if (hideAccrual || hideReversed) {
      transactions = this.transactionsData.filter((t: LoanTransaction) => {
        return !(hideReversed && (t.manuallyReversed || t.reversed)) && !(hideAccrual && this.isAccrualKindOf(t.type));
      });
    }
    this.dataSource = new MatTableDataSource(transactions);
    if (this.loanProductService.isLoanProduct) {
      this.dataSource.paginator = this.paginator;
    }
    this.dataSource.sort = this.sort;
  }

  applyFilter(filterValue: string = '') {
    this.dataSource.filter = filterValue.trim().toLowerCase();
  }

  removeItem(arr: any, item: any) {
    return arr.filter((f: any) => f !== item);
  }

  /**
   * Opens the clicked row: the account transfer when the transaction is one side
   * of a transfer, otherwise the transaction itself.
   * @param transaction Transaction of the row
   */
  openTransaction(transaction: LoanTransaction): void {
    if (this.isAccountTransfer(transaction)) {
      this.viewAccountTransfer(transaction);
      return;
    }
    this.showTransactions(transaction);
  }

  /** True when the transaction is one side of an account transfer. */
  isAccountTransfer(transaction: LoanTransaction): boolean {
    return isAccountTransferTransaction(transaction);
  }

  /**
   * Opens the account transfer the transaction belongs to.
   * @param transaction Transaction of the row
   */
  viewAccountTransfer(transaction: LoanTransaction): void {
    this.router.navigate(
      [
        '../transfer-funds',
        'account-transfers',
        transaction.transfer.id
      ],
      { relativeTo: this.route }
    );
  }

  /**
   * True when the row offers Undo Account Transfer: the transaction belongs to a
   * transfer that is still in effect and is not a disbursement to savings, which
   * the backend refuses to undo.
   * @param transaction Transaction of the row
   */
  allowUndoAccountTransfer(transaction: LoanTransaction): boolean {
    return canUndoLoanAccountTransfer(transaction);
  }

  /**
   * Undoes the whole account transfer the transaction belongs to, which reverses
   * both the loan and the other account's side.
   * @param transaction Transaction of the row
   * @param $event Mouse Event
   */
  undoAccountTransfer(transaction: LoanTransaction, $event: MouseEvent): void {
    $event.stopPropagation();
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: this.translateService.instant('labels.heading.undo_account_transfer'),
          dialogContext: this.translateService.instant('labels.dialogContext.undo_account_transfer')
        }
      })
      .afterClosed()
      .subscribe((response: { confirm?: boolean }) => {
        if (!response?.confirm) {
          return;
        }
        this.accountTransfersService
          .undoAccountTransfer(transaction.transfer.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (commandResponse: unknown) => {
              if (this.pendingApproval.handle(commandResponse)) {
                return;
              }
              this.reload();
            },
            // ErrorHandlerInterceptor already alerts the user about the failed request.
            error: () => {}
          });
      });
  }

  /**
   * Show Transactions Details
   * @param transactionsData Transactions Data
   */
  showTransactions(transactionsData: LoanTransaction) {
    if (this.showTransaction(transactionsData)) {
      this.router.navigate([transactionsData.id], {
        queryParams: {
          productType: this.loanProductService.productType.value
        },
        relativeTo: this.route
      });
    }
  }

  /**
   * Show Transaction Details
   * @param transactionsData Transaction Data
   * DISBURSEMENT:1
   * REPAYMENT:2
   * WAIVE_INTEREST:4
   * WAIVE_CHARGES:9
   * ACCRUAL:10
   * REFUND:16
   * CHARGE_PAYMENT:17
   * REFUND_FOR_ACTIVE_LOAN:18
   * INCOME_POSTING: 19
   * CREDIT_BALANCE_REFUND:20
   * MERCHANT_ISSUED_REFUND:21
   * PAYOUT_REFUND:22
   * GOODWILL_CREDIT:23
   * CHARGE_REFUND:24
   * CHARGEBACK:25
   * CHARGE_ADJUSTMENT:26
   * CHARGE_OFF:27
   * DOWN_PAYMENT:28
   * REAGE:29
   * REAMORTIZE:30
   * INTEREST REFUND:33
   * CAPITALIZED INCOME:35
   * CAPITALIZED_INCOME_AMORTIZATION:36
   * CAPITALIZED INCOME ADJUSTMENT:37
   * CONTRACT_TERMINATION:38
   * BUY_DOWN_FEE:40
   * BUY_DOWN_FEE_ADJUSTMENT:41
   * BUY_DOWN_FEE_AMORTIZATION:42
   * DISCOUNT_FEE:44
   * DISCOUNT_FEE_AMORTIZATION:45
   * DISCOUNT_FEE_ADJUSTMENT:46
   * DISCOUNT_FEE_AMORTIZATION_ADJUSTMENT:47
   * FEE REFUND:49
   * DEFERRED_CHARGE:50
   * DEFERRED_CHARGE_AMORTIZATION:51
   * DEFERRED_CHARGE_AMORTIZATION_ADJUSTMENT:52
   */
  showTransaction(transactionsData: LoanTransaction): boolean {
    return [
      1,
      2,
      4,
      9,
      18,
      20,
      21,
      22,
      23,
      26,
      27,
      28,
      29,
      30,
      31,
      32,
      33,
      35,
      36,
      37,
      38,
      40,
      41,
      42,
      44,
      45,
      46,
      47,
      49,
      50,
      51,
      52
    ].includes(transactionsData.type.id);
  }

  allowUndoTransaction(transaction: LoanTransaction): boolean {
    const alreadyReversed = transaction.manuallyReversed || transaction.reversed;
    // One side of an account transfer is undone with the whole transfer.
    if (alreadyReversed || this.hasChargebackRelation(transaction) || this.isAccountTransfer(transaction)) {
      return false;
    }
    // Working Capital keeps its own reversal rules, matched by code as well
    // because it does not always send the type flags. The Term Loan branch is
    // the adjust command's own gate plus write-off, which has its own undo
    // command wired in `undoTransaction()`; charge-off, re-age, re-amortize and
    // contract termination are undone from their own entries.
    return this.loanProductService.isWorkingCapital
      ? !(
          transaction.type.disbursement ||
          this.isChargeOff(transaction.type) ||
          this.isReAgoeOrReAmortize(transaction.type) ||
          transaction.type.interestRefund ||
          this.isDiscountFee(transaction.type) ||
          transaction.type.contractTermination
        )
      : (canReverseLoanTransaction(transaction.type, alreadyReversed) &&
          loanAllowsReversal(transaction.type, this.loanDetailsData?.loanScheduleType)) ||
          this.isWriteOff(transaction.type);
  }

  /**
   * True when the transaction can be re-submitted with a new date, amount and
   * payment details. Each product has its own adjust command with its own gate.
   * @param transaction Transaction of the row
   */
  allowAdjustTransaction(transaction: LoanTransaction): boolean {
    const alreadyReversed = transaction.manuallyReversed || transaction.reversed;
    if (this.isAccountTransfer(transaction)) {
      return false;
    }
    return this.loanProductService.isWorkingCapital
      ? canAdjustWorkingCapitalTransaction(transaction.type, alreadyReversed)
      : !this.hasChargebackRelation(transaction) && canAdjustLoanTransaction(transaction.type, alreadyReversed);
  }

  /**
   * True when the row offers the Working Capital Discount Fee Adjustment, a
   * command of its own that draws the remaining discount pool down rather than
   * reversing and re-creating the transaction the way `adjust` does. An
   * exhausted pool leaves nothing to draw down, so the entry disappears with it.
   * @param transaction Transaction of the row
   */
  allowDiscountFeeAdjustment(transaction: LoanTransaction): boolean {
    return (
      this.loanProductService.isWorkingCapital &&
      Number(this.loanDetailsData?.discountFee ?? 0) > 0 &&
      canAdjustWorkingCapitalDiscountFee(
        transaction.type,
        transaction.manuallyReversed || transaction.reversed,
        this.loanDetailsData?.status
      )
    );
  }

  /**
   * Opens the discount fee adjustment form for the transaction of the row.
   * @param transaction Transaction of the row
   * @param $event Mouse Event
   */
  discountFeeAdjustment(transaction: LoanTransaction, $event: MouseEvent): void {
    $event.stopPropagation();
    this.router.navigate(
      [
        transaction.id,
        'discount-fee-adjustment'
      ],
      {
        queryParams: {
          productType: this.loanProductService.productType.value
        },
        relativeTo: this.route
      }
    );
  }

  /** Permission of the adjust command the row posts, which differs per product. */
  get adjustPermission(): string {
    return this.loanProductService.isWorkingCapital ? WORKING_CAPITAL_ADJUST_PERMISSION : 'ADJUST_LOAN';
  }

  /**
   * Permission of the command `undoTransaction()` posts for the row.
   * @param transaction Transaction of the row
   */
  undoPermission(transaction: LoanTransaction): string {
    if (!this.loanProductService.isWorkingCapital) {
      return 'ADJUST_LOAN';
    }
    return this.isWriteOff(transaction.type)
      ? WORKING_CAPITAL_UNDO_WRITE_OFF_PERMISSION
      : WORKING_CAPITAL_UNDO_PERMISSION;
  }

  /** Permission of the Working Capital delta based adjustment, gated apart from Adjust. */
  readonly adjustByDeltaPermission = WORKING_CAPITAL_ADJUST_BY_DELTA_PERMISSION;

  /**
   * True when the row offers the Working Capital adjustment by difference, a
   * command of its own on the same endpoint: the amount sent is the signed
   * difference and the backend works out the corrected total.
   * @param transaction Transaction of the row
   */
  allowAdjustByDeltaTransaction(transaction: LoanTransaction): boolean {
    return (
      this.loanProductService.isWorkingCapital &&
      !this.isAccountTransfer(transaction) &&
      canAdjustWorkingCapitalTransactionByDelta(transaction.type, transaction.manuallyReversed || transaction.reversed)
    );
  }

  /**
   * The backend rejects both reversing and adjusting a transaction that is
   * linked to a chargeback.
   * @param transaction Transaction of the row
   */
  private hasChargebackRelation(transaction: LoanTransaction): boolean {
    return !!transaction.transactionRelations?.some((relation: any) => relation.relationType === 'CHARGEBACK');
  }

  /**
   * Opens the adjust form for the transaction of the row.
   * @param transaction Transaction of the row
   * @param $event Mouse Event
   */
  adjustTransaction(transaction: LoanTransaction, $event: MouseEvent): void {
    this.openAdjustForm(transaction, $event, 'edit');
  }

  /**
   * Opens the adjust form in its delta based mode for the transaction of the row.
   * @param transaction Transaction of the row
   * @param $event Mouse Event
   */
  adjustTransactionByDelta(transaction: LoanTransaction, $event: MouseEvent): void {
    this.openAdjustForm(transaction, $event, 'adjust-by-delta');
  }

  /**
   * Navigates to one of the adjust form routes of the transaction, carrying the
   * product type the resolvers read.
   * @param transaction Transaction of the row
   * @param $event Mouse Event
   * @param path Route of the form below the transaction
   */
  private openAdjustForm(transaction: LoanTransaction, $event: MouseEvent, path: string): void {
    $event.stopPropagation();
    this.router.navigate(
      [
        transaction.id,
        path
      ],
      {
        queryParams: {
          productType: this.loanProductService.productType.value
        },
        relativeTo: this.route
      }
    );
  }

  loanTransactionBadgeClass(transaction: LoanTransaction): string {
    if (transaction.manuallyReversed || transaction.reversed) return 'badge-reversed';
    if (this.isAccrualKindOf(transaction.type)) return 'badge-accrual';
    if (transaction.type.disbursement) return 'badge-disbursement';
    if (this.isDownPayment(transaction.type)) return 'badge-downpayment';
    if (this.isChargeOff(transaction.type)) return 'badge-chargeoff';
    if (this.isReAge(transaction.type)) return 'badge-reage';
    if (this.isReAmortize(transaction.type)) return 'badge-reamortize';
    if (isDiscountFeeKindTransaction(transaction.type)) return 'badge-discount';
    if (this.isRecoveryRepayment(transaction.type)) return 'badge-recovery';
    if (transaction.transactionRelations?.length > 0) return 'badge-linked';
    return 'badge-repayment';
  }

  loanTransactionColor(transaction: LoanTransaction): string {
    if (transaction.manuallyReversed || transaction.reversed) {
      return 'strike';
    }
    if (this.isAccrualKindOf(transaction.type)) {
      return 'accrual';
    }
    if (this.isChargeOff(transaction.type)) {
      return 'chargeoff';
    }
    if (this.isDownPayment(transaction.type)) {
      return 'down-payment';
    }
    if (this.isReAge(transaction.type)) {
      return 'reage';
    }
    if (this.isReAmortize(transaction.type)) {
      return 'reamortize';
    }
    if (this.isRecoveryRepayment(transaction.type)) {
      return 'recovery';
    }
    if (transaction.transactionRelations && transaction.transactionRelations.length > 0) {
      return 'linked';
    }
    return '';
  }

  loanTransactionBorderClass(transaction: LoanTransaction): string {
    if (transaction.manuallyReversed || transaction.reversed) {
      return 'row-reversed';
    }
    if (this.isAccrualKindOf(transaction.type)) {
      return 'row-accrual';
    }
    if (transaction.type.disbursement) {
      return 'row-disbursement';
    }
    if (this.isDownPayment(transaction.type)) {
      return 'row-down-payment';
    }
    if (this.isChargeOff(transaction.type)) {
      return 'row-chargeoff';
    }
    if (this.isReAge(transaction.type)) {
      return 'row-reage';
    }
    if (this.isReAmortize(transaction.type)) {
      return 'row-reamortize';
    }
    if (isDiscountFeeKindTransaction(transaction.type)) {
      return 'row-discount';
    }
    if (this.isRecoveryRepayment(transaction.type)) {
      return 'row-recovery';
    }
    if (transaction.transactionRelations && transaction.transactionRelations.length > 0) {
      return 'row-linked';
    }
    return 'row-repayment';
  }

  /**
   * Stops the propagation to view pages.
   * @param $event Mouse Event
   */
  routeEdit($event: MouseEvent) {
    $event.stopPropagation();
  }

  /**
   * Stops the propagation to view pages.
   * @param $event Mouse Event
   */
  undoTransaction(transaction: LoanTransaction, $event: MouseEvent) {
    $event.stopPropagation();
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const loanId = this.route.parent.parent.snapshot.params['loanId'];
    const isLoanProduct = this.loanProductService.isLoanProduct;
    // Write-off has its own command and Working Capital its own rules; every
    // other Term Loan reversal goes through the adjust command with a note.
    if (isLoanProduct && !this.isWriteOff(transaction.type)) {
      this.reverseTermLoanTransaction(loanId, transaction);
      return;
    }
    let command = 'undo';
    let operationDate = this.dateUtils.parseDate(transaction.date);
    let payload: any = {};
    // Working capital loan undo only accepts locale/dateFormat/note/reversalExternalId;
    // transactionDate/transactionAmount are required only by the generic loan adjust endpoint.
    const undoPayload = isLoanProduct
      ? {
          transactionDate: this.dateUtils.formatDate(
            operationDate && this.dateUtils.parseDate(operationDate),
            dateFormat
          ),
          transactionAmount: 0,
          dateFormat,
          locale
        }
      : { dateFormat, locale };
    if (this.isWriteOff(transaction.type)) {
      command = 'undowriteoff';
      payload = undoPayload;
    } else {
      payload = undoPayload;
    }

    const undoTransactionAccountDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Undo Transaction'),
        dialogContext:
          this.translateService.instant('labels.dialogContext.Are you sure you want undo the transaction type') +
          ' ' +
          `${transaction.type.value}` +
          ' ' +
          this.translateService.instant('labels.dialogContext.with id') +
          ' ' +
          `${transaction.id}`
      }
    });
    undoTransactionAccountDialogRef.afterClosed().subscribe((response: { confirm: any }) => {
      if (response?.confirm) {
        let transactionId = transaction.id;
        if (command === 'undowriteoff' || this.isWriteOff(transaction.type)) {
          transactionId = null;
        }
        if (this.loanProductService.isLoanProduct) {
          this.loansService
            .executeLoansAccountTransactionsCommand(loanId, command, payload, transactionId)
            .subscribe((commandResponse: unknown) => {
              if (this.pendingApproval.handle(commandResponse)) {
                return;
              }
              transaction.manuallyReversed = true;
              this.reload();
            });
        } else {
          this.loansService.applyWorkingCapitalLoanActionCommand(loanId, payload, command, transactionId).subscribe({
            next: (commandResponse: unknown) => {
              if (this.pendingApproval.handle(commandResponse)) {
                return;
              }
              transaction.reversed = true;
              this.reload();
            },
            error: (error: unknown) => this.reportWorkingCapitalUndoError(error)
          });
        }
      }
    });
  }

  /**
   * Reverses a Term Loan transaction through the adjust command. A zero amount
   * means reverse only: the original transaction is reversed and no replacement
   * is created.
   * @param loanId Loan id
   * @param transaction Transaction of the row
   */
  private reverseTermLoanTransaction(loanId: string, transaction: LoanTransaction): void {
    const dateFormat = this.settingsService.dateFormat;
    this.dialog
      .open(
        FormDialogComponent,
        buildReversalDialogConfig(
          this.translateService,
          'labels.heading.Reverse Transaction',
          'labels.buttons.Reverse',
          adjustmentReopensLoan(this.loanDetailsData?.status) ? REOPEN_LOAN_WARNING_KEY : undefined
        )
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        if (!response?.data) {
          return;
        }
        const operationDate = this.dateUtils.parseDate(transaction.date);
        const payload: { [key: string]: any } = {
          transactionDate: this.dateUtils.formatDate(
            operationDate && this.dateUtils.parseDate(operationDate),
            dateFormat
          ),
          transactionAmount: 0,
          dateFormat,
          locale: this.settingsService.language.code
        };
        appendReversalFields(payload, response.data.value);
        this.loansService
          .executeLoansAccountTransactionsCommand(loanId, 'adjust', payload, transaction.id)
          .subscribe((commandResponse: unknown) => {
            if (this.pendingApproval.handle(commandResponse)) {
              return;
            }
            transaction.manuallyReversed = true;
            this.reload();
          });
      });
  }

  /**
   * The adjust command reverses the transaction; the dedicated commands undo a
   * loan level action, so the menu entry names them differently.
   * @param transaction Transaction of the row
   */
  undoLabelKey(transaction: LoanTransaction): string {
    return this.loanProductService.isWorkingCapital || this.isWriteOff(transaction.type)
      ? 'tooltips.Undo Transaction'
      : 'labels.buttons.Reverse';
  }

  /** Working Capital charge-off transactions expose a dedicated undo action in the row menu. */
  allowUndoChargeOff(transaction: LoanTransaction): boolean {
    return (
      this.loanProductService.isWorkingCapital &&
      this.isChargeOff(transaction.type) &&
      !transaction.manuallyReversed &&
      !transaction.reversed
    );
  }

  /**
   * Undoes a Working Capital charge-off from the transactions tab.
   * Uses the same dialog and command as the account header action so both
   * entry points stay in sync.
   * @param transaction Charge-off transaction
   * @param $event Mouse Event
   */
  undoChargeOffTransaction(transaction: LoanTransaction, $event: MouseEvent): void {
    $event.stopPropagation();
    const loanId = String(this.loanId);
    this.dialog
      .open<WorkingCapitalUndoChargeOffDialogComponent, unknown, WorkingCapitalUndoChargeOffDialogResult>(
        WorkingCapitalUndoChargeOffDialogComponent
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (!result?.confirm) {
          return;
        }
        const payload = buildWorkingCapitalUndoChargeOffPayload(result, this.settingsService.language.code);
        // The undo charge-off command targets the loan, not a single transaction.
        this.loansService.applyWorkingCapitalLoanActionCommand(loanId, payload, 'undoChargeOff').subscribe({
          next: (commandResponse: unknown) => {
            if (this.pendingApproval.handle(commandResponse)) {
              return;
            }
            transaction.reversed = true;
            this.reload();
          },
          error: (error: unknown) => this.reportWorkingCapitalUndoError(error)
        });
      });
  }

  undoReAgeOrReAmortize(transaction: LoanTransaction): void {
    const actionName = transaction.type.reAmortize ? 'Re-Amortize' : 'Re-Age';
    const undoTransactionAccountDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Undo Transaction'),
        dialogContext:
          this.translateService.instant('labels.dialogContext.Are you sure you want undo the transaction type') +
          ' ' +
          this.translateService.instant('labels.menus.' + actionName)
      }
    });
    undoTransactionAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        const undoCommand = actionName === 'Re-Age' ? 'undoReAge' : 'undoReAmortize';
        this.loansService
          .executeLoansAccountTransactionsCommand(String(this.loanId), undoCommand, {})
          .subscribe((commandResponse: unknown) => {
            if (this.pendingApproval.handle(commandResponse)) {
              return;
            }
            this.reload();
          });
      }
    });
  }

  private isChargeOff(transactionType: LoanTransactionType): boolean {
    return transactionType.chargeoff || transactionType.code === 'loanTransactionType.chargeOff';
  }

  isWriteOff(transactionType: LoanTransactionType): boolean {
    return transactionType.writeOff || transactionType.code === 'loanTransactionType.writeOff';
  }

  /**
   * A recovery payment is money collected after a write-off. It is recognised as
   * income instead of reducing debt, so it is marked apart from a repayment.
   */
  isRecoveryRepayment(transactionType: LoanTransactionType): boolean {
    return transactionType.recoveryRepayment || transactionType.code === 'loanTransactionType.recoveryRepayment';
  }

  private isDownPayment(transactionType: LoanTransactionType): boolean {
    return transactionType.downPayment || transactionType.code === 'loanTransactionType.downPayment';
  }

  private isReAge(transactionType: LoanTransactionType): boolean {
    return transactionType.reAge || transactionType.code === 'loanTransactionType.reAge';
  }

  private isReAmortize(transactionType: LoanTransactionType): boolean {
    return transactionType.reAmortize || transactionType.code === 'loanTransactionType.reAmortize';
  }

  private isCapitalizedIncome(transactionType: LoanTransactionType): boolean {
    return transactionType.capitalizedIncome || transactionType.code === 'loanTransactionType.capitalizedIncome';
  }

  private isAccrualKindOf(transactionType: LoanTransactionType): boolean {
    return isAccrualKindTransaction(transactionType);
  }

  private isReAgoeOrReAmortize(transactionType: LoanTransactionType): boolean {
    return this.isReAmortize(transactionType) || this.isReAge(transactionType);
  }

  private isDiscountFee(transactionType: LoanTransactionType): boolean {
    return transactionType.discountFee || transactionType.code === 'loanTransactionType.discountFee';
  }

  isBuyDownFee(transactionType: LoanTransactionType): boolean {
    return transactionType.buyDownFee || transactionType.code === 'loanTransactionType.buyDownFee';
  }

  viewJournalEntry(transactionType: LoanTransactionType): boolean {
    return !(this.isReAmortize(transactionType) || this.isReAge(transactionType));
  }

  canCreateInterestRefund(transaction: LoanTransaction): boolean {
    return this.canCreateManualRefund(transaction, (t) => this.isInterestRefund(t.type));
  }

  canCreateFeeRefund(transaction: LoanTransaction): boolean {
    // Fee refund is a Personal Loan feature only; Working Capital must stay unchanged.
    return (
      this.loanProductService.isLoanProduct && this.canCreateManualRefund(transaction, (t) => this.isFeeRefund(t.type))
    );
  }

  openInterestRefundDialog(transaction: LoanTransaction) {
    this.openManualRefundDialog(transaction, 'interest-refund', 'labels.buttons.Create Interest Refund');
  }

  openFeeRefundDialog(transaction: LoanTransaction) {
    this.openManualRefundDialog(transaction, 'fee-refund', 'labels.buttons.Create Fee Refund');
  }

  private canCreateManualRefund(
    transaction: LoanTransaction,
    isLinkedRefund: (t: LoanTransaction) => boolean
  ): boolean {
    const type = transaction?.type?.code?.toLowerCase() || '';
    const isRefundType = type.includes('payoutrefund') || type.includes('merchantissuedrefund');
    if (!isRefundType) {
      return false;
    }
    if (transaction.manuallyReversed || transaction.reversed) {
      return false;
    }
    return !this.hasLinkedDerivedRefund(transaction, isLinkedRefund);
  }

  private hasLinkedDerivedRefund(
    transaction: LoanTransaction,
    isLinkedRefund: (t: LoanTransaction) => boolean
  ): boolean {
    return this.transactionsData.some(
      (candidate) =>
        isLinkedRefund(candidate) &&
        !(candidate.manuallyReversed || candidate.reversed) &&
        candidate.transactionRelations?.some(
          (relation) =>
            relation.relationType === 'RELATED' && Number(relation.toLoanTransaction) === Number(transaction.id)
        )
    );
  }

  private isInterestRefund(transactionType: LoanTransactionType): boolean {
    return (
      transactionType?.interestRefund ||
      transactionType?.code === 'loanTransactionType.interestRefund' ||
      transactionType?.id === 33
    );
  }

  private isFeeRefund(transactionType: LoanTransactionType): boolean {
    return (
      transactionType?.feeRefund ||
      transactionType?.code === 'loanTransactionType.feeRefund' ||
      transactionType?.id === 49
    );
  }

  private openManualRefundDialog(
    transaction: LoanTransaction,
    command: 'interest-refund' | 'fee-refund',
    titleKey: string
  ) {
    const loanId = this.loanId;
    const title = this.translateService.instant(titleKey);
    this.loansService
      .getLoanTransactionActionTemplate(String(loanId), command, String(transaction.id))
      .subscribe((template: any) => {
        const paymentTypeField = new FormfieldBase({
          controlType: 'select',
          controlName: 'paymentTypeId',
          label: this.translateService.instant('labels.inputs.Payment Type'),
          value: template.paymentTypeId || '',
          required: true,
          order: 2
        });
        (paymentTypeField as any).options = {
          data: template.paymentTypeOptions || [],
          value: 'id',
          label: 'name'
        };
        const formfields: FormfieldBase[] = [
          new InputBase({
            controlName: 'amount',
            label: this.translateService.instant('labels.inputs.Amount'),
            value: template.amount,
            type: 'number',
            required: true,
            readonly: true,
            order: 1
          }),
          paymentTypeField,
          new InputBase({
            controlName: 'externalId',
            label: this.translateService.instant('labels.inputs.External Id'),
            value: '',
            type: 'text',
            required: false,
            order: 3
          }),
          new InputBase({
            controlName: 'note',
            label: this.translateService.instant('labels.inputs.Note'),
            value: '',
            type: 'text',
            required: false,
            order: 4
          })
        ];
        const data = {
          title,
          layout: { addButtonText: titleKey },
          formfields: formfields,
          pristine: false
        };
        const dialogRef = this.dialog.open(FormDialogComponent, { data });
        dialogRef.afterClosed().subscribe((response: { data: any }) => {
          if (response?.data) {
            const { amount, transactionDate, ...rest } = response.data.value;
            const payload = {
              ...rest,
              transactionAmount: amount,
              locale: this.settingsService.language.code,
              dateFormat: this.settingsService.dateFormat
            };
            this.loansService
              .executeLoansAccountTransactionsCommand(String(loanId), command, payload, String(transaction.id))
              .subscribe((commandResponse: unknown) => {
                if (this.pendingApproval.handle(commandResponse)) {
                  return;
                }
                this.reload();
              });
          }
        });
      });
  }

  /**
   * Reports a failed Working Capital reversal with the backend's own rule.
   *
   * HTTP 403 is expected for anyone but a super user: the generic undo command
   * is authorized with a permission derived at runtime that is not seeded, so
   * the message says so instead of showing a bare error.
   * @param error Failed HTTP response
   */
  private reportWorkingCapitalUndoError(error: unknown): void {
    const alert = resolveRecoveryPaymentErrorMessage(error, this.translateService);
    if (alert) {
      this.alertService.alert(alert);
    }
  }

  displaySubMenu(transaction: LoanTransaction): boolean {
    if (this.isReAgoeOrReAmortize(transaction.type) && transaction.manuallyReversed) {
      return false;
    }
    return true;
  }

  capitalizedIncomeAdjustmentTransaction(transaction: LoanTransaction) {
    const accountId = `${this.loanId}`;
    this.loansService
      .getLoanTransactionActionTemplate(accountId, 'capitalizedIncomeAdjustment', `${transaction.id}`)
      .subscribe((response: any) => {
        const transactionDate = response.date || transaction.date;
        if (response.amount == 0) {
          this.displayAlertMessage(this.translateService.instant('errors.loans.alreadyAdjusted'), transaction.amount);
        } else {
          const transactionAmount = response.amount || transaction.amount;
          const formfields: FormfieldBase[] = [
            new DatepickerBase({
              controlName: 'transactionDate',
              label: this.translateService.instant('labels.inputs.Date'),
              value: this.dateUtils.parseDate(transactionDate),
              type: 'datetime-local',
              required: true,
              minDate: this.dateUtils.parseDate(transaction.date),
              order: 1
            }),
            new InputBase({
              controlName: 'amount',
              label: this.translateService.instant('labels.inputs.Amount'),
              value: transactionAmount,
              type: 'number',
              required: true,
              min: 0.001,
              max: transactionAmount,
              validators: [
                Validators.min(0.001),
                Validators.max(transactionAmount)
              ],
              order: 2
            })
          ];
          const data = {
            title: this.translateService.instant('errors.loans.adjustment', {
              type: this.translateService.instant('labels.catalogs.' + transaction.type.value)
            }),
            layout: { addButtonText: this.translateService.instant('labels.buttons.Adjustment') },
            formfields: formfields,
            pristine: false
          };
          const chargebackDialogRef = this.dialog.open(FormDialogComponent, { data });
          chargebackDialogRef.afterClosed().subscribe((response: { data: any }) => {
            if (response?.data) {
              const dateFormat = this.settingsService.dateFormat;

              if (response.data.value.amount <= transactionAmount) {
                const locale = this.settingsService.language.code;
                const payload = {
                  transactionDate: this.dateUtils.formatDate(response.data.value.transactionDate, dateFormat),
                  transactionAmount: response.data.value.amount,
                  locale,
                  dateFormat
                };
                this.loansService
                  .executeLoansAccountTransactionsCommand(
                    accountId,
                    'capitalizedIncomeAdjustment',
                    payload,
                    transaction.id
                  )
                  .subscribe((commandResponse: unknown) => {
                    if (this.pendingApproval.handle(commandResponse)) {
                      return;
                    }
                    this.reload();
                  });
              } else {
                this.displayAlertMessage(
                  this.translateService.instant('errors.loans.capitalizedIncomeLimit'),
                  transactionAmount
                );
              }
            }
          });
        }
      });
  }

  buyDownFeeAdjustmentTransaction(transaction: LoanTransaction) {
    const accountId = `${this.loanId}`;
    this.loansService
      .getLoanTransactionActionTemplate(accountId, 'buyDownFeeAdjustment', `${transaction.id}`)
      .subscribe((response: any) => {
        const transactionDate = response.date || transaction.date;
        if (response.amount == 0) {
          this.displayAlertMessage(
            this.translateService.instant('errors.loans.buyDownFeeAdjusted'),
            transaction.amount
          );
        } else {
          const transactionAmount = response.amount || transaction.amount;
          const formfields: FormfieldBase[] = [
            new DatepickerBase({
              controlName: 'transactionDate',
              label: this.translateService.instant('labels.inputs.Date'),
              value: this.dateUtils.parseDate(transactionDate),
              type: 'datetime-local',
              required: true,
              minDate: this.dateUtils.parseDate(transaction.date),
              order: 1
            }),
            new InputBase({
              controlName: 'amount',
              label: this.translateService.instant('labels.inputs.Amount'),
              value: transactionAmount,
              type: 'number',
              required: true,
              min: 0.001,
              max: transactionAmount,
              validators: [
                Validators.min(0.001),
                Validators.max(transactionAmount)
              ],
              order: 2
            })
          ];
          const data = {
            title: this.translateService.instant('errors.loans.adjustment', {
              type: this.translateService.instant('labels.catalogs.' + transaction.type.value)
            }),
            layout: { addButtonText: this.translateService.instant('labels.buttons.Adjustment') },
            formfields: formfields,
            pristine: false
          };
          const chargebackDialogRef = this.dialog.open(FormDialogComponent, { data });
          chargebackDialogRef.afterClosed().subscribe((response: { data: any }) => {
            if (response?.data) {
              const dateFormat = this.settingsService.dateFormat;

              if (response.data.value.amount <= transactionAmount) {
                const locale = this.settingsService.language.code;
                const payload = {
                  transactionDate: this.dateUtils.formatDate(response.data.value.transactionDate, dateFormat),
                  transactionAmount: response.data.value.amount,
                  locale,
                  dateFormat
                };
                this.loansService
                  .executeLoansAccountTransactionsCommand(accountId, 'buyDownFeeAdjustment', payload, transaction.id)
                  .subscribe((commandResponse: unknown) => {
                    if (this.pendingApproval.handle(commandResponse)) {
                      return;
                    }
                    this.reload();
                  });
              } else {
                this.displayAlertMessage(
                  this.translateService.instant('errors.loans.buyDownFeeLimit'),
                  transactionAmount
                );
              }
            }
          });
        }
      });
  }

  private loadWorkingCapitalTransactions(page: number, size: number): void {
    this.loansService
      .getWorkingCapitalTransactions(String(this.loanId), page, size)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        this.transactionsData = response.content ?? [];
        this.totalTransactions = response.totalElements ?? 0;
        this.totalPages = response.totalPages ?? 0;
        this.paginator.length = this.totalTransactions;
        this.setLoanTransactions();
        this.cdr.markForCheck();
      });
  }

  private displayAlertMessage(label: string, amount: number): void {
    let message: string = label;
    if (amount) {
      message = this.translateService.instant('errors.loans.alertWithAmount', { label, amount });
    }
    this.alertService.alert({
      type: this.translateService.instant('errors.loans.businessRule'),
      message: message
    });
  }

  get productTypePrefix(): string {
    return this.loanProductService.isLoanProduct ? 'L' : 'WC';
  }
}
