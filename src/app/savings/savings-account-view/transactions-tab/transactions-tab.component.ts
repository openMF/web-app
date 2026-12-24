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
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject,
  ChangeDetectorRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, of, throwError } from 'rxjs';
import { catchError, finalize, map, shareReplay, switchMap } from 'rxjs/operators';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { CurrencyPipe, NgClass } from '@angular/common';
import {
  MatTableDataSource,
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
} from '@angular/material/table';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';
import {
  SavingsAccountTransaction,
  SavingsAccountTransactionType
} from 'app/savings/models/savings-account-transaction.model';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { UndoTransactionDialogComponent } from '../custom-dialogs/undo-transaction-dialog/undo-transaction-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { Currency } from 'app/shared/models/general.model';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatButton, MatIconButton } from '@angular/material/button';
import { ExternalIdentifierComponent } from '../../../shared/external-identifier/external-identifier.component';
import { MatMenuTrigger, MatMenu, MatMenuItem } from '@angular/material/menu';
import { MatIcon } from '@angular/material/icon';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { TranslateService } from '@ngx-translate/core';
import { PageLoaderComponent } from 'app/shared/page-loader/page-loader.component';
import { LoansService } from 'app/loans/loans.service';
import { canUndoLoanAccountTransfer } from 'app/loans/loans-view/loan-transaction-adjust.helper';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { environment } from '../../../../environments/environment';

/** Fineract's account type id for loan accounts (`accountType.loan`). */
const LOAN_ACCOUNT_TYPE_ID = 1;

/** Fields of an account transfer (`GET /accounttransfers/{id}`) used to decide on undo. */
export interface UndoTransferDetails {
  id?: number;
  fromAccountType?: { id?: number; code?: string } | null;
  fromAccount?: { id?: number } | null;
}

/** Fields of a loan transaction (`GET /loans/{id}?associations=transactions`) used to decide on undo. */
export interface UndoTransferLoanTransaction {
  id?: number;
  type?: { disbursement?: boolean; code?: string } | null;
  transfer?: { id?: number | null; reversed?: boolean } | null;
  manuallyReversed?: boolean;
  reversed?: boolean;
}

/**
 * Transactions Tab Component.
 */
