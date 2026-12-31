/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SavingsAccountTransaction } from 'app/savings/models/savings-account-transaction.model';
import { environment } from '../../../../environments/environment';

/** Permissions to change a savings transaction. */
const CHANGE_PERMISSIONS = [
  'ALL_FUNCTIONS',
  'UNDOTRANSACTION_SAVINGSACCOUNT',
  'ADJUSTTRANSACTION_SAVINGSACCOUNT'
];

/**
 * Finds the withdrawals of a savings account that paid a client charge. Fineract refuses to undo or edit
 * them from the savings account: the charge payment has to be undone instead. A savings transaction does
 * not say so itself, so the client's transactions are read, only when needed and once per loaded list.
 *
 * Create it in an injection context, such as a field of the component that shows the transactions.
 */
export class ClientChargeWithdrawals {
  private clientsService = inject(ClientsService);
  private authenticationService = inject(AuthenticationService);

  /** Client that owns the savings account, or null for a group account. */
  private clientId: number | null = null;
  /** Client charge id per savings transaction id, or null until it is loaded. */
  private charges = signal<Map<number, number> | null>(null);
  private isLoading = signal(false);
  /** Whether the last request failed, so it is not known which withdrawals paid a charge. */
  readonly loadFailed = signal(false);
  private request?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  /** Starts over for the savings account of another client. */
  setClient(clientId: number | null | undefined): void {
    this.clientId = clientId ?? null;
    this.reset();
  }

  /** Forgets what was loaded, as newly loaded transactions may include payments made since. */
  reset(): void {
    this.request?.unsubscribe();
    this.charges.set(null);
    this.isLoading.set(false);
    this.loadFailed.set(false);
  }

  /**
   * Loads the charges when the transaction may have paid one and the user could change it. After a failed
   * request the transaction can still be changed, as before, and the next check asks again.
   */
  check(transaction: SavingsAccountTransaction): void {
    if (
      this.clientId == null ||
      this.charges() ||
      this.isLoading() ||
      !this.mayPayCharge(transaction) ||
      !this.canChangeTransactions()
    ) {
      return;
    }
    this.isLoading.set(true);
    this.loadFailed.set(false);
    this.request = this.clientsService.getChargesPaidFromSavings(this.clientId).subscribe({
      next: (charges) => {
        this.charges.set(charges);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.loadFailed.set(true);
      }
    });
  }

  /** Route of the client charge that the withdrawal paid, or null when it paid none. */
  chargeRoute(transaction: SavingsAccountTransaction): unknown[] | null {
    const chargeId = this.mayPayCharge(transaction) ? this.charges()?.get(transaction.id) : undefined;
    return chargeId === undefined ? null : [
          '/clients',
          this.clientId,
          'charges',
          chargeId
        ];
  }

  /** False for a withdrawal that paid a client charge, and while that is being checked. */
  canChange(transaction: SavingsAccountTransaction): boolean {
    return !this.chargeRoute(transaction) && !(this.isLoading() && this.mayPayCharge(transaction));
  }

  private mayPayCharge(transaction: SavingsAccountTransaction): boolean {
    const type = transaction.transactionType;
    return (
      !transaction.reversed &&
      !transaction.transfer &&
      (type?.withdrawal === true || type?.code === 'savingsAccountTransactionType.withdrawal')
    );
  }

  private canChangeTransactions(): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return CHANGE_PERMISSIONS.some((permission) => permissions.includes(permission));
  }
}
