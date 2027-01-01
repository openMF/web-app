/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

/** Custom Components */
import { FixedDepositAccountViewComponent } from './fixed-deposit-account-view/fixed-deposit-account-view.component';
import { InterestRateChartTabComponent } from './fixed-deposit-account-view/interest-rate-chart-tab/interest-rate-chart-tab.component';
import { TransactionsTabComponent } from './fixed-deposit-account-view/transactions-tab/transactions-tab.component';
import { ChargesTabComponent } from './fixed-deposit-account-view/charges-tab/charges-tab.component';
import { StandingInstructionsTabComponent } from './fixed-deposit-account-view/standing-instructions-tab/standing-instructions-tab.component';
import { DatatableTabsComponent } from './fixed-deposit-account-view/datatable-tabs/datatable-tabs.component';
import { FixedDepositsAccountActionsComponent } from './fixed-deposits-account-actions/fixed-deposits-account-actions.component';
import { ViewTransactionComponent } from './fixed-deposit-account-view/view-transaction/view-transaction.component';
import { EditTransactionComponent } from './fixed-deposit-account-view/edit-transaction/edit-transaction.component';
import { CreateFixedDepositAccountComponent } from './create-fixed-deposit-account/create-fixed-deposit-account.component';
import { EditFixedDepositAccountComponent } from './edit-fixed-deposit-account/edit-fixed-deposit-account.component';
import { RecordDocumentsTabComponent } from 'app/shared/tabs/record-documents-tab/record-documents-tab.component';

/** Custom Resolvers */
import { FixedDepositsAccountViewResolver } from './common-resolvers/fixed-deposit-account-view.resolver';
import { FixedDepositsAccountTransactionTemplateResolver } from './common-resolvers/fixed-deposit-account-transaction-template.resolver';
import { SavingsDatatableResolver } from 'app/savings/common-resolvers/savings-datatable.resolver';
import { SavingsDatatablesResolver } from 'app/savings/common-resolvers/savings-datatables.resolver';
import { FixedDepositsAccountTransactionResolver } from './common-resolvers/fixed-deposit-account-transaction.resolver';
import { FixedDepositsAccountActionsResolver } from './common-resolvers/fixed-deposit-account-actions.resolver';
import { FixedDepositsAccountTemplateResolver } from './common-resolvers/fixed-deposit-account-template.resolver';
import { FixedDepositsAccountAndTemplateResolver } from './common-resolvers/fixed-deposit-account-and-template.resolver';
import { GeneralTabComponent } from './fixed-deposit-account-view/general-tab/general-tab.component';
import { NotesTabComponent } from './fixed-deposit-account-view/notes-tab/notes-tab.component';
import { FixedDepositNotesResolver } from './common-resolvers/fixed-deposit-notes.resolver';
import { AcquisitionStatusComponent } from 'app/savings/savings-account-view/acquisition-status/acquisition-status.component';
import {
  ACQUISITION_BOARD_PERMISSIONS,
  acquisitionStatusGuard
} from 'app/savings/savings-account-view/acquisition-status/acquisition-status.guard';
import { RecordDocumentsResolver } from 'app/shared/tabs/record-documents-tab/record-documents.resolver';