@Component({
  selector: 'mifosx-transactions-tab',
  templateUrl: './transactions-tab.component.html',
  styleUrls: ['./transactions-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    NgClass,
    ExternalIdentifierComponent,
    MatIconButton,
    MatMenuTrigger,
    MatIcon,
    MatMenu,
    MatMenuItem,
    FaIconComponent,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DateFormatPipe,
    CurrencyPipe,
    PageLoaderComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionsTabComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private savingsService = inject(SavingsService);
  private settingsService = inject(SettingsService);
  private dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private accountTransfersService = inject(AccountTransfersService);
  private loansService = inject(LoansService);
  private authenticationService = inject(AuthenticationService);
  private translateService = inject(TranslateService);
  private pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Savings Account Status */
  status: any;
  /** Currency */
  currency: Currency | null = null;
  /** Transactions Data */
  transactionsData: SavingsAccountTransaction[] = [];
  /** Form control to handle accural parameter */
  hideAccrualsParam: FormControl;
  hideReversedParam: FormControl;
  /** Columns to be displayed in transactions table. */
  displayedColumns: string[] = [
    'row',
    'id',
    'date',
    'externalId',
    'transactionType',
    'debit',
    'credit',
    'balance',
    'actions'
  ];
  /** Data source for transactions table. */
  dataSource: MatTableDataSource<any>;
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  accountWithTransactions = false;

  accountId: string;
  isLoading = false;

  /**
   * Whether Undo Account Transfer is allowed, per transfer id, for deposits that
   * came in through a transfer. Filled when a row menu is opened.
   */
  private undoTransferAllowed = new Map<string, boolean>();
  /** Transfer ids whose check is still running. */
  private undoTransferChecks = new Set<string>();
  /** Loan transactions per loan id, so a loan is fetched once for all its transfers. */
  private loanTransactions = new Map<string, Observable<UndoTransferLoanTransaction[]>>();

  /**
   * Retrieves savings account data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.parent.parent.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { savingsAccountData: any }) => {
        this.transactionsData = data.savingsAccountData.transactions;
        this.status = data.savingsAccountData.status.value;
        this.currency = data.savingsAccountData.currency || null;
      });
    this.accountId = this.route.parent.parent.snapshot.params['savingAccountId'];
  }

  ngOnInit() {
    this.hideAccrualsParam = new FormControl(false);
    this.hideReversedParam = new FormControl(false);
    this.setTransactions();
  }

  setTransactions(): void {
    this.dataSource = new MatTableDataSource(this.transactionsData);
    this.accountWithTransactions = this.transactionsData && this.transactionsData.length > 0;
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  /**
   * Checks if transaction is debit.
   * @param {any} transactionType Transaction Type
   */
  isDebit(transactionType: SavingsAccountTransactionType) {
    return (
      transactionType.withdrawal === true ||
      transactionType.feeDeduction === true ||
      transactionType.overdraftInterest === true ||
      transactionType.withholdTax === true
    );
  }

  isAccrual(transactionType: SavingsAccountTransactionType): boolean {
    return transactionType.accrual || transactionType.code === 'savingsAccountTransactionType.accrual';
  }

  /**
   * Checks transaction status.
   */
  checkStatus() {
    if (
      this.status === 'Active' ||
      this.status === 'Closed' ||
      this.status === 'Transfer in progress' ||
      this.status === 'Transfer on hold' ||
      this.status === 'Premature Closed' ||
      this.status === 'Matured'
    ) {
      return true;
    }
    return false;
  }

  /**
   * Show Transactions Details
   * @param transactionsData Transactions Data
   */
  showTransactions(transactionsData: SavingsAccountTransaction) {
    if (transactionsData.transfer) {
      this.router.navigate([`../transfer-funds/account-transfers/${transactionsData.transfer.id}`], {
        relativeTo: this.route
      });
    } else {
      this.router.navigate(
        [
          transactionsData.id,
          'general'
        ],
        { relativeTo: this.route }
      );
    }
  }

  /**
   * Stops the propagation to view pages.
   * @param $event Mouse Event
   */
  routeEdit($event: MouseEvent) {
    $event.stopPropagation();
  }

  hideAccruals() {
    this.filterTransactions(this.hideReversedParam.value, this.hideAccrualsParam.value);
  }

  hideReversed() {
    this.filterTransactions(this.hideReversedParam.value, this.hideAccrualsParam.value);
  }

  filterTransactions(hideReversed: boolean, hideAccrual: boolean): void {
    let transactions: SavingsAccountTransaction[] = this.transactionsData;

    if (hideAccrual || hideReversed) {
      transactions = this.transactionsData.filter((t: SavingsAccountTransaction) => {
        return !(hideReversed && t.reversed) && !(hideAccrual && t.transactionType.accrual);
      });
    }
    this.dataSource = new MatTableDataSource(transactions);
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  savingsTransactionColor(transaction: SavingsAccountTransaction): string {
    if (transaction.reversed) {
      return 'strike';
    } else if (transaction.transfer) {
      return 'transfer';
    } else if (transaction.transactionType.accrual) {
      return 'accrual';
    } else {
      return '';
    }
  }

  undoTransaction(transactionData: SavingsAccountTransaction): void {
    const undoTransactionAccountDialogRef = this.dialog.open(UndoTransactionDialogComponent);
    undoTransactionAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        const locale = this.settingsService.language.code;
        const dateFormat = this.settingsService.dateFormat;
        const data = {
          transactionDate: this.dateUtils.parseDate(transactionData.date),
          transactionAmount: 0,
          dateFormat,
          locale
        };
        this.isLoading = true;
        this.cdr.markForCheck();
        this.savingsService
          .executeSavingsAccountTransactionsCommand(this.accountId, 'undo', data, transactionData.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => {
              this.isLoading = false;
              this.cdr.markForCheck();
            })
          )
          .subscribe({
            next: (response: unknown) => {
              if (this.pendingApproval.handle(response)) {
                return;
              }
              this.reload();
            },
            error: () => {
              // ErrorHandlerInterceptor already alerts the user about the failed
              // request. Handle the rejection here so it does not become an unhandled
              // RxJS error; the finalize operator resets the loading state so retry is possible.
            }
          });
      }
    });
  }

  undoTransfer(transactionData: SavingsAccountTransaction): void {
    const undoAccountTransferDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.undo_account_transfer'),
        dialogContext: this.translateService.instant('labels.dialogContext.undo_account_transfer')
      }
    });
    undoAccountTransferDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        this.isLoading = true;
        this.cdr.markForCheck();
        this.accountTransfersService
          .undoAccountTransfer(transactionData.transfer.id)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => {
              this.isLoading = false;
              this.cdr.markForCheck();
            })
          )
          .subscribe({
            next: (response: unknown) => {
              if (this.pendingApproval.handle(response)) {
                return;
              }
              this.reload();
            },
            error: () => {
              // ErrorHandlerInterceptor already alerts the user about the failed
              // request. Handle the rejection here so it does not become an unhandled
              // RxJS error; the finalize operator resets the loading state so retry is possible.
            }
          });
      }
    });
  }

  /**
   * True when Undo Account Transfer is offered for the transaction. A deposit made
   * by a transfer may come from a loan disbursed to this savings account, which
   * the backend refuses to undo, so for deposits undo stays hidden until
   * `checkUndoTransfer` has shown that it is allowed.
   * @param transaction Savings account transaction
   */
  canUndoTransfer(transaction: SavingsAccountTransaction): boolean {
    if (transaction?.reversed || transaction?.transfer?.id == null) {
      return false;
    }
    if (!this.isDeposit(transaction)) {
      return true;
    }
    return this.undoTransferAllowed.get(String(transaction.transfer.id)) === true;
  }

  /**
   * Checks, once per transfer, whether a deposit made by a transfer can be undone:
   * when it comes from a loan, the matching loan transaction must allow it (it must
   * not be a disbursement). Undo stays hidden while the check runs and when it finds
   * nothing. A failed check is not stored, so opening the menu again retries it.
   * Nothing is requested when the user cannot undo account transfers anyway.
   * @param transaction Savings account transaction whose row menu was opened
   */
  checkUndoTransfer(transaction: SavingsAccountTransaction): void {
    if (
      !this.hasUndoTransferPermission ||
      transaction?.reversed ||
      transaction?.transfer?.id == null ||
      !this.isDeposit(transaction)
    ) {
      return;
    }
    const transferId = String(transaction.transfer.id);
    if (this.undoTransferAllowed.has(transferId) || this.undoTransferChecks.has(transferId)) {
      return;
    }
    this.undoTransferChecks.add(transferId);
    // Errors are handled here (undo stays hidden) instead of raising the global alert:
    // the user only opened the menu and may not be able to read transfers or loans.
    this.accountTransfersService
      .getViewAccountTransferDetails(transferId, true)
      .pipe(
        switchMap((transfer: UndoTransferDetails) => {
          const fromType = transfer?.fromAccountType;
          const fromLoan = fromType?.id === LOAN_ACCOUNT_TYPE_ID || fromType?.code === 'accountType.loan';
          if (!fromLoan) {
            return of(true);
          }
          if (transfer?.fromAccount?.id == null) {
            return of(false);
          }
          return this.getLoanTransactions(String(transfer.fromAccount.id)).pipe(
            map((transactions: UndoTransferLoanTransaction[]) => {
              const loanSide = transactions.find(
                (loanTransaction: UndoTransferLoanTransaction) => String(loanTransaction?.transfer?.id) === transferId
              );
              return canUndoLoanAccountTransfer(loanSide);
            })
          );
        }),
        finalize(() => this.undoTransferChecks.delete(transferId)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (allowed: boolean) => {
          this.undoTransferAllowed.set(transferId, allowed);
          this.cdr.markForCheck();
        },
        // Not stored: undo stays hidden and the next menu open retries the check.
        error: () => {}
      });
  }

  private getLoanTransactions(loanId: string): Observable<UndoTransferLoanTransaction[]> {
    let transactions = this.loanTransactions.get(loanId);
    if (!transactions) {
      transactions = this.loansService.getLoanAccountResource(loanId, 'transactions', true).pipe(
        map((loan: { transactions?: UndoTransferLoanTransaction[] } | null) => loan?.transactions ?? []),
        catchError((error) => {
          // Let a later menu open retry instead of reusing the failure.
          this.loanTransactions.delete(loanId);
          return throwError(() => error);
        }),
        // refCount cancels a request still in flight once nobody is waiting for it.
        shareReplay({ bufferSize: 1, refCount: true })
      );
      this.loanTransactions.set(loanId, transactions);
    }
    return transactions;
  }

  private isDeposit(transaction: SavingsAccountTransaction): boolean {
    const type = transaction.transactionType;
    return type?.deposit === true || type?.code === 'savingsAccountTransactionType.deposit';
  }

  /** True when the user may undo account transfers (`UNDO_ACCOUNTTRANSFER`). */
  private get hasUndoTransferPermission(): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes('UNDO_ACCOUNTTRANSFER');
  }

  private reload() {
    const clientId = this.route.parent.parent.snapshot.params['clientId'];
    const url: string = this.router.url;
    this.router
      .navigateByUrl(`/clients/${clientId}/savings-accounts`, { skipLocationChange: true })
      .then(() => this.router.navigate([url]));
  }
}
