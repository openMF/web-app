/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { ReleaseAmountDialogComponent } from 'app/savings/savings-account-view/custom-dialogs/release-amount-dialog/release-amount-dialog.component';
import { UndoTransactionDialogComponent } from 'app/savings/savings-account-view/custom-dialogs/undo-transaction-dialog/undo-transaction-dialog.component';
import { ClientChargeWithdrawals } from 'app/savings/savings-account-view/transactions/client-charge-withdrawals';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { NgClass, CurrencyPipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TransactionPaymentDetailComponent } from '../../../../../shared/transaction-payment-detail/transaction-payment-detail.component';
import { DateFormatPipe } from '../../../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-savings-transaction-general-tab',
  templateUrl: './savings-transaction-general-tab.component.html',
  styleUrls: ['./savings-transaction-general-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    NgClass,
    TransactionPaymentDetailComponent,
    CurrencyPipe,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsTransactionGeneralTabComponent {
  private savingsService = inject(SavingsService);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private router = inject(Router);
  dialog = inject(MatDialog);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private pendingApproval = inject(PendingApprovalService);

  /** Tells whether the withdrawal paid a client charge, and so is undone from the charge. */
  readonly chargeWithdrawals = new ClientChargeWithdrawals();

  accountId: string;
  transactionId: string;
  transactionData: any;

  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { savingsAccountTransaction: any }) => {
      this.accountId = this.route.parent.snapshot.params['savingAccountId'];
      this.transactionData = data.savingsAccountTransaction;
      this.chargeWithdrawals.setClient(this.route.parent.snapshot.data['savingsAccountData']?.clientId);
      this.chargeWithdrawals.check(this.transactionData);
    });
  }

  /**
   * Fineract can only edit a deposit or withdrawal that is not reversed, not part of a transfer
   * and not the payment of a client charge, and only when the savings account is active.
   */
  allowEdit(): boolean {
    const transactionType = this.transactionData.transactionType;
    const savingsAccountData = this.route.parent.snapshot.data['savingsAccountData'];
    return (
      !!savingsAccountData?.status?.active &&
      !this.transactionData.reversed &&
      !this.transactionData.transfer &&
      !!(transactionType.deposit || transactionType.withdrawal) &&
      this.chargeWithdrawals.canChange(this.transactionData)
    );
  }

  allowUndo(): boolean {
    // Fineract undoes a hold or a release without changing the amount on hold. Release Amount ends a hold.
    const { amountHold, amountRelease } = this.transactionData.transactionType;
    return (
      !this.transactionData.reversed &&
      !amountHold &&
      !amountRelease &&
      this.chargeWithdrawals.canChange(this.transactionData)
    );
  }

  allowRelease(): boolean {
    // Fineract sends 0 until the hold is released. A hold that was undone still keeps its money held.
    // A reverse adds a copy of the hold with isReversal; that row is not a second hold.
    const { transactionType, releaseTransactionId, isReversal } = this.transactionData;
    return !!transactionType.amountHold && !releaseTransactionId && !isReversal;
  }

  releaseAmount(): void {
    const releaseAmountDialogRef = this.dialog.open(ReleaseAmountDialogComponent);
    releaseAmountDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        const data = {};
        this.savingsService
          .executeSavingsAccountTransactionsCommand(this.accountId, 'releaseAmount', data, this.transactionData.id)
          .subscribe((commandResponse: unknown) => {
            // A command held by maker-checker is reported; the list it opens still shows the transaction unchanged.
            this.pendingApproval.handle(commandResponse);
            this.router.navigate(['../..'], { relativeTo: this.route });
          });
      }
    });
  }

  undoTransaction(): void {
    const undoTransactionAccountDialogRef = this.dialog.open(UndoTransactionDialogComponent);
    undoTransactionAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        const locale = this.settingsService.language.code;
        const dateFormat = this.settingsService.dateFormat;
        const data = {
          transactionDate: this.dateUtils.formatDate(
            this.transactionData.date && this.dateUtils.parseDate(this.transactionData.date),
            dateFormat
          ),
          transactionAmount: 0,
          dateFormat,
          locale
        };
        this.savingsService
          .executeSavingsAccountTransactionsCommand(this.accountId, 'undo', data, this.transactionData.id)
          .subscribe((commandResponse: unknown) => {
            // A command held by maker-checker is reported; the list it opens still shows the transaction unchanged.
            this.pendingApproval.handle(commandResponse);
            this.router.navigate(['../..'], { relativeTo: this.route });
          });
      }
    });
  }

  transactionColor(): string {
    if (this.transactionData.reversed) {
      return 'undo';
    }
    return 'active';
  }
}
