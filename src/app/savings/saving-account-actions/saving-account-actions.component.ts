/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Currency } from 'app/shared/models/general.model';
import { ApproveSavingsAccountComponent } from './approve-savings-account/approve-savings-account.component';
import { RejectSavingsAccountComponent } from './reject-savings-account/reject-savings-account.component';
import { ActivateSavingsAccountComponent } from './activate-savings-account/activate-savings-account.component';
import { UndoApprovalSavingsAccountComponent } from './undo-approval-savings-account/undo-approval-savings-account.component';
import { PostInterestAsOnSavingsAccountComponent } from './post-interest-as-on-savings-account/post-interest-as-on-savings-account.component';
import { SavingsAccountAssignStaffComponent } from './savings-account-assign-staff/savings-account-assign-staff.component';
import { SavingsAccountUnassignStaffComponent } from './savings-account-unassign-staff/savings-account-unassign-staff.component';
import { WithdrawByClientSavingsAccountComponent } from './withdraw-by-client-savings-account/withdraw-by-client-savings-account.component';
import { AddChargeSavingsAccountComponent } from './add-charge-savings-account/add-charge-savings-account.component';
import { SavingsAccountTransactionsComponent } from './savings-account-transactions/savings-account-transactions.component';
import { CloseSavingsAccountComponent } from './close-savings-account/close-savings-account.component';
import { ApplyAnnualFeesSavingsAccountComponent } from './apply-annual-fees-savings-account/apply-annual-fees-savings-account.component';
import { ManageSavingsAccountComponent } from './manage-savings-account/manage-savings-account.component';
import { LinkPaymentSystemComponent } from './link-payment-system/link-payment-system.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Savings account actions component.
 */
@Component({
  selector: 'mifosx-saving-account-actions',
  templateUrl: './saving-account-actions.component.html',
  styleUrls: ['./saving-account-actions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    ApproveSavingsAccountComponent,
    RejectSavingsAccountComponent,
    ActivateSavingsAccountComponent,
    UndoApprovalSavingsAccountComponent,
    PostInterestAsOnSavingsAccountComponent,
    SavingsAccountAssignStaffComponent,
    SavingsAccountUnassignStaffComponent,
    WithdrawByClientSavingsAccountComponent,
    AddChargeSavingsAccountComponent,
    SavingsAccountTransactionsComponent,
    CloseSavingsAccountComponent,
    ApplyAnnualFeesSavingsAccountComponent,
    ManageSavingsAccountComponent,
    LinkPaymentSystemComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingAccountActionsComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  /** Flag object to store possible actions and render appropriate UI to the user */
  actions: {
    Approve: boolean;
    Reject: boolean;
    Withdrawal: boolean;
    'Force Withdrawal': boolean;
    Deposit: boolean;
    Activate: boolean;
    Close: boolean;
    'Undo Approval': boolean;
    'Post Interest As On': boolean;
    'Assign Staff': boolean;
    'Add Charge': boolean;
    'Unassign Staff': boolean;
    'Withdrawn by Client': boolean;
    'Apply Annual Fees': boolean;
    'Hold Amount': boolean;
    'Block Account': boolean;
    'Unblock Account': boolean;
    'Block Deposit': boolean;
    'Unblock Deposit': boolean;
    'Block Withdrawal': boolean;
    'Unblock Withdrawal': boolean;
    'Link to payment system': boolean;
  } = {
    Approve: false,
    Reject: false,
    Withdrawal: false,
    'Force Withdrawal': false,
    Deposit: false,
    Activate: false,
    Close: false,
    'Undo Approval': false,
    'Post Interest As On': false,
    'Assign Staff': false,
    'Add Charge': false,
    'Unassign Staff': false,
    'Withdrawn by Client': false,
    'Apply Annual Fees': false,
    'Hold Amount': false,
    'Block Account': false,
    'Unblock Account': false,
    'Block Deposit': false,
    'Unblock Deposit': false,
    'Block Withdrawal': false,
    'Unblock Withdrawal': false,
    'Link to payment system': false
  };

  currency: Currency;
  /** Highest amount that can be held as a lien, or null when the account does not allow liens. */
  lienLimit: number | null = null;
  /** Whether the global setting allows forced withdrawals: this page can also be opened by its address. */
  forceWithdrawalEnabled = false;
  /** Whether that setting could not be read, for another reason than a missing permission. */
  forceWithdrawalLookupFailed = false;

  /**
   * @param {ActivatedRoute} route Activated Route
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { savingsAccountActionData: any }) => {
      if (data.savingsAccountActionData) {
        this.currency = data.savingsAccountActionData.currency;
        this.lienLimit = data.savingsAccountActionData.lienAllowed
          ? (data.savingsAccountActionData.maxAllowedLienLimit ?? 0)
          : null;
        const setting = data.savingsAccountActionData.forceWithdrawal?.setting;
        this.forceWithdrawalEnabled = setting?.enabled === true;
        this.forceWithdrawalLookupFailed = setting?.lookupFailed === true;
      }
    });
    const name = this.route.snapshot.params['name'] as string;
    if (name in this.actions) {
      this.actions[name as keyof typeof this.actions] = true;
    }
  }

  /** Opens this page again, so that its data is read again. */
  retry() {
    const url = this.router.url;
    const accountsUrl = url.slice(0, url.indexOf('savings-accounts') + 'savings-accounts'.length);
    this.router.navigateByUrl(accountsUrl, { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
  }
}
