/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { Observable, of, from } from 'rxjs';
import { map, concatMap, tap, toArray } from 'rxjs/operators';
import { LoansService, LoanAccountPath } from '../loans.service';
import { Dates } from 'app/core/utils/dates';

/**
 * Service for managing loan penalty charges
 * Provides shared logic for loading, filtering, and managing penalties
 */
@Injectable({
  providedIn: 'root'
})
export class PenaltyManagementService {
  private loanService = inject(LoansService);
  private dateUtils = inject(Dates);

  /**
   * Load penalties for the loan
   * Penalties are charges calculated for installments in the payment schedule.
   * Each penalty charge has a dueDate that corresponds to an installment due date.
   * @param loanId The loan ID
   * @returns Observable of filtered and sorted penalties
   */
  loadPenalties(loanId: string): Observable<any[]> {
    return this.loanService.getLoanCharges(loanId).pipe(
      map((response: any) => {
        // Handle different response structures - could be array directly or wrapped
        let charges: any[] = [];
        if (Array.isArray(response)) {
          charges = response;
        } else if (response && Array.isArray(response.pageItems)) {
          charges = response.pageItems;
        } else if (response && Array.isArray(response.content)) {
          charges = response.content;
        } else if (response && Array.isArray(response.charges)) {
          charges = response.charges;
        } else if (response && response.data && Array.isArray(response.data)) {
          charges = response.data;
        }

        const filteredPenalties = this.filterPenaltyCharges(charges);
        // Clone items, normalize outstanding amount to number, and parse dueDate without mutating source objects.
        const parsedPenalties = filteredPenalties.map((penalty: any) => ({
          ...penalty,
          amountOutstanding: this.resolveOutstandingAmount(penalty),
          ...(penalty.dueDate ? { dueDate: this.dateUtils.parseDate(penalty.dueDate) } : {})
        }));
        // Sort chronologically with valid dates first and missing/invalid dates last.
        parsedPenalties.sort((a: any, b: any) => {
          const timeA = this.dueTimestamp(a?.dueDate);
          const timeB = this.dueTimestamp(b?.dueDate);
          if (timeA === timeB) {
            return 0;
          }
          return timeA - timeB;
        });
        return parsedPenalties;
      })
    );
  }

  /**
   * Filter penalty charges from all charges
   * Returns only penalty charges that are:
   * - Marked as penalties (penalty === true) or overdue charges
   * - Not already waived or paid
   * - Have outstanding amounts
   * These penalties are calculated for specific installments in the payment schedule.
   * @param charges Array of all charges
   * @returns Array of filtered penalty charges
   */
  filterPenaltyCharges(charges: any[]): any[] {
    if (!charges || !Array.isArray(charges)) {
      return [];
    }
    return charges.filter((charge: any) => {
      if (!charge) {
        return false;
      }
      // Check if it's a penalty charge
      const isPenalty =
        this.toBooleanFlag(charge.penalty) ||
        (charge.chargeTimeType &&
          (charge.chargeTimeType.value?.toLowerCase().includes('overdue') ||
            charge.chargeTimeType.code?.toLowerCase().includes('overdue') ||
            charge.chargeTimeType.id === 9)); // Overdue charge time type ID

      if (!isPenalty) {
        return false;
      }

      // Check if already waived or paid
      if (this.toBooleanFlag(charge.waived) || this.toBooleanFlag(charge.paid)) {
        return false;
      }

      // Check if has outstanding amount
      const outstanding = this.resolveOutstandingAmount(charge);
      return Number.isFinite(outstanding) && outstanding > 0;
    });
  }

  /**
   * Toggle select all penalties
   * @param selectAllPenalties Current state of select all checkbox
   * @param penalties Array of all penalties
   * @returns Object with updated selectAllPenalties state and selectedPenalties array
   */
  toggleSelectAllPenalties(
    selectAllPenalties: boolean,
    penalties: any[]
  ): { selectAllPenalties: boolean; selectedPenalties: number[] } {
    const validIds = this.extractValidPenaltyIds(penalties);
    const newSelectAll = !selectAllPenalties && validIds.length > 0;
    return {
      selectAllPenalties: newSelectAll,
      selectedPenalties: newSelectAll ? validIds : []
    };
  }

