/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Actions of a loan that move it to, between or back from external asset owners. */
export const SELL_LOAN_ACTION = 'Sell Loan';
export const SELL_TO_INTERMEDIARY_ACTION = 'Sell to Intermediary';
export const BUY_BACK_LOAN_ACTION = 'Buy Back Loan';

/** Commands of `/external-asset-owners/transfers`. */
export type AssetTransferCommand = 'sale' | 'intermediarySale' | 'buyback' | 'cancel';

/** Permission Fineract checks for each command. */
export const ASSET_TRANSFER_PERMISSIONS: Record<AssetTransferCommand, string> = {
  sale: 'SALE_LOAN',
  intermediarySale: 'INTERMEDIARYSALE_LOAN',
  buyback: 'BUYBACK_LOAN',
  cancel: 'CANCEL_ASSET_OWNER_TRANSACTION'
};

export const SETTLEMENT_MODEL_ATTRIBUTE = 'SETTLEMENT_MODEL';
export const DELAYED_SETTLEMENT = 'DELAYED_SETTLEMENT';

export type AssetTransferStatus =
  | 'PENDING'
  | 'PENDING_INTERMEDIATE'
  | 'ACTIVE'
  | 'ACTIVE_INTERMEDIATE'
  | 'BUYBACK'
  | 'BUYBACK_INTERMEDIATE'
  | 'DECLINED'
  | 'CANCELLED';

/** The fields of a Fineract `ExternalTransferData` that decide what can be done next. */
export interface AssetTransfer {
  transferId: number;
  status: AssetTransferStatus;
  effectiveTo?: string | number[];
  transferExternalId?: string;
  owner?: { externalId: string };
}

/** One page of the transfers of a loan. */
export interface AssetTransferPage {
  content?: AssetTransfer[];
  last?: boolean;
  number?: number;
  size?: number;
}

/** What Fineract accepts next for a loan, given its transfers and settlement model. */
export interface AssetTransferState {
  /** All transfers of the loan, the ones `current` and `commands` were worked out from. */
  transfers: AssetTransfer[];
  /** Whether the loan is sold through an intermediary, or null when that could not be read. */
  delayedSettlement: boolean | null;
  /** The latest transfer still in effect, or null when the lender owns the loan. */
  current: AssetTransfer | null;
  /** Commands Fineract accepts now. */
  commands: AssetTransferCommand[];
  /** True while a sale to, or a buyback from, an intermediary waits: Fineract can not cancel those. */
  waitingWithoutCancel: boolean;
  /** True when only some of the transfers could be read, so nothing can be worked out from them. */
  transfersIncomplete?: boolean;
}

/** One asset owner setting of a loan product. */
export interface AssetOwnerAttribute {
  attributeId?: number;
  attributeKey: string;
  attributeValue: string;
}

/** One asset owner setting that Fineract offers for loan products, with the values it takes. */
export interface AssetOwnerAttributeOption {
  attributeKey: string;
  attributeValues: string[];
  multiValue?: boolean;
}

/** The settings copied to a loan when it was first sold. */
export interface LoanAssetOwnerAttributes {
  loanId: number;
  hasLoanLevelCopy: boolean;
  attributes: AssetOwnerAttribute[];
}

/** The fields of a Fineract loan that the bulk sale shows. */
export interface ActiveLoan {
  id: number;
  accountNo: string;
  clientName?: string;
  group?: { name?: string };
  loanProductName?: string;
  currency?: { code?: string; decimalPlaces?: number };
  summary?: { principalOutstanding?: number };
}

/** One page of the active loans. */
export interface ActiveLoansPage {
  totalFilteredRecords: number;
  pageItems: ActiveLoan[];
}
