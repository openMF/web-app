/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationExtras, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

/** rxjs Imports */
import { catchError, finalize } from 'rxjs/operators';
import { of } from 'rxjs';

/** Custom Services */
import { LoansService } from '../loans.service';
import { ErrorHandlerService } from 'app/core/error-handler/error-handler.service';

/** Custom Buttons Configuration */
import { LoansAccountButtonConfiguration } from './loan-accounts-button-config';
import {
  MODIFY_APPROVED_AMOUNT_ACTION,
  MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION
} from '../models/loan-approved-amount.model';
import {
  REFUND_ADVANCE_PAYMENT_ACTION,
  REFUND_BY_CASH_PERMISSION,
  REFUND_BY_TRANSFER_PERMISSION
} from 'app/loans/models/loan-advance-refund.model';
import { refundableAdvance } from './loan-account-actions/refund-advance-payment/advance-refund';

/** Dialog Components */
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog/confirmation-dialog.component';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import {
  WorkingCapitalUndoChargeOffDialogComponent,
  WorkingCapitalUndoChargeOffDialogResult,
  buildWorkingCapitalUndoChargeOffPayload
} from './working-capital/loan-account-actions/undo-charge-off-dialog/undo-charge-off-dialog.component';
import {
  WorkingCapitalMarkAsFraudDialogComponent,
  WorkingCapitalMarkAsFraudDialogData,
  WorkingCapitalMarkAsFraudDialogResult
} from './working-capital/loan-account-actions/mark-as-fraud-dialog/mark-as-fraud-dialog.component';
import { hasChargeAmortization } from '../models/loan-charge-amortization.model';
import { LoanStatus } from '../models/loan-status.model';
import { mapWorkingCapitalWriteOffBalance } from '../models/working-capital/working-capital-loan-account.model';
import { Currency } from 'app/shared/models/general.model';
import { SettingsService } from 'app/settings/settings.service';
import { DelinquencyPausePeriod } from '../models/loan-account.model';
import { TranslateService } from '@ngx-translate/core';
import { LoanTransaction } from 'app/products/loan-products/models/loan-account.model';
import { OptionData } from 'app/shared/models/option-data.model';
import { AccountHeaderComponent } from '../../shared/account-header/account-header.component';
import { SvgIconComponent } from '../../shared/svg-icon/svg-icon.component';
import { MatTooltip } from '@angular/material/tooltip';
import { NgClass, CurrencyPipe } from '@angular/common';
import { LongTextComponent } from '../../shared/long-text/long-text.component';
import { AccountNumberComponent } from '../../shared/account-number/account-number.component';
import { ExternalIdentifierComponent } from '../../shared/external-identifier/external-identifier.component';
import { MatIconButton } from '@angular/material/button';
import { MatMenuTrigger, MatMenu, MatMenuItem } from '@angular/material/menu';
import { MatIcon } from '@angular/material/icon';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTabNav, MatTabLink, MatTabNavPanel } from '@angular/material/tabs';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { StatusLookupPipe } from '@pipes/status-lookup.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProducts } from 'app/products/loan-products/loan-products';
import { LoanProductBaseComponent } from 'app/products/loan-products/common/loan-product-base.component';
import { AnpaAccessService } from '../services/anpa-access.service';
import { SystemService } from 'app/system/system.service';
import { environment } from 'environments/environment';