  /**
   * Toggle individual penalty selection
   * @param penaltyId The penalty ID to toggle
   * @param selectedPenalties Current array of selected penalty IDs
   * @param penalties Array of all penalties
   * @returns Object with updated selectedPenalties array and selectAllPenalties state
   */
  togglePenaltySelection(
    penaltyId: number,
    selectedPenalties: number[],
    penalties: any[]
  ): { selectedPenalties: number[]; selectAllPenalties: boolean } {
    const validIds = this.extractValidPenaltyIds(penalties);
    const validIdSet = new Set(validIds);
    const currentSet = new Set(
      (Array.isArray(selectedPenalties) ? selectedPenalties : []).filter((id) => validIdSet.has(id))
    );
    if (validIdSet.has(penaltyId)) {
      if (currentSet.has(penaltyId)) {
        currentSet.delete(penaltyId);
      } else {
        currentSet.add(penaltyId);
      }
    }
    return {
      selectedPenalties: [...currentSet],
      selectAllPenalties: validIds.length > 0 && validIds.every((id) => currentSet.has(id))
    };
  }

  /**
   * Check if penalty is selected
   * @param penaltyId The penalty ID to check
   * @param selectedPenalties Array of selected penalty IDs
   * @returns True if penalty is selected
   */
  isPenaltySelected(penaltyId: number, selectedPenalties: number[]): boolean {
    return Array.isArray(selectedPenalties) && selectedPenalties.includes(penaltyId);
  }

  /**
   * Get penalty display key or plain text for translation/output
   * Normalizes common backend values (like MORA / labels.inputs.*) to translation keys
   * @param penalty The penalty object
   * @returns Translation key or plain text
   */
  getPenaltyDisplayKey(penalty: any): string {
    if (!penalty) {
      return 'labels.inputs.Overdue Fees';
    }

    const rawName = (penalty.name || penalty.chargeTimeType?.value || 'Overdue Fees').toString().trim();
    const upperName = rawName.toUpperCase();

    // Handle known aliases from backend
    if (upperName === 'MORA' || upperName === 'OVERDUE') {
      return 'labels.inputs.Overdue';
    }
    if (upperName === 'OVERDUE FEES') {
      return 'labels.inputs.Overdue Fees';
    }

    // Pass through existing translation keys (labels.*)
    if (rawName.startsWith('labels.')) {
      return rawName;
    }

    // Fall back to the raw name (translate pipe will no-op if not a key)
    return rawName;
  }

  /**
   * Waive selected penalties for a loan
   * Uses the existing executeLoansAccountChargesCommand API with 'waive' command
   * @param loanAccountPath The loan account path for the waive command
   * @param loanId The loan ID
   * @param penaltyIds Array of penalty/charge IDs to waive
   * @param onWaived Called with each penalty ID once Fineract accepts its waive, also when a later waive fails
   * @returns Observable that completes when all penalties are waived
   */
  waivePenalties(
    loanAccountPath: LoanAccountPath,
    loanId: string,
    penaltyIds: number[],
    onWaived?: (penaltyId: number) => void
  ): Observable<any[]> {
    const uniqueIds = Array.isArray(penaltyIds)
      ? [...new Set(penaltyIds.filter((id) => Number.isSafeInteger(id) && id > 0))]
      : [];
    if (uniqueIds.length === 0) {
      return of([]);
    }

    // Process waive requests sequentially to avoid race conditions.
    // Each waive modifies the loan state on the backend, so the next
    // request must wait for the previous one to complete.
    return from(uniqueIds).pipe(
      concatMap((chargeId: number) =>
        this.loanService
          .executeLoansAccountChargesCommand(loanAccountPath, loanId, 'waive', {}, chargeId)
          .pipe(tap(() => onWaived?.(chargeId)))
      ),
      toArray()
    );
  }

  private resolveOutstandingAmount(charge: any): number {
    const rawOutstanding =
      charge.amountOutstanding !== null && charge.amountOutstanding !== undefined && charge.amountOutstanding !== ''
        ? charge.amountOutstanding
        : charge.amount;
    return Number(rawOutstanding);
  }

  private toBooleanFlag(value: unknown): boolean {
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      return value.trim().toLowerCase() === 'true';
    }
    return false;
  }

  private dueTimestamp(value: unknown): number {
    if (!(value instanceof Date)) {
      return Number.POSITIVE_INFINITY;
    }
    const time = value.getTime();
    return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
  }

  private extractValidPenaltyIds(penalties: any[]): number[] {
    if (!Array.isArray(penalties)) {
      return [];
    }
    return [
      ...new Set(
        penalties.map((penalty: any) => penalty?.id).filter((id): id is number => Number.isSafeInteger(id) && id > 0)
      )
    ];
  }
}