const routes: Routes = [
  {
    path: '',
    data: { title: 'All Fixed Deposits', breadcrumb: 'Fixed Deposits', routeParamBreadcrumb: false },
    children: [
      {
        path: 'create',
        data: { title: 'Create Fixed Deposit Account', breadcrumb: 'Create Fixed Deposit Account' },
        component: CreateFixedDepositAccountComponent,
        resolve: {
          fixedDepositsAccountTemplate: FixedDepositsAccountTemplateResolver
        }
      },
      {
        path: ':fixedDepositAccountId',
        data: { title: 'Fixed Deposit Account View', routeParamBreadcrumb: 'fixedDepositAccountId' },
        resolve: {
          fixedDepositsAccountData: FixedDepositsAccountViewResolver
        },
        // The account id does not change while moving around inside the account, so the resolver is
        // told to run again. Without this the tabs keep showing the data from before an action.
        runGuardsAndResolvers: 'always',
        children: [
          {
            path: '',
            component: FixedDepositAccountViewComponent,
            resolve: {
              savingsDatatables: SavingsDatatablesResolver
            },
            children: [
              {
                path: '',
                redirectTo: 'general',
                pathMatch: 'full'
              },
              {
                path: 'general',
                component: GeneralTabComponent,
                data: { title: 'General', breadcrumb: 'General', routeParamBreadcrumb: false }
              },
              {
                path: 'interest-rate-chart',
                component: InterestRateChartTabComponent,
                data: {
                  title: 'Fixed Deposit Account Interest Rate Chart',
                  breadcrumb: 'labels.heading.Interest Rate Chart',
                  routeParamBreadcrumb: false
                }
              },
              {
                path: 'acquisition-status',
                component: AcquisitionStatusComponent,
                canActivate: [acquisitionStatusGuard],
                data: {
                  title: 'acquisition.title',
                  breadcrumb: 'acquisition.title',
                  routeParamBreadcrumb: false,
                  permissions: ACQUISITION_BOARD_PERMISSIONS
                }
              },
              {
                path: 'transactions',
                component: TransactionsTabComponent,
                data: {
                  title: 'Fixed Deposit Account Transactions',
                  breadcrumb: 'Transactions',
                  routeParamBreadcrumb: false
                }
              },
              {
                path: 'charges',
                component: ChargesTabComponent,
                data: { title: 'Fixed Deposit Account Charges', breadcrumb: 'Charges', routeParamBreadcrumb: false }
              },
              {
                path: 'standing-instructions',
                component: StandingInstructionsTabComponent,
                data: {
                  title: 'Fixed Deposit Account Standing Instructions',
                  breadcrumb: 'Standing Instructions',
                  routeParamBreadcrumb: false
                }
              },
              {
                path: 'documents',
                component: RecordDocumentsTabComponent,
                data: {
                  title: 'Fixed Deposit Account Documents',
                  breadcrumb: 'Documents',
                  routeParamBreadcrumb: false,
                  documentsResource: 'savings',
                  documentsRecordParam: 'fixedDepositAccountId'
                },
                resolve: {
                  recordDocuments: RecordDocumentsResolver
                }
              },
              {
                path: 'notes',
                component: NotesTabComponent,
                data: {
                  title: 'labels.text.Fixed Deposit Account Notes',
                  breadcrumb: 'Notes',
                  routeParamBreadcrumb: false
                },
                resolve: {
                  fixedDepositAccountNotes: FixedDepositNotesResolver
                }
              },
              {
                path: 'datatables',
                children: [
                  {
                    path: ':datatableName',
                    component: DatatableTabsComponent,
                    data: { title: 'View Data Table', routeParamBreadcrumb: 'datatableName' },
                    resolve: {
                      savingsDatatable: SavingsDatatableResolver
                    }
                  }
                ]
              }
            ]
          },
          {
            path: 'edit',
            data: { title: 'Edit Fixed Deposit Account', breadcrumb: 'Edit', routeParamBreadcrumb: false },
            component: EditFixedDepositAccountComponent,
            resolve: {
              fixedDepositsAccountAndTemplate: FixedDepositsAccountAndTemplateResolver
            }
          },
          {
            path: 'transactions',
            data: {
              title: 'Fixed Deposits Account Transactions',
              breadcrumb: 'Transactions',
              routeParamBreadcrumb: false
            },
            children: [
              {
                path: '',
                redirectTo: '../transactions',
                pathMatch: 'prefix'
              },
              {
                path: 'account-transfers',
                loadChildren: () =>
                  import('../../account-transfers/account-transfers.module').then((m) => m.AccountTransfersModule)
              },
              {
                path: ':id',
                data: { routeParamBreadcrumb: 'id' },
                children: [
                  {
                    path: '',
                    component: ViewTransactionComponent,
                    resolve: {
                      fixedDepositsAccountTransaction: FixedDepositsAccountTransactionResolver
                    }
                  },
                  {
                    path: 'edit',
                    component: EditTransactionComponent,
                    data: { breadcrumb: 'Edit', routeParamBreadcrumb: false },
                    resolve: {
                      fixedDepositsAccountTransactionTemplate: FixedDepositsAccountTransactionTemplateResolver
                    }
                  }
                ]
              }
            ]
          },
          {
            path: 'actions/:name',
            data: { title: 'Fixed Deposits Account Actions', routeParamBreadcrumb: 'name' },
            component: FixedDepositsAccountActionsComponent,
            resolve: {
              fixedDepositsAccountActionData: FixedDepositsAccountActionsResolver
            }
          }
        ]
      }
    ]
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  providers: [
    FixedDepositsAccountViewResolver,
    SavingsDatatableResolver,
    SavingsDatatablesResolver,
    FixedDepositsAccountTransactionResolver,
    FixedDepositsAccountTransactionTemplateResolver,
    FixedDepositsAccountActionsResolver,
    FixedDepositsAccountTemplateResolver,
    FixedDepositsAccountAndTemplateResolver
  ]
})
export class FixedDepositsRoutingModule {}