@Component({
  selector: 'mifosx-loans-view',
  templateUrl: './loans-view.component.html',
  styleUrls: ['./loans-view.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    AccountHeaderComponent,
    SvgIconComponent,
    MatTooltip,
    NgClass,
    LongTextComponent,
    AccountNumberComponent,
    ExternalIdentifierComponent,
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
    DateFormatPipe,
    FormatNumberPipe,
    StatusLookupPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoansViewComponent extends LoanProductBaseComponent implements OnInit {
  readonly anpaAccess = inject(AnpaAccessService);
  protected readonly hasChargeAmortization = hasChargeAmortization;
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  loansService = inject(LoansService);
  private translateService = inject(TranslateService);
  private settingsService = inject(SettingsService);
  private errorHandler = inject(ErrorHandlerService);
  private systemService = inject(SystemService);
  dialog = inject(MatDialog);

  /** Loan Details Data */
  loanDetailsData: any;
  /** Loan Datatables */
  loanDatatables: any[] = [];
  /** Whether datatable filtering has completed */
  datatablesReady = false;
  /** loan Arrears Delinquency config value */
  loanDisplayArrearsDelinquency = 0;
  /** Status */
  status: string;
  entityType: string;
  /** Loan Id */
  loanId: number;
  /** Client Id */
  clientId: number;
  /** Button Configuration */
  buttonConfig: LoansAccountButtonConfiguration;
  /** Disburse Transaction number */
  disburseTransactionNo = 0;

  loanDelinquencyClassificationStyle = '';
  loanStatus: LoanStatus;
  loanSubStatus: OptionData | null = null;
  currency: Currency;
  loanReAged = false;
  loanReAmortized = false;

  get npaAccountingEnabled(): boolean {
    return environment.enableNpaAccounting;
  }

  constructor() {
    super();
    this.loanProductService.initialize(LoanProductBaseComponent.resolveProductTypeDefault(this.route, 'loan'));

    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { loanDetailsData: any }) => {
      this.loanDetailsData = data.loanDetailsData;
      if (!this.loanDetailsData.loanProductName) {
        this.loanDetailsData.loanProductName = this.loanDetailsData.product?.name;
      }
      this.loanStatus = this.loanDetailsData.status;
      // The action menu is rebuilt at the end of this block, so the status it
      // reads has to come from the details that were just resolved: ngOnInit
      // does not run again when the route reuses this component.
      this.status = this.loanDetailsData.status?.value;
      this.currency = this.loanDetailsData.currency;
      if (this.loanProductService.isLoanProduct) {
        this.loanSubStatus = this.loanDetailsData.subStatus === undefined ? null : this.loanDetailsData.subStatus;
        if (this.loanStatus.active) {
          this.loanDetailsData.transactions.forEach((lt: LoanTransaction) => {
            if (!lt.manuallyReversed) {
              if (lt.type.reAge) {
                this.loanReAged = true;
              } else if (lt.type.reAmortize) {
                this.loanReAmortized = true;
              }
            }
          });
        }
      }
      this.loadDeferredRouteData();
      this.setConditionalButtons();
    });
    this.loanId = this.route.snapshot.params['loanId'];
  }

  /**
   * Loads account metadata that is not required to activate the General route.
   * This keeps the account header and General tab responsive while the optional
   * datatable navigation and arrears display configuration are retrieved.
   * The page is already drawn by then, so each answer has to ask for a redraw.
   */
  loadDeferredRouteData(): void {
    this.datatablesReady = false;
    const appTable = this.loanProductService.isWorkingCapital ? 'm_wc_loan' : 'm_loan';

    this.loansService
      .getLoanDataTables(appTable)
      .pipe(
        catchError(() => of([])),
        finalize(() => this.changeDetectorRef.markForCheck()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((loanDatatables: any) => {
        this.loanDatatables = loanDatatables || [];

        if (this.loanProductService.isLoanProduct) {
          this.filterDatatablesByProduct();
        } else {
          this.datatablesReady = true;
        }
      });

    this.systemService
      .getConfigurationByName('loan-arrears-delinquency-display-data')
      .pipe(
        catchError(() => of({ value: 0 })),
        finalize(() => this.changeDetectorRef.markForCheck()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((loanArrearsDelinquencyConfig) => {
        this.loanDisplayArrearsDelinquency = loanArrearsDelinquencyConfig?.value || 0;
      });
  }

  ngOnInit() {
    this.route.params.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (this.loanId != params['loanId']) {
        this.loanId = params['loanId'];
        this.reload();
      }
    });
    this.status = this.loanDetailsData?.status?.value;
    this.loanStatus = this.loanDetailsData?.status;
    this.loanSubStatus = this.loanDetailsData?.subStatus === undefined ? null : this.loanDetailsData?.subStatus;
    if (this.loanStatus?.active && this.loanDetailsData?.multiDisburseLoan) {
      if (this.loanDetailsData && this.loanDetailsData.transactions) {
        this.loanDetailsData.transactions.forEach((transaction: any) => {
          if (transaction.type.disbursement) {
            this.disburseTransactionNo++;
          }
        });
      }
    }
    this.setConditionalButtons();
    // A JLG loan belongs to a client in a group, so the borrower is the client even when opened from the group.
    if (this.loanDetailsData.clientName || this.router.url.includes('clients')) {
      this.entityType = 'Client';
    } else if (this.router.url.includes('groups')) {
      this.entityType = 'Group';
    } else if (this.router.url.includes('centers')) {
      this.entityType = 'Center';
    }
    this.loanDelinquencyClassification();
  }

  /**
   * Filter datatables based on entity datatable checks configuration.
   * Only shows datatables that are linked to the current loan's product.
   *
   * Logic:
   * - If a datatable has product-specific entity checks for ANY loan product,
   *   it is only shown for products where it is explicitly configured.
   * - If a datatable has NO product-specific entity checks at all,
   *   it is shown for all products (backward compatibility).
   */
  filterDatatablesByProduct(): void {
    this.datatablesReady = false;

    if (!this.loanDatatables || this.loanDatatables.length === 0) {
      this.datatablesReady = true;
      return;
    }

    const loanProductId = this.loanDetailsData?.loanProductId;

    if (!loanProductId || loanProductId <= 0) {
      this.datatablesReady = true;
      return; // Keep all datatables if product ID is not available or invalid
    }

    const entityChecks$ = this.loansService
      .getEntityDataTableChecks()
      .pipe(finalize(() => this.changeDetectorRef.markForCheck()));
    entityChecks$.subscribe({
      next: (response: any) => {
        const entityChecks = response?.pageItems || [];

        // Get all entity checks for the m_loan entity
        const loanEntityChecks = entityChecks.filter((check: any) => check.entity === 'm_loan');

        if (loanEntityChecks.length === 0) {
          this.datatablesReady = true;
          return; // No entity datatable checks configured at all, keep all datatables
        }

        // Collect datatable names that have product-specific configurations (for ANY product)
        const productSpecificDatatables = new Set<string>(
          loanEntityChecks
            .filter((check: any) => check.productId && check.productId > 0)
            .map((check: any) => check.datatableName)
        );

        // Collect datatable names allowed for the current product
        const allowedForCurrentProduct = new Set<string>(
          loanEntityChecks
            .filter((check: any) => check.productId === loanProductId)
            .map((check: any) => check.datatableName)
        );

        // Filter: keep a datatable if:
        // 1. It has no product-specific configuration anywhere → show for all products
        // 2. It is explicitly configured for the current product
        this.loanDatatables = this.loanDatatables.filter((datatable: any) => {
          const tableName = datatable.registeredTableName;
          if (!productSpecificDatatables.has(tableName)) {
            return true;
          }
          return allowedForCurrentProduct.has(tableName);
        });
        this.datatablesReady = true;
      },
      error: () => {
        // If API fails, keep all datatables (fallback to current behavior)
        this.datatablesReady = true;
      }
    });
  }

  // Defines the buttons based on the status of the loan account
  setConditionalButtons() {
    if (!this.loanDetailsData) {
      return;
    }
    this.buttonConfig = new LoansAccountButtonConfiguration(
      this.loanProductService.isWorkingCapital,
      this.status,
      this.loanSubStatus
    );
    if (this.canShowWorkingCapitalDiscountUpdate()) {
      this.buttonConfig.addButton({
        name: 'Discount Fee',
        icon: 'edit',
        taskPermissionName: 'UPDATEDISCOUNT_WORKINGCAPITALLOAN'
      });
    }
    // Fineract changes these amounts only once the loan is approved, and only while it can still
    // be disbursed: on an approved or an active loan.
    if (this.loanProductService.isLoanProduct && (this.status === 'Approved' || this.status === 'Active')) {
      this.buttonConfig.addOption({
        name: MODIFY_APPROVED_AMOUNT_ACTION,
        icon: 'edit',
        taskPermissionName: 'UPDATE_APPROVED_AMOUNT_LOAN'
      });
      this.buttonConfig.addOption({
        name: MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION,
        icon: 'edit',
        taskPermissionName: 'UPDATE_LOAN_AVAILABLE_DISBURSEMENT_AMOUNT'
      });
    }

    // The Working Capital API has no loan officer command, and the term loan one
    // would change the term loan that has the same id.
    if (this.status === 'Submitted and pending approval') {
      if (this.loanProductService.isLoanProduct) {
        this.buttonConfig.addOption({
          name: this.loanDetailsData.loanOfficerName ? 'Change Loan Officer' : 'Assign Loan Officer',
          icon: 'user-tie',
          taskPermissionName: 'UPDATELOANOFFICER_LOAN'
        });
      }

      if (this.loanProductService.isLoanProduct && this.loanDetailsData.isVariableInstallmentsAllowed) {
        this.buttonConfig.addOption({
          name: 'Edit Repayment Schedule',
          icon: 'edit',
          taskPermissionName: 'CREATESCHEDULEEXCEPTIONS_LOAN'
        });
      }
    } else if (this.status === 'Approved' && this.loanProductService.isLoanProduct) {
      this.buttonConfig.addButton({
        name: this.loanDetailsData.loanOfficerName ? 'Change Loan Officer' : 'Assign Loan Officer',
        icon: 'user-tie',
        taskPermissionName: 'UPDATELOANOFFICER_LOAN'
      });
    } else if (this.status === 'Active') {
      if (this.loanProductService.isLoanProduct && this.loanDetailsData.enableBuyDownFee) {
        this.buttonConfig.addButton({
          name: 'Buy Down Fee',
          icon: 'plus',
          taskPermissionName: 'BUYDOWNFEE_LOAN'
        });
      }
      if (this.loanProductService.isLoanProduct && this.loanDetailsData.enableIncomeCapitalization) {
        this.buttonConfig.addButton({
          name: 'Capitalized Income',
          icon: 'coins',
          taskPermissionName: 'CAPITALIZEDINCOME_LOAN'
        });
      }

      if (this.loanDetailsData.canDisburse || this.loanDetailsData.multiDisburseLoan) {
        this.buttonConfig.addButton({
          name: 'Disburse',
          icon: 'hand-holding-usd',
          taskPermissionName: 'DISBURSE_LOAN'
        });
      }
      if (this.loanProductService.isLoanProduct && this.loanDetailsData.canDisburse) {
        this.buttonConfig.addButton({
          name: 'Disburse to Savings',
          icon: 'piggy-bank',
          taskPermissionName: 'DISBURSETOSAVINGS_LOAN'
        });
      }
      if (
        this.loanProductService.isLoanProduct &&
        this.loanDetailsData.multiDisburseLoan &&
        this.disburseTransactionNo > 1
      ) {
        this.buttonConfig.addButton({
          name: 'Undo Last Disbursal',
          icon: 'undo',
          taskPermissionName: 'DISBURSALLASTUNDO_LOAN'
        });
      }
      // An interest pause suspends interest accrual, which the backend only
      // accepts on a loan that recalculates interest: without it the request is
      // rejected with loan.must.have.recalculate.interest.enabled.
      if (this.loanProductService.isLoanProduct && this.loanDetailsData.isInterestRecalculationEnabled) {
        this.buttonConfig.addButton({
          name: 'Add Interest Pause',
          icon: 'calendar',
          taskPermissionName: 'CREATE_INTEREST_PAUSE'
        });
      }
      // Fineract refunds only what was paid on installments that are not past due yet. An overpaid
      // loan has its own Credit Balance Refund and Transfer Funds actions.
      if (this.loanProductService.isLoanProduct && refundableAdvance(this.loanDetailsData) > 0) {
        this.buttonConfig.addButton({
          name: REFUND_ADVANCE_PAYMENT_ACTION,
          icon: 'coins',
          taskPermissionName: this.loanDetailsData.clientId != null ? [
                  REFUND_BY_CASH_PERMISSION,
                  REFUND_BY_TRANSFER_PERMISSION
                ] : REFUND_BY_CASH_PERMISSION
        });
      }
      // loan officer not assigned to loan, below logic
      // helps to display otherwise not
      if (this.loanProductService.isLoanProduct && !this.loanDetailsData.loanOfficerName) {
        this.buttonConfig.addButton({
          name: 'Assign Loan Officer',
          icon: 'user-tie',
          taskPermissionName: 'UPDATELOANOFFICER_LOAN'
        });
      }

      // Any active loan with a balance can be paid off, so this is unconditional.
      // Working Capital declares its own Prepay Loan entry in the button
      // configuration, with the Working Capital repayment permission.
      if (this.loanProductService.isLoanProduct) {
        this.buttonConfig.addButton({
          name: 'Prepay Loan',
          icon: 'coins',
          taskPermissionName: 'REPAYMENT_LOAN'
        });
      }

      // Allow ChargeOff only If there loan is not already ChargeOff
      if (this.loanProductService.isLoanProduct) {
        if (!this.loanDetailsData.chargedOff) {
          this.buttonConfig.addButton({
            name: 'Charge-Off',
            icon: 'coins',
            taskPermissionName: 'CHARGEOFF_LOAN'
          });
        } else {
          this.buttonConfig.addButton({
            name: 'Undo Charge-Off',
            icon: 'undo',
            taskPermissionName: 'UNDOCHARGEOFF_LOAN'
          });
        }

        // Allow Re-Ageing only when there is not any Re-Age transaction
        if (!this.loanReAged) {
          this.buttonConfig.addButton({
            name: 'Re-Age',
            icon: 'calendar',
            taskPermissionName: 'REAGE_LOAN'
          });
        } else {
          this.buttonConfig.addButton({
            name: 'Undo Re-Age',
            icon: 'undo',
            taskPermissionName: 'UNDO_REAGE_LOAN'
          });
        }

        if (!this.loanReAmortized) {
          this.buttonConfig.addButton({
            name: 'Re-Amortize',
            icon: 'calendar-alt',
            taskPermissionName: 'REAMORTIZE_LOAN'
          });
        } else {
          this.buttonConfig.addButton({
            name: 'Undo Re-Amortize',
            icon: 'undo',
            taskPermissionName: 'UNDO_REAMORTIZE_LOAN'
          });
        }
      }

      // Allow Charge-Off only if the Working Capital loan is not already charged off
      if (this.loanProductService.isWorkingCapital) {
        if (!this.loanDetailsData.chargedOff) {
          this.buttonConfig.addButton({
            name: 'Charge-Off',
            icon: 'coins',
            taskPermissionName: 'CHARGEOFF_WORKINGCAPITALLOAN'
          });
        } else {
          this.buttonConfig.addButton({
            name: 'Undo Charge-Off',
            icon: 'undo',
            taskPermissionName: 'UNDOCHARGEOFF_WORKINGCAPITALLOAN'
          });
        }
      }

      // Only Available when Near Breach is set in the Loan
      if (this.loanProductService.isWorkingCapital && this.loanDetailsData?.nearBreach != null) {
        this.buttonConfig.addButton({
          name: 'Update Near Breach',
          icon: 'not-equal',
          taskPermissionName: 'CREATE_WC_NEAR_BREACH_ACTION'
        });
      }

      // Only Available when Breach is set in the Loan
      if (this.loanProductService.isWorkingCapital && this.loanDetailsData?.breach != null) {
        this.buttonConfig.addButton({
          name: 'Update Breach',
          icon: 'not-equal',
          taskPermissionName: 'CREATE_WC_BREACH_ACTION'
        });
      }
    } else if (
      this.loanProductService.isLoanProduct &&
      (this.status === 'Closed (obligations met)' || this.status === 'Overpaid')
    ) {
      if (this.loanDetailsData.multiDisburseLoan) {
        this.buttonConfig.addButton({
          name: 'Disburse',
          icon: 'hand-holding-usd',
          taskPermissionName: 'DISBURSE_LOAN'
        });
      }
      if (LoanProducts.isAdvancedPaymentAllocationStrategy(this.loanDetailsData.transactionProcessingStrategyCode)) {
        this.buttonConfig.addButton({
          name: 'Reschedule',
          icon: 'calendar',
          taskPermissionName: 'CREATE_RESCHEDULELOAN'
        });
      }
    }

    // Recovery gating for a written-off Working Capital loan. Both rules read
    // the same figures, so they are mapped once here.
    if (this.loanProductService.isWorkingCapital && this.status === 'Closed (written off)') {
      const writeOffBalance = mapWorkingCapitalWriteOffBalance(this.loanDetailsData.balance);
      if (writeOffBalance) {
        if (writeOffBalance.writtenOffOutstanding <= 0) {
          this.buttonConfig.disableButton('Recovery Payment', 'tooltips.Nothing left to recover');
        }
        // Undoing the write-off would restore the full balance while the money
        // already recovered stays booked as income: the same money counted twice.
        if (writeOffBalance.totalRecovered > 0) {
          this.buttonConfig.disableButton('Undo Write-off', 'tooltips.Reverse the recovery payments first');
        }
      }
    }

    // Fraud flag for Working Capital loans. It sits outside the status branches
    // above because the backend only restricts marking: the loan must be active
    // to be flagged, but clearing the flag stays valid in every status, and
    // hiding it elsewhere would strand a loan that was flagged by mistake.
    if (this.loanProductService.isWorkingCapital) {
      if (this.loanDetailsData.fraud) {
        this.buttonConfig.addButton({
          name: 'Unmark as Fraud',
          icon: 'user-shield',
          taskPermissionName: 'SETFRAUD_WORKINGCAPITALLOAN'
        });
      } else if (this.status === 'Active') {
        this.buttonConfig.addButton({
          name: 'Mark as Fraud',
          icon: 'user-shield',
          taskPermissionName: 'SETFRAUD_WORKINGCAPITALLOAN'
        });
      }
    }
  }

  /**
   * Whether the account is a written-off Working Capital loan.
   *
   * A written-off loan looks exactly like a settled one - closed, zero balance -
   * so the header needs an explicit marker to tell them apart.
   */
  get isWorkingCapitalWrittenOff(): boolean {
    return this.loanProductService.isWorkingCapital && !!this.loanDetailsData?.writtenOffOnDate;
  }

  loanAction(actionName: string) {
    switch (actionName) {
      case 'Recover From Guarantor':
        this.recoverFromGuarantor();
        break;
      case 'Delete':
        this.deleteLoanAccount();
        break;
      case 'Modify Application':
        this.router.navigate(['edit-loans-account'], {
          queryParams: { productType: this.loanProductService.productType.value },
          relativeTo: this.route
        });
        break;
      case 'Transfer Funds':
        const queryParams: any = { loanId: this.loanId, accountType: 'fromloans' };
        this.router.navigate(['transfer-funds/make-account-transfer'], {
          relativeTo: this.route,
          queryParams: queryParams
        });
        break;
      case 'Undo Re-Age':
      case 'Undo Re-Amortize':
      case 'Undo Charge-Off':
        this.undoLoanAction(actionName);
        break;
      case 'Mark as Fraud':
        this.setWorkingCapitalFraud(true);
        break;
      case 'Unmark as Fraud':
        this.setWorkingCapitalFraud(false);
        break;
      default:
        const navigationExtras: NavigationExtras = {
          queryParams: {
            productType: this.loanProductService.productType.value
          },
          relativeTo: this.route,
          state: {
            data: this.loanDetailsData
          }
        };
        this.router.navigate(
          [
            'actions',
            actionName
          ],
          navigationExtras
        );
        break;
    }
  }

  /**
   * Recover from guarantor action
   */
  private recoverFromGuarantor() {
    const recoverFromGuarantorDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Recover from Guarantor'),
        dialogContext: this.translateService.instant(
          'labels.dialogContext.Are you sure you want recover from Guarantor'
        ),
        type: 'Mild'
      }
    });
    recoverFromGuarantorDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        this.loansService.loanActionButtons(this.loanId, 'recoverGuarantees').subscribe(() => {
          this.reload();
        });
      }
    });
  }

  loanDelinquencyClassification(): void {
    this.loanDelinquencyClassificationStyle = '';
    if (this.loanDetailsData?.delinquent && this.loanDetailsData.delinquent.delinquencyPausePeriods) {
      this.loanDetailsData.delinquent.delinquencyPausePeriods.some((period: DelinquencyPausePeriod) => {
        if (period.active) {
          this.loanDelinquencyClassificationStyle = 'fa fa-stop status-pending';
        }
      });
    }
  }

  undoLoanAction(actionName: string): void {
    actionName = actionName.replace('Undo ', '');
    // Working Capital charge-off is undone through its own resource and dialog.
    if (this.loanProductService.isWorkingCapital && actionName === 'Charge-Off') {
      this.undoWorkingCapitalChargeOff();
      return;
    }
    const undoTransactionAccountDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Undo Transaction'),
        dialogContext:
          this.translateService.instant('labels.dialogContext.Are you sure you want undo the transaction type') +
          ' ' +
          this.translateService.instant('labels.menus.' + actionName)
      }
    });
    undoTransactionAccountDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.confirm) {
        let undoCommand: string = '';
        switch (actionName) {
          case 'Re-Age':
            undoCommand = 'undoReAge';
            break;
          case 'Re-Amortize':
            undoCommand = 'undoReAmortize';
            break;
          case 'Charge-Off':
            undoCommand = 'undo-charge-off';
            break;
        }
        this.loansService.executeLoansAccountTransactionsCommand(String(this.loanId), undoCommand, {}).subscribe(() => {
          this.reload();
        });
      }
    });
  }

  /** Opens the Working Capital undo charge-off dialog and posts the command on confirmation. */
  private undoWorkingCapitalChargeOff(): void {
    const dialogRef = this.dialog.open<
      WorkingCapitalUndoChargeOffDialogComponent,
      unknown,
      WorkingCapitalUndoChargeOffDialogResult
    >(WorkingCapitalUndoChargeOffDialogComponent);
    dialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (!result?.confirm) {
          return;
        }
        const payload = buildWorkingCapitalUndoChargeOffPayload(result, this.settingsService.language.code);
        this.loansService
          .applyWorkingCapitalLoanActionCommand(String(this.loanId), payload, 'undoChargeOff')
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => this.reload());
      });
  }

  /**
   * Opens the fraud confirmation dialog and sets the flag on confirmation.
   * The flag changes neither the loan status nor its transactions, so the view
   * is reloaded explicitly; otherwise the action button would keep its previous
   * label and the change would look like it never happened.
   * @param fraud Target value of the fraud flag
   */
  private setWorkingCapitalFraud(fraud: boolean): void {
    const dialogRef = this.dialog.open<
      WorkingCapitalMarkAsFraudDialogComponent,
      WorkingCapitalMarkAsFraudDialogData,
      WorkingCapitalMarkAsFraudDialogResult
    >(WorkingCapitalMarkAsFraudDialogComponent, { data: { fraud } });
    dialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (!result?.confirm) {
          return;
        }
        this.loansService
          .markWorkingCapitalLoanAsFraud(String(this.loanId), fraud)
          .pipe(
            catchError((error) => this.errorHandler.handleError(error, 'Working Capital Loan Fraud Flag')),
            takeUntilDestroyed(this.destroyRef)
          )
          .subscribe({
            next: () => this.reload(),
            // The error handler already reported it through the snackbar.
            error: () => undefined
          });
      });
  }

  iconLoanStatusColor() {
    if (!this.loanDetailsData) {
      return '';
    }
    if (this.loanProductService.isLoanProduct) {
      if (this.loanDetailsData.chargedOff) {
        return 'loanStatusType.chargeoff';
      }
      if (this.isContractTermination(this.loanSubStatus)) {
        return 'loanSubStatusType.contractTermination';
      }
      if (this.loanDetailsData.inArrears) {
        return 'loanStatusType.activeOverdue';
      }
    } else if (this.loanProductService.isWorkingCapital) {
      if (this.loanDetailsData.delinquent?.delinquentDays > 0) {
        return 'loanStatusType.activeOverdue';
      }
    }
    return this.loanDetailsData.status?.code;
  }

  loanStatusTooltip() {
    if (!this.loanDetailsData) {
      return '';
    }
    if (this.loanDetailsData.chargedOff) {
      return 'Chargeoff';
    }
    if (this.loanProductService.isWorkingCapital) {
      if (this.loanDetailsData.delinquent?.delinquentDays > 0) {
        return 'activeOverdue';
      }
    } else {
      if (this.loanDetailsData.inArrears) {
        return 'activeOverdue';
      }
    }
    return this.loanDetailsData.status?.code;
  }

  loanSubStatusTooltip() {
    if (this.isContractTermination(this.loanSubStatus)) {
      return 'contractTermination';
    }
    return '';
  }

  /**
   * Delete loan Account
   */
  private deleteLoanAccount() {
    const deleteGuarantorDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `with loan id: ${this.loanId}` }
    });
    deleteGuarantorDialogRef.afterClosed().subscribe((response: any) => {
      if (!response) {
        return;
      }
      if (response.delete) {
        this.loansService.deleteLoanAccount(this.loanProductService.loanAccountPath, this.loanId).subscribe(() => {
          this.router.navigate(['../../'], { relativeTo: this.route });
        });
      }
    });
  }

  private isContractTermination(substatus: OptionData): boolean {
    if (substatus == null) {
      return false;
    }
    return substatus.code === 'loanSubStatus.loanSubStatusType.contractTermination';
  }

  private canShowWorkingCapitalDiscountUpdate(): boolean {
    if (!this.loanProductService.isWorkingCapital || !this.loanDetailsData) {
      return false;
    }
    return !this.loanDetailsData?.discountFee && this.loanDetailsData?.status?.active === true;
  }
}
