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
import { ActivatedRoute, Router, RouterLinkActive, RouterLink, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';

/** Custom Dialogs */
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { CalculateInterestDialogComponent } from './custom-dialogs/calculate-interest-dialog/calculate-interest-dialog.component';
import { PostInterestDialogComponent } from './custom-dialogs/post-interest-dialog/post-interest-dialog.component';
import { ToggleWithholdTaxDialogComponent } from './custom-dialogs/toggle-withhold-tax-dialog/toggle-withhold-tax-dialog.component';

/** Custom Buttons Configuration */
import { SavingsButtonsConfiguration } from './savings-buttons.config';
import { canViewAcquisitionBoard } from './acquisition-status/acquisition-status.guard';
import { hasAliasPermission } from './aliases-tab/aliases.guard';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SavingsService } from '../savings.service';
import { withdrawableBalance } from '../shared/withdrawable-balance';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { Currency } from 'app/shared/models/general.model';
import { ChargeAppliesToCode } from 'app/products/charges/models/charge.model';
import { TranslateService } from '@ngx-translate/core';

/** Environment Configuration */
import { environment } from '../../../environments/environment';
import {
  MatCard,
  MatCardHeader,
  MatCardTitleGroup,
  MatCardMdImage,
  MatCardTitle,
  MatCardContent
} from '@angular/material/card';
import { MatTooltip } from '@angular/material/tooltip';
import { NgClass, CurrencyPipe } from '@angular/common';
import { LongTextComponent } from '../../shared/long-text/long-text.component';
import { AccountNumberComponent } from '../../shared/account-number/account-number.component';
import { MatIconButton } from '@angular/material/button';
import { MatMenuTrigger, MatMenu, MatMenuItem } from '@angular/material/menu';
import { MatIcon } from '@angular/material/icon';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTabNav, MatTabLink, MatTabNavPanel } from '@angular/material/tabs';
import { StatusLookupPipe } from '../../pipes/status-lookup.pipe';
import { StatusLabelPipe } from '../../pipes/status-label.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Savings Account View Component
 */
