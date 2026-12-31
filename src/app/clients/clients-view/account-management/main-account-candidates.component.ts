/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { EMPTY, finalize, switchMap, tap } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { AccountManagementAccess } from './account-management-access.service';
import { MainAccountCandidate, MainAccountCandidates } from './account-management.model';
import { ClientSection, errorKey, positiveId, resource } from './account-management.state';
import { AccountMoneyPipe } from './account-money.pipe';
import { AccountRelationshipsService } from './account-relationships.service';
import { AccountStatusComponent } from './account-status.component';
import { ResourceStateComponent } from './resource-state.component';

/** Reasons the backend gives for an account that cannot be linked, or that is linked but cannot fund. */
export const MAIN_ACCOUNT_REASONS = [
  'ACCOUNT_CLOSED',
  'ACCOUNT_RETIRED',
  'GROUP_ACCOUNT',
  'PRODUCT_NOT_CONFIGURED',
  'PRODUCT_POLICY_NOT_EFFECTIVE',
  'PRODUCT_NOT_FOR_MAIN_ACCOUNTS',
  'PRODUCT_SETTINGS_CHANGED',
  'ACCOUNT_SETTINGS_DIFFER',
  'INTEREST_MODE_UNSUPPORTED',
  'BALANCE_ABOVE_MAXIMUM',
  'ANOTHER_ACCOUNT_OF_PRODUCT_OPEN',
  'MAIN_ACCOUNT_ALREADY_LINKED',
  'ACCOUNT_NOT_ACTIVE',
  'ACCOUNT_BLOCKED',
  'DEBITS_BLOCKED'
];
/** Reasons an administrator resolves in the savings product's Main Account policy. */
const PRODUCT_REASONS = [
  'PRODUCT_NOT_CONFIGURED',
  'PRODUCT_POLICY_NOT_EFFECTIVE',
  'PRODUCT_SETTINGS_CHANGED'
];

/**
 * Lists the customer's savings accounts as the backend assessed them for the Main Account role and links the one the
 * user picks. Nothing is ever preselected: the choice and its confirmation are always explicit.
 */
@Component({
  selector: 'mifosx-main-account-candidates',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    AccountMoneyPipe,
    AccountStatusComponent,
    ResourceStateComponent
  ],
  templateUrl: './main-account-candidates.component.html',
  styleUrls: [
    './account-management.component.scss',
    './main-account-candidates.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MainAccountCandidatesComponent extends ClientSection {
  private readonly access = inject(AccountManagementAccess);
  private readonly api = inject(AccountRelationshipsService);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);

  /** Emits after the backend confirmed the new relationship. */
  readonly linked = output<number>();
  /** Emits when the user follows a link away from the hosting screen, so it can keep unsaved entries. */
  readonly leave = output<void>();

  readonly candidates = resource<MainAccountCandidates>();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly main = computed(() => this.candidates().data?.accounts.find((account) => account.linked) ?? null);
  readonly linkable = computed(() => this.candidates().data?.accounts.filter((account) => account.linkable) ?? []);
  readonly others = computed(
    () => this.candidates().data?.accounts.filter((account) => !account.linked && !account.linkable) ?? []
  );
  readonly canOpenAccount = this.access.has('CREATE_SAVINGSACCOUNT');
  readonly canReadAccount = this.access.has('READ_SAVINGSACCOUNT');
  readonly canReadProduct = this.access.has('READ_SAVINGSPRODUCT');

  protected reset(): void {
    this.busy.set(false);
    this.error.set('');
    this.message.set('');
    this.candidates.set({ data: null, loading: false, error: null });
    if (positiveId(this.clientId)) this.load();
  }

  load(): void {
    this.read(this.candidates, this.api.candidates(this.clientId));
  }

  reasonKey(code: string): string {
    return 'AccountManagement.' + (MAIN_ACCOUNT_REASONS.includes(code) ? 'MainReason_' + code : 'MainReason_OTHER');
  }

  productIssue(account: MainAccountCandidate): boolean {
    return this.canReadProduct && account.linkBlockers.some((code) => PRODUCT_REASONS.includes(code));
  }

  link(account: MainAccountCandidate): void {
    const data = this.candidates().data;
    if (!data?.linkingPermitted || !account.linkable || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    const context = [
      this.translate.instant('AccountManagement.ConfirmLinkMain', {
        account: account.accountNo,
        product: account.productName,
        currency: account.currencyCode,
        client: this.clientId
      }),
      ...(account.requiresAdoption ? [this.translate.instant('AccountManagement.ConfirmAdoptMain')] : [])
    ].join(' ');
    // A customer change dismisses the dialog of the previous customer before any write can start.
    const ref = this.trackDialog(
      this.dialog.open(ConfirmationDialogComponent, {
        data: {
          heading: this.translate.instant('AccountManagement.LinkAsMain'),
          type: 'Strong',
          dialogContext: context
        }
      })
    );
    this.scoped(
      ref.afterClosed().pipe(
        switchMap((answer) =>
          answer?.confirm ? this.api.bind(this.clientId, account.savingsAccountId, account.requiresAdoption) : EMPTY
        ),
        finalize(() => this.busy.set(false))
      )
    ).subscribe({
      next: () => {
        this.message.set('AccountManagement.MainLinked');
        this.load();
        this.linked.emit(account.savingsAccountId);
      },
      error: (error) => {
        this.error.set(errorKey(error));
        this.reconcile(account.savingsAccountId);
      }
    });
  }

  /** After a failed link the host follows only a relationship that the backend confirms in a new assessment. */
  private reconcile(attempted: number): void {
    this.read(
      this.candidates,
      this.api.candidates(this.clientId).pipe(
        tap(({ accounts }) => {
          const main = accounts.find((account) => account.linked);
          if (!main) return;
          if (main.savingsAccountId === attempted) {
            this.error.set('');
            this.message.set('AccountManagement.MainLinked');
          }
          this.linked.emit(main.savingsAccountId);
        })
      )
    );
  }
}
