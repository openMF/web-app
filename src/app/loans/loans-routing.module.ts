/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { AnpaAccountingComponent } from './loans-view/anpa-accounting/anpa-accounting.component';
import { anpaAccountingGuard } from './loans-view/anpa-accounting/anpa-accounting.guard';
import { loanApprovalActionGuard } from '../tasks/checker-inbox-and-tasks-tabs/loan-approval/loan-approval.guard';
import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

/** Custom Components */
import { LoansViewComponent } from './loans-view/loans-view.component';
import { GeneralTabComponent } from './loans-view/general-tab/general-tab.component';
import { AccountDetailsComponent } from './loans-view/account-details/account-details.component';
import { NotesTabComponent } from './loans-view/notes-tab/notes-tab.component';
import { ScheduleOverviewComponent } from './loans-view/repayment-schedule-tab/schedule-overview/schedule-overview.component';
import { TransactionsTabComponent } from './loans-view/transactions-tab/transactions-tab.component';
import { OriginalScheduleTabComponent } from './loans-view/original-schedule-tab/original-schedule-tab.component';
import { OverdueChargesTabComponent } from './loans-view/overdue-charges-tab/overdue-charges-tab.component';
import { ChargesTabComponent } from './loans-view/charges-tab/charges-tab.component';
import { DatatableTabComponent } from './loans-view/datatable-tab/datatable-tab.component';
import { LoanAccountActionsComponent } from './loans-view/loan-account-actions/loan-account-actions.component';
import { FloatingInterestRatesComponent } from './loans-view/floating-interest-rates/floating-interest-rates.component';
import { LoanTrancheDetailsComponent } from './loans-view/loan-tranche-details/loan-tranche-details.component';
import { LoanCollateralTabComponent } from './loans-view/loan-collateral-tab/loan-collateral-tab.component';
import { CreateLoansAccountComponent } from './create-loans-account/create-loans-account.component';
import { keepBorrowerWhileSubmittingGuard } from './create-loans-account/keep-borrower-while-submitting.guard';
import { unsavedChangesGuard } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { LoanDocumentsTabComponent } from './loans-view/loan-documents-tab/loan-documents-tab.component';
import { StandingInstructionsTabComponent } from 'app/loans/loans-view/standing-instructions-tab/standing-instructions-tab.component';
import { EditLoansAccountComponent } from './edit-loans-account/edit-loans-account.component';
import { ViewChargeComponent } from './loans-view/view-charge/view-charge.component';
import { ViewTransactionComponent } from './loans-view/transactions/view-transaction/view-transaction.component';
import { EditTransactionComponent } from './loans-view/transactions/edit-transaction/edit-transaction.component';
import { DiscountFeeAdjustmentComponent } from './loans-view/transactions/discount-fee-adjustment/discount-fee-adjustment.component';
import { WorkingCapitalDiscountFeeAdjustmentTemplateResolver } from './common-resolvers/working-capital/discount-fee-adjustment-template.resolver';
import { ViewRecieptComponent } from './loans-view/transactions/view-reciept/view-reciept.component';
import { ExportTransactionsComponent } from './loans-view/transactions/export-transactions/export-transactions.component';
import { GlimAccountComponent } from './glim-account/glim-account.component';
import { stayWhileSubmittingGuard } from './glim-account/stay-while-submitting.guard';
import { CreateGlimAccountComponent } from './glim-account/create-glim-account/create-glim-account.component';
import { ChargeAmortizationTabComponent } from './loans-view/charge-amortization-tab/charge-amortization-tab.component';
import { CreateBulkJlgLoansComponent } from './bulk-jlg-loans/create-bulk-jlg-loans/create-bulk-jlg-loans.component';
import { LoanBuyDownFeesTabComponent } from './loans-view/loan-buy-down-fees-tab/loan-buy-down-fees-tab.component';
import { LoanAccountDashboardComponent } from './loans-view/loan-account-dashboard/loan-account-dashboard.component';
import { CreditOriginationStatusComponent } from './loans-view/credit-origination-status/credit-origination-status.component';
import {
  CREDIT_ORIGINATION_BOARD_PERMISSION,
  creditOriginationStatusGuard
} from './loans-view/credit-origination-status/credit-origination-status.guard';

