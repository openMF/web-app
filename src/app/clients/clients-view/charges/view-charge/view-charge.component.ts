/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { ClientsService } from 'app/clients/clients.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatCard, MatCardTitle, MatCardContent, MatCardActions } from '@angular/material/card';
import { NgClass } from '@angular/common';
import { MatDivider } from '@angular/material/divider';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow,
  MatNoDataRow
} from '@angular/material/table';
import { StatusLookupPipe } from '../../../../pipes/status-lookup.pipe';
import { DateFormatPipe } from '../../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * View Charge component.
 */
@Component({
  selector: 'mifosx-view-charge',
  templateUrl: './view-charge.component.html',
  styleUrls: ['./view-charge.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatCardTitle,
    NgClass,
    MatDivider,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatTooltip,
    StatusLookupPipe,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewChargeComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private clientService = inject(ClientsService);
  private dialog = inject(MatDialog);
  private pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Charge Data. */
  chargeData: any;
  /** Mat Table Column defs. The savings account is shown once a payment came from savings. */
  viewChargeTableColumns: string[] = [];
  /** Account number per savings account id, for the payments made from savings. */
  savingsAccountNumbers = new Map<number, string>();
  /** Savings withdrawal the user came from to undo its payment, so that the payment can be pointed out. */
  readonly savingsTransactionId = Number(this.route.snapshot?.queryParamMap?.get('savingsTransactionId')) || null;

  /**
   * Retrieves the selected job data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { clientChargeData: any }) => {
      this.setChargeData(data.clientChargeData);
    });
  }

  /**
   * Shows the charge and, when it was paid from savings, the accounts that paid it.
   */
  private setChargeData(chargeData: any) {
    this.chargeData = chargeData;
    const paidFromSavings = (chargeData.clientTransactionDatas ?? []).some(
      (transaction: any) => transaction.savingsAccountId != null
    );
    this.viewChargeTableColumns = [
      'id',
      'officeName',
      'type',
      'transactionDate',
      'amount',
      ...(paidFromSavings ? ['savingsAccount'] : []),
      'actions'
    ];
    if (paidFromSavings) {
      this.loadSavingsAccountNumbers();
    }
  }

  /**
   * Loads the account numbers, as Fineract sends only the id of the savings account with a payment.
   */
  private loadSavingsAccountNumbers() {
    this.clientService
      .getClientSavingsAccounts(this.chargeData.clientId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (accounts) => {
          this.savingsAccountNumbers = new Map(
            accounts.map((account) => [
              account.id,
              account.accountNo
            ])
          );
          this.changeDetectorRef.markForCheck();
        },
        // The account id is shown instead of its number.
        error: () => {}
      });
  }

  /**
   * Waive Charge.
   */
  waiveCharge() {
    const waiveChargeObj = { clientId: this.chargeData.clientId, resourceType: this.chargeData.id };
    this.clientService.waiveClientCharge(waiveChargeObj).subscribe({
      next: () => {
        this.getChargeData();
      },
      error: () => {}
    });
  }

  /**
   * Undo Transaction.
   */
  undoTransaction(transactionId: any) {
    const transactionData = { clientId: this.chargeData.clientId.toString(), transactionId: transactionId };
    this.clientService.undoTransaction(transactionData).subscribe({
      next: (response: unknown) => {
        if (this.pendingApproval.handle(response)) {
          return;
        }
        this.getChargeData();
      },
      error: () => {}
    });
  }

  /**
   * Get Charge Data.
   */
  getChargeData() {
    this.clientService.getSelectedChargeData(this.chargeData.clientId, this.chargeData.id).subscribe({
      next: (data: any) => {
        this.setChargeData(data);
        this.changeDetectorRef.markForCheck();
      },
      error: () => {}
    });
  }

  /**
   * Delete Charge.
   */
  deleteCharge() {
    const deleteChargeDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `${this.chargeData.name}` }
    });
    deleteChargeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.clientService.deleteCharge(this.chargeData.clientId, this.chargeData.id).subscribe({
          next: () => {
            this.router.navigate([
              '../../clients',
              this.chargeData.clientId,
              'general'
            ]);
          },
          error: () => {}
        });
      }
    });
  }
}
