/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { Dates } from 'app/core/utils/dates';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import { rangeValidator } from 'app/shared/validators/percentage.validator';
import {
  ASSET_TRANSFER_PERMISSIONS,
  AssetTransferCommand,
  AssetTransferState,
  BUY_BACK_LOAN_ACTION,
  SELL_LOAN_ACTION
} from 'app/loans/models/external-asset-owner.model';

@Component({
  selector: 'mifosx-asset-transfer-loan',
  templateUrl: './asset-transfer-loan.component.html',
  styleUrls: ['./asset-transfer-loan.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AssetTransferLoanComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private externalAssetOwnerService = inject(ExternalAssetOwnerService);
  private dateUtils = inject(Dates);
  private changeDetector = inject(ChangeDetectorRef);

  /** Command to send, or null when Fineract does not accept this action for the loan now. */
  command: AssetTransferCommand | null = null;
  isSubmitting = false;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  /** Sell Loan Form */
  saleLoanForm!: UntypedFormGroup;

  /**
   * Creates the Sell Loan form
   * and initialize with the required values
   */
  ngOnInit() {
    this.command = this.commandOf(this.route.snapshot.params['action'], this.dataObject);
    this.minDate = this.settingsService.businessDate;
    this.maxDate = this.settingsService.maxAllowedDate;
    this.createSaleLoanForm();
  }

  isBuyBack(): boolean {
    return this.command === 'buyback';
  }

  isIntermediarySale(): boolean {
    return this.command === 'intermediarySale';
  }

  /** Permission Fineract checks for the command. */
  get permission(): string {
    return this.command ? ASSET_TRANSFER_PERMISSIONS[this.command] : '';
  }

  /** Explains what the sale does when the loan is sold through an intermediary. */
  get saleHint(): string | null {
    if (this.isIntermediarySale()) {
      return 'assetOwner.hints.intermediarySale';
    }
    return this.command === 'sale' && this.transferState?.delayedSettlement ? 'assetOwner.hints.investorSale' : null;
  }

  /** Explains why the action can not be done now. */
  get unavailableHint(): string {
    if (this.transferState?.transfersIncomplete) {
      return 'assetOwner.hints.transfersIncomplete';
    }
    return this.transferState?.delayedSettlement === null
      ? 'assetOwner.hints.settlementUnknown'
      : 'assetOwner.hints.notAvailable';
  }

  private get transferState(): AssetTransferState | undefined {
    return this.dataObject;
  }

  /**
   * The menu always offers Sell Loan. For a loan that settles through an intermediary the first
   * sale has to go to the intermediary, so Sell Loan opens that sale instead of a refused one.
   */
  private commandOf(action: string, state?: AssetTransferState): AssetTransferCommand | null {
    const accepted = state?.commands ?? [];
    let candidates: AssetTransferCommand[] = ['intermediarySale'];
    if (action === BUY_BACK_LOAN_ACTION) {
      candidates = ['buyback'];
    } else if (action === SELL_LOAN_ACTION) {
      candidates = [
        'sale',
        'intermediarySale'
      ];
    }
    return candidates.find((candidate) => accepted.includes(candidate)) ?? null;
  }

  /**
   * Creates the create close form.
   */
  createSaleLoanForm() {
    this.saleLoanForm = this.formBuilder.group({
      settlementDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      purchasePriceRatio: [
        '',
        [
          Validators.required,
          rangeValidator(0, 100)
        ]
      ],
      transferExternalId: '',
      ownerExternalId: [
        '',
        Validators.required
      ]
    });

    if (this.isBuyBack()) {
      this.saleLoanForm.removeControl('purchasePriceRatio');
      this.saleLoanForm.removeControl('ownerExternalId');
    }
  }

  submit() {
    if (!this.command || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    const saleLoanFormData = this.saleLoanForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevsettlementDate: Date = this.saleLoanForm.value.settlementDate;
    if (saleLoanFormData.settlementDate instanceof Date) {
      saleLoanFormData.settlementDate = this.dateUtils.formatDate(prevsettlementDate, dateFormat);
    }
    const data = {
      ...saleLoanFormData,
      dateFormat,
      locale
    };
    this.externalAssetOwnerService
      .executeExternalAssetOwnerLoanCommand(this.loanId, data, this.command)
      .pipe(
        finalize(() => {
          this.isSubmitting = false;
          this.changeDetector.markForCheck();
        })
      )
      .subscribe((response: any) => {
        this.gotoLoanView('external-asset-owner', response);
      });
  }
}