/** Custom Resolvers */
import { LoanDetailsResolver } from './common-resolvers/loan-details.resolver';
import { LoanSummaryResolver } from './common-resolvers/loan-summary.resolver';
import { LoanNotesResolver } from './common-resolvers/loan-notes.resolver';
import { LoanDatatableResolver } from './common-resolvers/loan-datatable.resolver';
import { LoanActionButtonResolver } from './common-resolvers/loan-action-button.resolver';
import { LoansAccountTemplateResolver } from './common-resolvers/loans-account-template.resolver';
import { LoanDocumentsResolver } from './common-resolvers/loan-documents.resolver';
import { LoansAccountAndTemplateResolver } from './common-resolvers/loans-account-and-template.resolver';
import { LoansAccountChargeResolver } from './common-resolvers/loans-account-charge.resolver';
import { LoansAccountTransactionResolver } from './common-resolvers/loans-account-transaction.resolver';
import { LoansTransactionRecieptResolver } from './common-resolvers/loans-transaction-reciept.resolver';
import { LoansAccountTransactionTemplateResolver } from './common-resolvers/loans-account-transaction-template.resolver';
import { SavingsAccountViewResolver } from 'app/savings/common-resolvers/savings-account-view.resolver';
import { GLIMViewResolver } from './glim-account/glim-account-view.resolver';
import { GSIMAccountsResolver } from 'app/groups/common-resolvers/gsim-account-resolver';
import { GLIMLoanTemplateResolver } from './common-resolvers/glim-loan-template.resolver';
import { GroupViewResolver } from 'app/groups/common-resolvers/group-view.resolver';
import { LoanDelinquencyTagsResolver } from './common-resolvers/loan-delinquency-tags.resolver';
import { LoanDelinquencyTagsTabComponent } from './loans-view/loan-delinquency-tags-tab/loan-delinquency-tags-tab.component';
import { LoanReschedulesResolver } from './common-resolvers/loan-reschedules.resolver';
import { RescheduleLoanTabComponent } from './loans-view/reschedule-loan-tab/reschedule-loan-tab.component';
import { AdjustLoanChargeComponent } from './loans-view/loan-account-actions/adjust-loan-charge/adjust-loan-charge.component';
import { RefundLoanChargeComponent } from './loans-view/loan-account-actions/refund-loan-charge/refund-loan-charge.component';
import { ExternalAssetOwnerTabComponent } from './loans-view/external-asset-owner-tab/external-asset-owner-tab.component';
import { ExternalAssetOwnerTransferStateResolver } from './common-resolvers/external-asset-owner-transfer-state.resolver';
import { ExternalAssetOwnerActiveTransferResolver } from './common-resolvers/external-asset-owner-active-transfer.resolver';
import { LoanCollateralsResolver } from './common-resolvers/loan-collaterals.resolver';
import { LoanGuarantorsTabComponent } from './loans-view/loan-guarantors-tab/loan-guarantors-tab.component';
import { BalanceOnDateTabComponent } from './loans-view/balance-on-date-tab/balance-on-date-tab.component';
import { PostDatedChecksTabComponent } from './loans-view/post-dated-checks-tab/post-dated-checks-tab.component';
import { LoanGuarantorsResolver } from './common-resolvers/loan-guarantors.resolver';
import { LoanPostDatedChecksResolver } from './common-resolvers/loan-post-dated-checks.resolver';
import { LoanDelinquencyDataResolver } from './common-resolvers/loan-delinquency-data.resolver';
import { LoanDelinquencyActionsResolver } from './common-resolvers/loan-delinquency-actions.resolver';
import { LoanTermVariationsTabComponent } from './loans-view/loan-term-variations-tab/loan-term-variations-tab.component';
import { LoanTermVariationsResolver } from './common-resolvers/loan-term-variations.resolver';
import { LoanDeferredIncomeTabComponent } from './loans-view/loan-deferred-income-tab/loan-deferred-income-tab.component';
import { LoanDeferredIncomeDataResolver } from './common-resolvers/loan-deferred-income-data.resolver';
import { LoanBuyDownFeesDataResolver } from './common-resolvers/loan-buy-down-fees-data.resolver';
import { LoanOriginatorsTabComponent } from './loans-view/loan-originators-tab/loan-originators-tab.component';
import { LoanOriginatorsResolver } from './common-resolvers/loan-originators.resolver';
import { LoanOriginatorsResolver as LoanOriginatorsCatalogResolver } from 'app/organization/loan-originators/loan-originators.resolver';
import { LoanProductsResolver } from './common-resolvers/loan-products.resolver';
import { LoanDelinquencyRangeScheduleResolver } from './common-resolvers/working-capital/loan-delinquency-actions.resolver';
import { LoanBreachActionsResolver } from './common-resolvers/working-capital/loan-breach-actions.resolver';
import { LoanBreachActionsTabComponent } from './loans-view/working-capital/loan-breach-actions-tab/loan-breach-actions-tab.component';
import { LoanAmortizationScheduleTabComponent } from './loans-view/working-capital/loan-amortization-schedule-tab/loan-amortization-schedule-tab.component';
import { LoanAmortizationScheduleResolver } from './common-resolvers/working-capital/loan-amortization-schedule.resolver';
import { LoanBalancesTabComponent } from './loans-view/working-capital/loan-balances-tab/loan-balances-tab.component';
import { LoanPeriodPaymentRatesComponent } from './loans-view/working-capital/loan-period-payment-rates/loan-period-payment-rates.component';
import { LoanPeriodPaymentRatesResolver } from './loans-view/working-capital/common-resolvers/loan-period-payment-rates.resolver';
import { LoanTransactionsResolver } from './common-resolvers/loan-transactions.resolver';
import { LoanChargesResolver } from './common-resolvers/loan-charges.resolver';
import { LoanBreachScheduleResolver } from './common-resolvers/working-capital/loan-breach-schedule.resolver';
import { LoanBreachScheduleTabComponent } from './loans-view/working-capital/loan-breach-schedule-tab/loan-breach-schedule-tab.component';
import { LoanNearBreachActionsResolver } from './common-resolvers/working-capital/loan-near-breach-actions.resolver';