@Component({
  selector: 'mifosx-savings-account-view',
  templateUrl: './savings-account-view.component.html',
  styleUrls: ['./savings-account-view.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCardHeader,
    MatCardTitleGroup,
    MatCardMdImage,
    MatTooltip,
    MatCardTitle,
    NgClass,
    LongTextComponent,
    AccountNumberComponent,
    MatIconButton,
    MatMenuTrigger,
    MatIcon,
    FaIconComponent,
    MatMenu,
    MatMenuItem,
    MatTabNav,
    MatTabLink,
    RouterLinkActive,
    MatTabNavPanel,
    RouterOutlet,
    CurrencyPipe,
    StatusLookupPipe,
    StatusLabelPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsAccountViewComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private savingsService = inject(SavingsService);
  private translateService = inject(TranslateService);
  private authentication = inject(AuthenticationService);
  dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  /** Open message that offers to read the Force Withdrawal setting again. */
  private settingRetry: MatSnackBarRef<TextOnlySnackBar> | null = null;

  /** Savings Account Data */
  savingsAccountData: any;
  /** Savings Data Tables */
  savingsDatatables: any;
  /** Button Configurations */
  buttonConfig: SavingsButtonsConfiguration;
  /** Entity Type */
  entityType: string;

  isActive = false;
  /** Also before the activation, which is one of the stages that the tab follows. */
  showAcquisitionStatus = false;
  /** Also for a closed account, whose aliases can not be linked to another account until they are removed. */
  readonly showAliases = hasAliasPermission(this.authentication, 'READ_INTERID');
  currency: Currency;

  /**
   * Fetches savings account data from `resolve`
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {SavingsService} savingsService Savings Service
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { savingsAccountData: any; savingsDatatables: any }) => {
        this.savingsAccountData = data.savingsAccountData;
        this.currency = this.savingsAccountData.currency;
        this.savingsDatatables = data.savingsDatatables;
        // The router reuses this component for another account, whose tabs and actions may differ.
        this.setConditionalButtons();
        this.offerForceWithdrawal();
      });
    this.destroyRef.onDestroy(() => this.settingRetry?.dismiss());
    if (this.router.url.includes('clients')) {
      this.entityType = 'Client';
    } else if (this.router.url.includes('groups')) {
      this.entityType = 'Group';
    } else if (this.router.url.includes('centers')) {
      this.entityType = 'Center';
    }
  }

  /**
   * Adds Force Withdrawal to the menu when the global setting allows it.
   */
  private offerForceWithdrawal() {
    this.settingRetry?.dismiss();
    this.settingRetry = null;
    if (!this.isActive) {
      return;
    }
    const buttonConfig = this.buttonConfig;
    this.savingsService
      .getForceWithdrawalSetting()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((setting) => {
        // A late answer for the menu of the previous account says nothing about the current one.
        if (this.buttonConfig !== buttonConfig) {
          return;
        }
        if (setting.enabled) {
          buttonConfig.addForceWithdrawal();
          this.changeDetectorRef.markForCheck();
        } else if (setting.lookupFailed && this.mayForceWithdrawals()) {
          this.offerSettingRetry();
        }
      });
  }

  /** Without this message, a failed read would look as if forced withdrawals were turned off. */
  private offerSettingRetry() {
    this.settingRetry = this.snackBar.open(
      this.translateService.instant('labels.text.Forced withdrawal setting not loaded'),
      this.translateService.instant('labels.buttons.Retry'),
      { duration: 8000 }
    );
    this.settingRetry
      .onAction()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.offerForceWithdrawal());
  }

  /** The same rule as for the menu entry, so that other users do not see the message. */
  private mayForceWithdrawals(): boolean {
    const permissions = this.authentication.getCredentials()?.permissions ?? [];
    return (
      !environment.productionModeEnableRBAC ||
      permissions.includes('ALL_FUNCTIONS') ||
      permissions.includes('FORCE_WITHDRAWAL_SAVINGSACCOUNT')
    );
  }

  /**
   * Adds options to button config. conditionaly.
   */
  setConditionalButtons() {
    const status = this.savingsAccountData.status.value;
    this.isActive = status === 'Active';
    this.showAcquisitionStatus = !!this.savingsAccountData.clientId && canViewAcquisitionBoard(this.authentication);
    const subStatus = this.savingsAccountData.subStatus;
    this.buttonConfig = new SavingsButtonsConfiguration(status, subStatus);
    if (this.savingsAccountData.clientId) {
      this.buttonConfig.addOption({
        name: 'Transfer Funds',
        taskPermissionName: 'CREATE_ACCOUNTTRANSFER'
      });
    }
    if (this.savingsAccountData.externalId && environment.mifosInterbankTransfersEnabled) {
      this.buttonConfig.addOption({
        name: 'Interbank Transfer',
        taskPermissionName: 'CREATE_ACCOUNTTRANSFER'
      });
    }
    if (!this.savingsAccountData.fieldOfficerId) {
      this.buttonConfig.addOption({
        name: 'Assign Staff',
        taskPermissionName: 'UPDATESAVINGSOFFICER_SAVINGSACCOUNT'
      });
    } else {
      this.buttonConfig.addOption({
        name: 'Unassign Staff',
        taskPermissionName: 'REMOVESAVINGSOFFICER_SAVINGSACCOUNT'
      });
    }
    if (this.savingsAccountData.clientId && environment.mifosInterbankTransfersEnabled) {
      this.buttonConfig.addOption({
        name: 'Link to payment system',
        taskPermissionName: 'CREATE_ACCOUNTTRANSFER'
      });
    }
    const charges: any[] = this.savingsAccountData.charges ?? [];
    if (
      charges.some(
        (charge: any) => charge.isActive && charge.chargeTimeType?.code === ChargeAppliesToCode.ChargeTimeTypeAnnualFee
      )
    ) {
      this.buttonConfig.addOption({
        name: 'Apply Annual Fees',
        taskPermissionName: 'APPLYANNUALFEE_SAVINGSACCOUNT'
      });
    }
    if (this.savingsAccountData.taxGroup) {
      if (this.savingsAccountData.withHoldTax) {
        this.buttonConfig.addOption({
          name: 'Disable Withhold Tax',
          taskPermissionName: 'UPDATEWITHHOLDTAX_SAVINGSACCOUNT'
        });
      } else {
        this.buttonConfig.addOption({
          name: 'Enable Withhold Tax',
          taskPermissionName: 'UPDATEWITHHOLDTAX_SAVINGSACCOUNT'
        });
      }
    }
  }

  /**
   * Refetches data foe the component
   * TODO: Replace by a custom reload component instead of hard-coded back-routing.
   */
  private reload() {
    const url: string = this.router.url;
    const refreshUrl: string = this.router.url.slice(
      0,
      this.router.url.indexOf('savings-accounts') + 'savings-accounts'.length
    );
    this.router.navigateByUrl(refreshUrl, { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
  }

  /**
   * Performs action button/option action.
   * @param {string} name action name.
   */
  doAction(name: string) {
    switch (name) {
      case 'Approve':
      case 'Reject':
      case 'Deposit':
      case 'Activate':
      case 'Close':
      case 'Undo Approval':
      case 'Post Interest As On':
      case 'Assign Staff':
      case 'Add Charge':
      case 'Hold Amount':
      case 'Block Account':
      case 'Block Deposit':
      case 'Block Withdrawal':
      case 'Unassign Staff':
      case 'Link to payment system':
      case 'Withdrawn by Client':
      case 'Apply Annual Fees':
        this.router.navigate([`actions/${name}`], { relativeTo: this.route });
        break;
      case 'Withdrawal':
      case 'Force Withdrawal':
        this.router.navigate([`actions/${name}`], { relativeTo: this.route });
        break;
      case 'Modify Application':
        this.router.navigate(
          [
            '../',
            this.route.snapshot.paramMap.get('savingAccountId') || this.savingsAccountData.id,
            'edit'
          ],
          { relativeTo: this.route }
        );
        break;
      case 'Delete':
        this.deleteSavingsAccount();
        break;
      case 'Calculate Interest':
        this.calculateInterest();
        break;
      case 'Post Interest':
        this.postInterest();
        break;
      case 'Enable Withhold Tax':
        this.enableWithHoldTax();
        break;
      case 'Disable Withhold Tax':
        this.disableWithHoldTax();
        break;
      case 'Transfer Funds':
        const queryParams: any = {
          interbank: false,
          savingsId: this.savingsAccountData.id,
          accountType: 'fromsavings'
        };
        this.router.navigate(['transfer-funds/make-account-transfer'], {
          relativeTo: this.route,
          queryParams: queryParams,
          state: { balance: this.transferableBalance }
        });
        break;
      case 'Interbank Transfer': {
        const queryParams: any = { interbank: true, savingsId: this.savingsAccountData.id, accountType: 'interbank' };
        this.router.navigate(['transfer-funds/make-account-transfer'], {
          relativeTo: this.route,
          queryParams: queryParams,
          state: { balance: this.transferableBalance }
        });
        break;
      }
      case 'Unblock Account':
      case 'Unblock Deposit':
      case 'Unblock Withdrawal':
        this.unblockSavingsAccount(name);
        break;
    }
  }

  /** What a transfer can take. Without it the transfer page falls back to its template. */
  private get transferableBalance(): number | undefined {
    return withdrawableBalance(this.savingsAccountData);
  }

  /**
   * Deletes Savings Account.
   */
  private deleteSavingsAccount() {
    const deleteSavingsAccountDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `savings account with id: ${this.savingsAccountData.id}` }
    });
    deleteSavingsAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.delete) {
        this.savingsService.deleteSavingsAccount(this.savingsAccountData.id).subscribe(() => {
          this.router.navigate(['../../'], { relativeTo: this.route });
        });
      }
    });
  }

  /**
   * Calculates savings account's interest
   */
  private calculateInterest() {
    const calculateInterestAccountDialogRef = this.dialog.open(CalculateInterestDialogComponent);
    calculateInterestAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        this.savingsService
          .executeSavingsAccountCommand(this.savingsAccountData.id, 'calculateInterest', {})
          .subscribe(() => {
            this.reload();
          });
      }
    });
  }

  /**
   * Posts savings account's interest
   */
  private postInterest() {
    const postInterestAccountDialogRef = this.dialog.open(PostInterestDialogComponent);
    postInterestAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        this.savingsService
          .executeSavingsAccountCommand(this.savingsAccountData.id, 'postInterest', {})
          .subscribe(() => {
            this.reload();
          });
      }
    });
  }

  /**
   * Enables withhold tax for savings account.
   */
  private enableWithHoldTax() {
    const deleteSavingsAccountDialogRef = this.dialog.open(ToggleWithholdTaxDialogComponent, {
      data: { isEnable: true }
    });
    deleteSavingsAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        this.savingsService
          .executeSavingsAccountUpdateCommand(this.savingsAccountData.id, 'updateWithHoldTax', { withHoldTax: true })
          .subscribe(() => {
            this.reload();
          });
      }
    });
  }

  /**
   * Disables withhold tac for savings account
   */
  private disableWithHoldTax() {
    const disableWithHoldTaxDialogRef = this.dialog.open(ToggleWithholdTaxDialogComponent, {
      data: { isEnable: false }
    });
    disableWithHoldTaxDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        this.savingsService
          .executeSavingsAccountUpdateCommand(this.savingsAccountData.id, 'updateWithHoldTax', { withHoldTax: false })
          .subscribe(() => {
            this.reload();
          });
      }
    });
  }

  /**
   * Unblock Savings Account.
   */
  private unblockSavingsAccount(action: string) {
    const unblockSavingsAccountDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Savings Account'),
        dialogContext:
          this.translateService.instant('labels.dialogContext.Are you sure you want') +
          action +
          this.translateService.instant('this Savings Account')
      }
    });
    let command = 'unblock';
    if (action === 'Unblock Deposit') {
      command = 'unblockCredit';
    }
    if (action === 'Unblock Withdrawal') {
      command = 'unblockDebit';
    }
    unblockSavingsAccountDialogRef.afterClosed().subscribe((response: { confirm: any }) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        this.savingsService.executeSavingsAccountCommand(this.savingsAccountData.id, command, {}).subscribe(() => {
          this.reload();
        });
      }
    });
  }
}
