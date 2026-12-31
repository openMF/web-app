/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable } from '@angular/core';
import { AssetTransfer, AssetTransferCommand, AssetTransferState } from '../models/external-asset-owner.model';

@Injectable({
  providedIn: 'root'
})
export class ExternalAssetOwner {
  defaultDate = '9999-12-31';

  /** Translation key of a transfer status, telling a buyback that still waits from one that is done. */
  statusLabel(item: any): string {
    return `assetOwner.status.${this.isBuyBackPending(item) ? `${item.status}_WAITING` : item.status}`;
  }

  itemStatus(status: string): string {
    // Each intermediary status has the colour of its direct counterpart.
    return 'status-' + status.toLowerCase().replace('_intermediate', '');
  }

  isPending(item: any): boolean {
    return item.status === 'PENDING' || item.status === 'PENDING_INTERMEDIATE';
  }

  /** Whether the transfer never moved the loan, so it has no journal entries. */
  hasNoJournalEntries(item: any): boolean {
    return (
      this.isPending(item) || item.status === 'CANCELLED' || item.status === 'DECLINED' || this.isBuyBackPending(item)
    );
  }

  isBuyBackPending(item: any): boolean {
    return (
      (item.status === 'BUYBACK' || item.status === 'BUYBACK_INTERMEDIATE') &&
      this.isoDate(item.effectiveTo) === this.defaultDate
    );
  }

  /** Fineract cancels a waiting sale or buyback, but not one with an intermediary. */
  canBeCancelled(item: any): boolean {
    return (
      (item?.status === 'PENDING' || item?.status === 'BUYBACK') && this.isoDate(item.effectiveTo) === this.defaultDate
    );
  }

  /**
   * Works out what Fineract accepts next for a loan.
   *
   * Fineract decides by the transfers still in effect. With the default settlement a loan is
   * sold straight to its owner. With delayed settlement it goes to an intermediary first, and
   * only a loan held by the intermediary can be sold to the investor.
   * @param transfers All transfers of the loan.
   * @param delayedSettlement Whether the settlement model of the loan is delayed settlement. Null
   *   when it could not be read: then only what does not depend on it is offered.
   */
  transferState(transfers: AssetTransfer[], delayedSettlement: boolean | null): AssetTransferState {
    const effective = (transfers ?? [])
      .filter((transfer) => this.isoDate(transfer.effectiveTo) === this.defaultDate)
      .sort((a, b) => b.transferId - a.transferId);
    const current = effective[0] ?? null;
    const waiting = current !== null && (this.isPending(current) || this.isBuyBackPending(current));
    const cancellable = this.canBeCancelled(current);

    let commands: AssetTransferCommand[] = [];
    if (cancellable) {
      commands = ['cancel'];
    } else if (!waiting && delayedSettlement !== null) {
      commands = this.commandsOf(current, delayedSettlement);
    } else if (current?.status === 'ACTIVE') {
      // Fineract accepts a buyback from the investor with either settlement model.
      commands = ['buyback'];
    }
    return {
      transfers: transfers ?? [],
      delayedSettlement,
      current,
      commands,
      waitingWithoutCancel: waiting && !cancellable
    };
  }

  private commandsOf(current: AssetTransfer | null, delayedSettlement: boolean): AssetTransferCommand[] {
    const firstSale: AssetTransferCommand = delayedSettlement ? 'intermediarySale' : 'sale';
    switch (current?.status) {
      case undefined:
        return [firstSale];
      case 'ACTIVE':
        return [
          firstSale,
          'buyback'
        ];
      case 'ACTIVE_INTERMEDIATE':
        return delayedSettlement ? [
              'sale',
              'buyback'
            ] : [];
      default:
        return [];
    }
  }

  /** Dates come from Fineract as `yyyy-MM-dd` or as `[year, month, day]`. */
  private isoDate(date: string | number[] | undefined): string {
    return Array.isArray(date) ? date.map((part) => String(part).padStart(2, '0')).join('-') : (date ?? '');
  }
}
