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
import { ActivatedRoute } from '@angular/router';
import { ExternalAssetOwner } from 'app/loans/services/external-asset-owner';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { CancelDialogComponent } from 'app/shared/cancel-dialog/cancel-dialog.component';
import { NgClass, DecimalPipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { ExternalIdentifierComponent } from '../../../shared/external-identifier/external-identifier.component';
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
  MatRow
} from '@angular/material/table';
import { MatTooltip } from '@angular/material/tooltip';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import {
  ASSET_TRANSFER_PERMISSIONS,
  AssetTransferCommand,
  AssetTransferState,
  BUY_BACK_LOAN_ACTION,
  SELL_LOAN_ACTION,
  SELL_TO_INTERMEDIARY_ACTION
} from 'app/loans/models/external-asset-owner.model';
import { LoanAccountTabBaseComponent } from '../loan-account-tab-base.component';

@Component({
  selector: 'mifosx-external-asset-owner-tab',
  templateUrl: './external-asset-owner-tab.component.html',
  styleUrls: ['./external-asset-owner-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    NgClass,
    FaIconComponent,
    ExternalIdentifierComponent,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    DecimalPipe,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExternalAssetOwnerTabComponent extends LoanAccountTabBaseComponent {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private externalAssetOwner = inject(ExternalAssetOwner);
  private externalAssetOwnerService = inject(ExternalAssetOwnerService);
  private pendingApproval = inject(PendingApprovalService);

  readonly permissions = ASSET_TRANSFER_PERMISSIONS;

  loanTransfersData: any[] = [];
  activeTransferData: any;
  loanTransferColumns: string[] = [
    'status',
    'effectiveFrom',
    'ownerExternalId',
    'transferExternalId',
    'settlementDate',
    'purchasePriceRatio',
    'actions'
  ];

  /** What Fineract accepts next for the loan. */
  transferState: AssetTransferState | null = null;
  existActiveTransfer = false;

  constructor() {
    super();
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { activeTransferData: any; transferState: AssetTransferState }) => {
        this.transferState = data.transferState;
        // The table shows the transfers the actions were worked out from, so they always match.
        this.loanTransfersData = data.transferState.transfers;
        this.activeTransferData = data.activeTransferData || null;
        this.existActiveTransfer = data.activeTransferData && data.activeTransferData.transferId != null;
      });
  }

  statusLabel(item: any): string {
    return this.externalAssetOwner.statusLabel(item);
  }

  itemStatus(status: string): string {
    return this.externalAssetOwner.itemStatus(status);
  }

  hasNoJournalEntries(item: any): boolean {
    return this.externalAssetOwner.hasNoJournalEntries(item);
  }

  accepts(command: AssetTransferCommand): boolean {
    return this.transferState?.commands.includes(command) ?? false;
  }

  /** Explains why some actions are missing, when the data they depend on could not be loaded. */
  get loadProblem(): string | null {
    if (this.transferState?.transfersIncomplete) {
      return 'assetOwner.hints.transfersIncomplete';
    }
    return this.transferState?.delayedSettlement === null ? 'assetOwner.hints.settlementUnknown' : null;
  }

  /** The waiting transfer is a buyback, not a sale. */
  get isBuyBackWaiting(): boolean {
    return this.transferState?.current?.status === 'BUYBACK';
  }

  saleLoan(): void {
    this.openAction(SELL_LOAN_ACTION);
  }

  sellToIntermediary(): void {
    this.openAction(SELL_TO_INTERMEDIARY_ACTION);
  }

  private openAction(action: string): void {
    this.router.navigate(
      [
        '../actions',
        action
      ],
      {
        queryParams: {
          productType: this.loanProductService.productType.value
        },
        relativeTo: this.route
      }
    );
  }

  cancelSaleLoan(): void {
    const transfer = this.transferState.current;
    const deleteDataTableDialogRef = this.dialog.open(CancelDialogComponent, {
      data: {
        cancelContext: `the Asset Transfer with the Owner External Id ${transfer.owner.externalId} (${transfer.transferExternalId})`
      }
    });
    deleteDataTableDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.cancel) {
        const payload: any = {
          transferExternalId: transfer.transferExternalId
        };
        this.externalAssetOwnerService
          .executeExternalAssetOwnerTransferCommand(transfer.transferId, payload, 'cancel')
          .subscribe((result: any) => {
            this.pendingApproval.handle(result);
            this.reload();
          });
      }
    });
  }

  buyBackLoan(): void {
    this.openAction(BUY_BACK_LOAN_ACTION);
  }

  routeJournalEntry(ev: MouseEvent): void {
    ev.stopPropagation();
  }
}
