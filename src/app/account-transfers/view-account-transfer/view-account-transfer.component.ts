/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Location, NgIf, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatDivider } from '@angular/material/divider';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { AccountTransfersService } from '../account-transfers.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { TranslateService } from '@ngx-translate/core';
import { LoansService } from 'app/loans/loans.service';
import { canUndoLoanAccountTransfer } from 'app/loans/loans-view/loan-transaction-adjust.helper';

/** Fineract's account type id for loan accounts (`accountType.loan`). */
const LOAN_ACCOUNT_TYPE_ID = 1;
/** Fineract's account type id for savings accounts (`accountType.savings`). */
const SAVINGS_ACCOUNT_TYPE_ID = 2;

@Component({
  selector: 'mifosx-view-account-transfer',
  templateUrl: './view-account-transfer.component.html',
  styleUrls: ['./view-account-transfer.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    NgClass,
    MatDivider,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewAccountTransferComponent {
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  private dialog = inject(MatDialog);
  private accountTransfersService = inject(AccountTransfersService);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private loansService = inject(LoansService);
  private cdr = inject(ChangeDetectorRef);

  viewAccountTransferData: any;
  /**
   * True when Undo Account Transfer is offered. A transfer from a loan to a
   * savings account may be a disbursement to savings, which the backend refuses
   * to undo, so for those it waits until the loan side has been checked.
   */
  canUndoTransfer = false;
  /** Loan lookup of the transfer on screen, cancelled when another transfer is shown. */
  private undoLookup: Subscription | null = null;
  /**
   * Retrieves the view account transfer data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Location} location Location.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { viewAccountTransferData: any }) => {
      this.viewAccountTransferData = data.viewAccountTransferData;
      this.checkUndoAvailability();
    });
  }

  transferToClient(toClient: any): string {
    return `/#/clients/${toClient.id}`;
  }

  /**
   * Link to the account the transfer went to, on the page of its own account type.
   * @param toClient Client the account belongs to
   * @param toAccount Account the transfer went to
   * @param toAccountType Type of that account, loan or savings
   */
  transferToAccount(toClient: any, toAccount: any, toAccountType?: { id?: number; code?: string }): string {
    const isLoan = toAccountType?.id === LOAN_ACCOUNT_TYPE_ID || toAccountType?.code === 'accountType.loan';
    return `/#/clients/${toClient.id}/${isLoan ? 'loans-accounts' : 'savings-accounts'}/${toAccount.id}`;
  }

  /**
   * Decides whether Undo Account Transfer is offered. Only a transfer from a loan
   * to a savings account needs the loan side: the transfer itself does not say
   * whether it was a disbursement, so undo stays hidden until the loan side shows
   * it is allowed.
   */
  private checkUndoAvailability(): void {
    // The page is reused from one transfer to the next: drop the previous lookup.
    this.undoLookup?.unsubscribe();
    this.undoLookup = null;
    const transfer = this.viewAccountTransferData;
    this.canUndoTransfer = false;
    if (!transfer || transfer.reversed) {
      return;
    }
    if (!this.isLoanToSavingsTransfer(transfer)) {
      this.canUndoTransfer = true;
      return;
    }
    if (transfer.fromAccount?.id == null) {
      return;
    }
    this.undoLookup = this.loansService
      .getLoanAccountResource(`${transfer.fromAccount.id}`, 'transactions')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (loan: any) => {
          if (this.viewAccountTransferData !== transfer) {
            return;
          }
          const loanSide = (loan?.transactions ?? []).find(
            (transaction: any) => Number(transaction?.transfer?.id) === Number(transfer.id)
          );
          this.canUndoTransfer = !!loanSide && canUndoLoanAccountTransfer(loanSide);
          this.cdr.markForCheck();
        },
        // ErrorHandlerInterceptor already alerts the user; undo stays hidden.
        error: () => {}
      });
  }

  private isLoanToSavingsTransfer(transfer: any): boolean {
    const fromType = transfer.fromAccountType;
    const toType = transfer.toAccountType;
    return (
      (fromType?.id === LOAN_ACCOUNT_TYPE_ID || fromType?.code === 'accountType.loan') &&
      (toType?.id === SAVINGS_ACCOUNT_TYPE_ID || toType?.code === 'accountType.savings')
    );
  }

  goBack(): void {
    this.location.back();
  }

  undoTransfer(): void {
    const undoAccountTransferDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.undo_account_transfer'),
        dialogContext: this.translateService.instant('labels.dialogContext.undo_account_transfer')
      }
    });
    undoAccountTransferDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        this.accountTransfersService
          .undoAccountTransfer(this.viewAccountTransferData.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => this.goBack(),
            // ErrorHandlerInterceptor already alerts the user; stay on the transfer.
            error: () => {}
          });
      }
    });
  }

  transactionColor(): string {
    return this.viewAccountTransferData.reversed ? 'undo' : 'active';
  }
}