/** Loans Route. */
const routes: Routes = [
  {
    path: '',
    data: { title: 'Loans', breadcrumb: 'Loans', routeParamBreadcrumb: false },
    children: [
      {
        path: 'create',
        data: { title: 'Create Loans Account', breadcrumb: 'Create Loans Account' },
        component: CreateLoansAccountComponent,
        canDeactivate: [
          keepBorrowerWhileSubmittingGuard,
          unsavedChangesGuard
        ],
        // From a group, the member's client id in the query string selects the borrower of a JLG loan.
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        resolve: {
          loansAccountTemplate: LoansAccountTemplateResolver,
          loanProductsBasicDetails: LoanProductsResolver,
          loanOriginatorsData: LoanOriginatorsCatalogResolver
        }
      },
      {
        path: ':loanId',
        data: { title: 'Loan View', routeParamBreadcrumb: 'loanId' },
        component: LoansViewComponent,
        resolve: {
          loanDetailsData: LoanDetailsResolver
        },
        children: [
          {
            path: '',
            redirectTo: 'general',
            pathMatch: 'full'
          },
          {
            path: 'anpa-accounting',
            component: AnpaAccountingComponent,
            canActivate: [anpaAccountingGuard],
            runGuardsAndResolvers: 'paramsOrQueryParamsChange',
            data: { title: 'labels.anpa.title', breadcrumb: 'labels.anpa.title', routeParamBreadcrumb: false }
          },
          {
            path: 'general',
            component: GeneralTabComponent,
            data: { title: 'Loan Account Details', breadcrumb: 'General', routeParamBreadcrumb: false },
            resolve: {}
          },
          {
            path: 'dashboard',
            component: LoanAccountDashboardComponent,
            data: { title: 'Dashboard', breadcrumb: 'Dashboard', routeParamBreadcrumb: false }
          },
          {
            path: 'origination-status',
            component: CreditOriginationStatusComponent,
            canActivate: [creditOriginationStatusGuard],
            data: {
              title: 'creditOrigination.title',
              breadcrumb: 'creditOrigination.title',
              routeParamBreadcrumb: false,
              permissions: [CREDIT_ORIGINATION_BOARD_PERMISSION]
            }
          },
          {
            path: 'accountdetail',
            component: AccountDetailsComponent,
            data: { title: 'Account Detail', breadcrumb: 'Account Detail', routeParamBreadcrumb: false },
            resolve: {
              loanNearBreachActions: LoanNearBreachActionsResolver
            }
          },
          {
            path: 'original-schedule',
            component: OriginalScheduleTabComponent,
            data: { title: 'Original Schedule', breadcrumb: 'Original Schedule', routeParamBreadcrumb: false }
          },
          {
            path: 'repayment-schedule',
            component: ScheduleOverviewComponent,
            data: { title: 'Repayment Schedule', breadcrumb: 'Repayment Schedule', routeParamBreadcrumb: false }
          },
          {
            path: 'balance-on-date',
            component: BalanceOnDateTabComponent,
            data: {
              title: 'labels.heading.Balance on Date',
              breadcrumb: 'labels.heading.Balance on Date',
              routeParamBreadcrumb: false
            }
          },
          {
            path: 'balances',
            component: LoanBalancesTabComponent,
            data: { title: 'Balances', breadcrumb: 'Balances', routeParamBreadcrumb: false }
          },
          {
            path: 'amortization-schedule',
            component: LoanAmortizationScheduleTabComponent,
            data: { title: 'Amortization Schedule', breadcrumb: 'Amortization Schedule', routeParamBreadcrumb: false },
            resolve: {
              amortizationSchedule: LoanAmortizationScheduleResolver
            }
          },
          {
            path: 'breach-schedule',
            component: LoanBreachScheduleTabComponent,
            data: {
              title: 'labels.inputs.Breach Schedule',
              breadcrumb: 'labels.inputs.Breach Schedule',
              routeParamBreadcrumb: false
            },
            resolve: {
              breachSchedule: LoanBreachScheduleResolver,
              loanBreachActions: LoanBreachActionsResolver
            }
          },
          {
            path: 'breach-actions',
            component: LoanBreachActionsTabComponent,
            data: { title: 'Breach Actions', breadcrumb: 'Breach Actions', routeParamBreadcrumb: false },
            resolve: {
              loanBreachActions: LoanBreachActionsResolver,
              loanNearBreachActions: LoanNearBreachActionsResolver
            }
          },
          {
            path: 'transactions',
            data: { title: 'Loans Account Transactions', breadcrumb: 'Transactions', routeParamBreadcrumb: false },
            resolve: {
              loanTransactionData: LoanTransactionsResolver
            },
            children: [
              {
                path: '',
                component: TransactionsTabComponent
              },
              {
                path: 'export',
                component: ExportTransactionsComponent
              }
            ]
          },
          {
            path: 'payment-rates',
            component: LoanPeriodPaymentRatesComponent,
            data: { title: 'Period Payment Rates', breadcrumb: 'Period Payment Rates', routeParamBreadcrumb: false },
            resolve: {
              loanPaymentRatesData: LoanPeriodPaymentRatesResolver
            }
          },
          {
            path: 'deferred-income',
            data: {
              title: 'Loans Deferred Income',
              breadcrumb: 'labels.inputs.Deferred income',
              routeParamBreadcrumb: false
            },
            resolve: {
              loanDeferredIncomeData: LoanDeferredIncomeDataResolver
            },
            children: [
              {
                path: '',
                component: LoanDeferredIncomeTabComponent
              }
            ]
          },
          {
            path: 'delinquencytags',
            data: {
              title: 'Loans Delinquency Tags',
              breadcrumb: 'labels.inputs.Delinquency Tags',
              routeParamBreadcrumb: false
            },
            resolve: {
              loanDelinquencyTagsData: LoanDelinquencyTagsResolver,
              loanDelinquencyData: LoanDelinquencyDataResolver,
              loanDelinquencyActions: LoanDelinquencyActionsResolver,
              wcLoanDelinquencyRangeSchedule: LoanDelinquencyRangeScheduleResolver
            },
            children: [
              {
                path: '',
                component: LoanDelinquencyTagsTabComponent
              }
            ]
          },
          {
            path: 'loan-reschedules',
            data: { title: 'Loan Reschedules', breadcrumb: 'Loan Reschedules', routeParamBreadcrumb: false },
            resolve: {
              loanRescheduleData: LoanReschedulesResolver
            },
            children: [
              {
                path: '',
                component: RescheduleLoanTabComponent
              }
            ]
          },
          {
            path: 'loan-collateral',
            component: LoanCollateralTabComponent,
            data: {
              title: 'Loan Collateral Details',
              breadcrumb: 'Loan Collateral Details',
              routeParamBreadcrumb: false
            },
            resolve: {
              loanCollaterals: LoanCollateralsResolver
            }
          },
          {
            path: 'guarantors',
            component: LoanGuarantorsTabComponent,
            data: {
              title: 'labels.heading.Guarantors',
              breadcrumb: 'labels.heading.Guarantors',
              routeParamBreadcrumb: false
            },
            resolve: {
              loanGuarantors: LoanGuarantorsResolver
            }
          },
          {
            path: 'post-dated-checks',
            component: PostDatedChecksTabComponent,
            data: {
              title: 'labels.heading.Post-Dated Checks',
              breadcrumb: 'labels.heading.Post-Dated Checks',
              routeParamBreadcrumb: false
            },
            resolve: {
              loanPostDatedChecks: LoanPostDatedChecksResolver
            }
          },
          {
            path: 'term-variations',
            component: LoanTermVariationsTabComponent,
            data: { title: 'Loan Term Variations', breadcrumb: 'Loan Term Variations', routeParamBreadcrumb: false },
            resolve: {
              interestPausesData: LoanTermVariationsResolver
            }
          },
          {
            path: 'loan-tranche-details',
            component: LoanTrancheDetailsComponent,
            data: { title: 'Loan Tranche Details', breadcrumb: 'Loan Tranche Details', routeParamBreadcrumb: false }
          },
          {
            path: 'overdue-charges',
            component: OverdueChargesTabComponent,
            data: { title: 'Overdue Charges', breadcrumb: 'Overdue Charges', routeParamBreadcrumb: false }
          },
          {
            path: 'floating-interest-rates',
            component: FloatingInterestRatesComponent,
            data: {
              title: 'Floating Interest Rates',
              breadcrumb: 'Floating Interest Rates',
              routeParamBreadcrumb: false
            }
          },
          {
            path: 'charges',
            data: { title: 'Loans Account Charges', breadcrumb: 'Charges', routeParamBreadcrumb: false },
            component: ChargesTabComponent,
            resolve: {
              loanChargeData: LoanChargesResolver
            }
          },
          {
            path: 'loan-documents',
            component: LoanDocumentsTabComponent,
            data: { title: 'Loan Documents', breadcrumb: 'Loan Documents', routeParamBreadcrumb: false },
            resolve: {
              loanDocuments: LoanDocumentsResolver
            }
          },
          {
            path: 'notes',
            component: NotesTabComponent,
            data: { title: 'Notes', breadcrumb: 'Notes', routeParamBreadcrumb: false },
            resolve: {
              loanNotes: LoanNotesResolver
            }
          },
          {
            path: 'standing-instruction',
            component: StandingInstructionsTabComponent,
            data: { title: 'Standing Instructions', breadcrumb: 'Standing Instructions', routeParamBreadcrumb: false }
          },
          {
            path: 'external-asset-owner',
            component: ExternalAssetOwnerTabComponent,
            data: { title: 'External Asset Owner', breadcrumb: 'External Asset Owner', routeParamBreadcrumb: false },
            resolve: {
              activeTransferData: ExternalAssetOwnerActiveTransferResolver,
              transferState: ExternalAssetOwnerTransferStateResolver
            }
          },
          {
            path: 'datatables',
            children: [
              {
                path: ':datatableName',
                component: DatatableTabComponent,
                data: { title: 'Data Table View', routeParamBreadcrumb: 'datatableName' },
                resolve: {
                  loanDatatable: LoanDatatableResolver
                }
              }
            ]
          },
          {
            path: 'originators',
            data: { title: 'Loan Originators', breadcrumb: 'labels.inputs.Originators', routeParamBreadcrumb: false },
            resolve: {
              loanOriginatorsData: LoanOriginatorsResolver
            },
            children: [
              {
                path: '',
                component: LoanOriginatorsTabComponent
              }
            ]
          },
          {
            path: 'charge-amortization',
            component: ChargeAmortizationTabComponent,
            data: {
              title: 'labels.heading.Charge Amortization',
              breadcrumb: 'labels.heading.Charge Amortization',
              routeParamBreadcrumb: false
            }
          },
          {
            path: 'buy-down-fees',
            component: LoanBuyDownFeesTabComponent,
            data: { title: 'Buy Down Fees', breadcrumb: 'Buy Down Fees', routeParamBreadcrumb: false },
            resolve: {
              loanBuyDownFeesData: LoanBuyDownFeesDataResolver
            }
          }
        ]
      },
      {
        path: ':loanId/transactions/:id',
        data: { title: 'Loans Account Transactions', breadcrumb: 'Transactions', routeParamBreadcrumb: false },
        resolve: {
          // The transaction pages only read a few loan fields, not its history.
          loanDetailsAssociationData: LoanSummaryResolver
        },
        children: [
          {
            path: '',
            data: { routeParamBreadcrumb: 'id' },
            component: ViewTransactionComponent,
            resolve: {
              loansAccountTransaction: LoansAccountTransactionResolver
            }
          },
          {
            path: 'edit',
            component: EditTransactionComponent,
            data: { breadcrumb: 'Adjust', routeParamBreadcrumb: false },
            resolve: {
              loansAccountTransactionTemplate: LoansAccountTransactionTemplateResolver
            }
          },
          {
            path: 'discount-fee-adjustment',
            component: DiscountFeeAdjustmentComponent,
            data: { breadcrumb: 'Discount Fee Adjustment', routeParamBreadcrumb: false },
            resolve: {
              discountFeeAdjustmentTemplate: WorkingCapitalDiscountFeeAdjustmentTemplateResolver
            }
          },
          {
            // Working Capital only: same form, but the amount is the signed
            // difference and the delta based adjustment command is posted.
            path: 'adjust-by-delta',
            component: EditTransactionComponent,
            data: { breadcrumb: 'Adjust by Difference', routeParamBreadcrumb: false, adjustMode: 'delta' },
            resolve: {
              loansAccountTransactionTemplate: LoansAccountTransactionTemplateResolver
            }
          },
          {
            path: 'reciept',
            component: ViewRecieptComponent,
            data: { breadcrumb: 'labels.inputs.Reciept', routeParamBreadcrumb: false },
            resolve: {
              loansTransactionReciept: LoansTransactionRecieptResolver
            }
          }
        ]
      },
      {
        path: ':loanId/edit-loans-account',
        data: { title: 'Modify Loans Account', breadcrumb: 'Modify Loans Account', routeParamBreadcrumb: 'Edit' },
        component: EditLoansAccountComponent,
        resolve: {
          loanProductsBasicDetails: LoanProductsResolver,
          loansAccountAndTemplate: LoansAccountAndTemplateResolver,
          loanOriginatorsData: LoanOriginatorsCatalogResolver
        }
      },
      {
        path: ':loanId/charges',
        data: { title: 'Loans Account Charges', breadcrumb: 'Charges', routeParamBreadcrumb: false },
        children: [
          {
            path: '',
            redirectTo: '../charges',
            pathMatch: 'prefix'
          },
          {
            path: ':id',
            data: { routeParamBreadcrumb: 'id' },
            component: ViewChargeComponent,
            resolve: {
              loansAccountCharge: LoansAccountChargeResolver,
              loanDetailsData: LoanDetailsResolver
            }
          },
          {
            path: ':id/adjustment',
            data: { routeParamBreadcrumb: false, breadcrumb: 'labels.buttons.Adjustment' },
            component: AdjustLoanChargeComponent,
            resolve: {
              loansAccountCharge: LoansAccountChargeResolver,
              loanDetailsData: LoanDetailsResolver
            }
          },
          {
            path: ':id/refund',
            data: {
              routeParamBreadcrumb: false,
              breadcrumb: 'labels.buttons.Refund Charge',
              // Rebuild the form for another loan or charge, so a refund never goes to the previous one.
              reuseByParam: [
                'loanId',
                'id'
              ]
            },
            component: RefundLoanChargeComponent,
            resolve: {
              loansAccountCharge: LoansAccountChargeResolver,
              loanDetailsData: LoanDetailsResolver
            }
          }
        ]
      },
      {
        path: ':loanId/actions/:action',
        canActivate: [loanApprovalActionGuard],
        component: LoanAccountActionsComponent,
        data: {
          title: 'Loan Account Actions',
          breadcrumb: 'action',
          routeParamBreadcrumb: 'action',
          // Rebuild the page for another loan or action, so nothing entered for one is sent to the next.
          reuseByParam: [
            'loanId',
            'action'
          ]
        },
        resolve: {
          actionButtonData: LoanActionButtonResolver
        }
      },
      {
        path: ':loanId/transfer-funds',
        loadChildren: () =>
          import('../account-transfers/account-transfers.module').then((m) => m.AccountTransfersModule)
      },
      {
        path: 'edit-loans-account',
        data: { title: 'Modify Loans Account', breadcrumb: 'Modify Loans Account', routeParamBreadcrumb: 'Edit' },
        component: EditLoansAccountComponent,
        resolve: {
          loansAccountAndTemplate: LoansAccountAndTemplateResolver
        }
      }
    ]
  },
  {
    path: 'bulk-jlg-loans',
    data: { title: 'Loans', breadcrumb: 'Loans', routeParamBreadcrumb: false, addBreadcrumbLink: false },
    children: [
      {
        path: 'create',
        data: {
          title: 'labels.buttons.Bulk JLG Loan Application',
          breadcrumb: 'labels.buttons.Bulk JLG Loan Application',
          routeParamBreadcrumb: false
        },
        component: CreateBulkJlgLoansComponent,
        canDeactivate: [stayWhileSubmittingGuard],
        resolve: {
          loansAccountTemplate: GLIMLoanTemplateResolver,
          loanProductsBasicDetails: LoanProductsResolver,
          loanOriginatorsData: LoanOriginatorsCatalogResolver
        }
      }
    ]
  },
  {
    path: 'glim-account',
    data: { title: 'Loans', breadcrumb: 'Loans', routeParamBreadcrumb: false },
    children: [
      {
        path: 'create',
        data: { title: 'Create GLIM Application', breadcrumb: 'Create GLIM Application', routeParamBreadcrumb: false },
        component: CreateGlimAccountComponent,
        resolve: {
          loansAccountTemplate: GLIMLoanTemplateResolver,
          loanProductsBasicDetails: LoanProductsResolver,
          groupsData: GroupViewResolver
        }
      },
      {
        path: ':glimId',
        data: { title: 'GLIM Account View', breadcrumb: 'GLIM Account View', routeParamBreadcrumb: false },
        component: GlimAccountComponent,
        canDeactivate: [stayWhileSubmittingGuard],
        resolve: {
          glimData: GLIMViewResolver
        }
      }
    ]
  }
];
@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  declarations: [],
  providers: [
    LoanDetailsResolver,
    LoanSummaryResolver,
    LoanNotesResolver,
    LoanDatatableResolver,
    LoanDelinquencyTagsResolver,
    LoanActionButtonResolver,
    LoansAccountTemplateResolver,
    LoanDocumentsResolver,
    LoansAccountAndTemplateResolver,
    LoansAccountChargeResolver,
    LoansAccountTransactionResolver,
    LoansAccountTransactionTemplateResolver,
    LoansTransactionRecieptResolver,
    SavingsAccountViewResolver,
    GLIMViewResolver,
    GSIMAccountsResolver,
    GLIMLoanTemplateResolver,
    LoanDelinquencyDataResolver,
    LoanTermVariationsResolver,
    LoanDeferredIncomeDataResolver,
    LoanBuyDownFeesDataResolver,
    LoanProductsResolver,
    LoanAmortizationScheduleResolver,
    LoanPeriodPaymentRatesResolver,
    LoanTransactionsResolver,
    LoanChargesResolver,
    LoanBreachScheduleResolver,
    LoanNearBreachActionsResolver,
    LoanBreachActionsResolver
  ]
})
export class LoansRoutingModule {}
