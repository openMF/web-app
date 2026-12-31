/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

/** Routing Imports */
import { Route } from '../core/route/route.service';

/** Custom Components */
import { ClientsComponent } from './clients.component';
import { ClientsViewComponent } from './clients-view/clients-view.component';
import { GeneralTabComponent } from './clients-view/general-tab/general-tab.component';
import { FamilyMembersTabComponent } from './clients-view/family-members-tab/family-members-tab.component';
import { GuaranteesTabComponent } from './clients-view/guarantees-tab/guarantees-tab.component';
import { AddFamilyMemberComponent } from './clients-view/family-members-tab/add-family-member/add-family-member.component';
import { EditFamilyMemberComponent } from './clients-view/family-members-tab/edit-family-member/edit-family-member.component';
import { IdentitiesTabComponent } from './clients-view/identities-tab/identities-tab.component';
import { NotesTabComponent } from './clients-view/notes-tab/notes-tab.component';
import { BureauReadinessComponent } from './clients-view/bureau-readiness/bureau-readiness.component';
import { CreditProfileComponent } from './clients-view/credit-profile/credit-profile.component';
import { DisputeManagementComponent } from './clients-view/dispute-management/dispute-management.component';
import { AuditTrailComponent } from './clients-view/audit-trail/audit-trail.component';
import { DocumentsTabComponent } from './clients-view/documents-tab/documents-tab.component';
import { DatatableTabComponent } from './clients-view/datatable-tab/datatable-tab.component';
import { legalFiguresGuard } from './clients-view/legal-figures/legal-figures.guard';
import { economicActivityGuard } from './clients-view/economic-activity/economic-activity-access';
import { AddressTabComponent } from './clients-view/address-tab/address-tab.component';
import { PersonalDataTabComponent } from './clients-view/personal-data-tab/personal-data-tab.component';
import { EnrollmentStatusComponent } from './clients-view/enrollment-status/enrollment-status.component';
import { enrollmentStatusGuard } from './clients-view/enrollment-status/enrollment-status.guard';
import { ClientActionsComponent } from './clients-view/client-actions/client-actions.component';
import { ViewChargeComponent } from './clients-view/charges/view-charge/view-charge.component';
import { ClientPayChargesComponent } from './clients-view/charges/client-pay-charges/client-pay-charges.component';
import { EditClientComponent } from './edit-client/edit-client.component';
import { CreateClientComponent } from './create-client/create-client.component';
import { unsavedChangesGuard } from 'app/shared/unsaved-changes/unsaved-changes.guard';

/** Custom Resolvers */
import { investmentUnsavedGuard } from '../products/investment-products/investment-access.service';
import { ClientViewResolver } from './common-resolvers/client-view.resolver';
import { ClientAccountsResolver } from './common-resolvers/client-accounts.resolver';
import { ClientAddressResolver } from './common-resolvers/client-address.resolver';
import { ClientChargesResolver } from './common-resolvers/client-charges.resolver';
import { ClientSummaryResolver } from './common-resolvers/client-summary.resolver';
import { ClientFamilyMembersResolver } from './common-resolvers/client-family-members.resolver';
import { ClientFamilyMemberResolver } from './common-resolvers/client-family-member.resolver';
import { ClientTemplateResolver } from './common-resolvers/client-template.resolver';
import { ClientIdentitiesResolver } from './common-resolvers/client-identities.resolver';
import { ClientNotesResolver } from './common-resolvers/client-notes.resolver';
import { ClientDocumentsResolver } from './common-resolvers/client-document.resolver';
import { ClientDatatablesResolver } from './common-resolvers/client-datatables.resolver';
import { ClientDatatableResolver } from './common-resolvers/client-datatable.resolver';
import { ClientIdentifierTemplateResolver } from './common-resolvers/client-identifier-template.resolver';
import { ClientAddressFieldConfigurationResolver } from './common-resolvers/client-address-fieldconfiguration.resolver';
import { ClientAddressTemplateResolver } from './common-resolvers/client-address-template.resolver';
import { ChargesOverviewComponent } from './clients-view/charges/charges-overview/charges-overview.component';
import { ClientChargeOverviewResolver } from './clients-view/charges/charges-overview/charge-overview.resolver';
import { ClientActionsResolver } from './common-resolvers/client-actions.resolver';
import { ClientChargeViewResolver } from './common-resolvers/client-charge-view.resolver';
import { ClientTransactionPayResolver } from './common-resolvers/client-transaction-pay.resolver';
import { ClientDataAndTemplateResolver } from './common-resolvers/client-and-template.resolver';
import { ClientCollateralResolver } from './common-resolvers/client-collateral.resolver';

import { AccountManagementComponent } from './clients-view/account-management/account-management.component';

const routes: Routes = [
  Route.withShell([
    {
      path: '',
      data: { title: 'Clients', breadcrumb: 'Clients', routeParamBreadcrumb: false },
      children: [
        {
          path: '',
          component: ClientsComponent
        },
        {
          path: 'create',
          data: { title: 'Create Client', breadcrumb: 'Create Client', routeParamBreadcrumb: false },
          component: CreateClientComponent,
          canDeactivate: [unsavedChangesGuard],
          resolve: {
            clientAddressFieldConfig: ClientAddressFieldConfigurationResolver,
            clientTemplate: ClientTemplateResolver
          }
        },
        {
          path: ':clientId',
          component: ClientsViewComponent,
          data: { title: 'Clients View', routeParamBreadcrumb: 'clientId' },
          resolve: {
            clientViewData: ClientViewResolver,
            clientTemplateData: ClientTemplateResolver,
            clientDatatables: ClientDatatablesResolver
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
              data: { title: 'General', breadcrumb: 'General', routeParamBreadcrumb: false },
              resolve: {
                clientAccountsData: ClientAccountsResolver,
                clientChargesData: ClientChargesResolver,
                clientCollateralData: ClientCollateralResolver
              }
            },
            {
              path: 'account-management',
              component: AccountManagementComponent,
              data: {
                title: 'AccountManagement.Title',
                breadcrumb: 'AccountManagement.Title',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'personal-data',
              component: PersonalDataTabComponent,
              data: {
                title: 'labels.inputs.Personal Data',
                breadcrumb: 'labels.inputs.Personal Data',
                routeParamBreadcrumb: false
              },
              resolve: {
                clientIdentities: ClientIdentitiesResolver,
                clientIdentifierTemplate: ClientIdentifierTemplateResolver,
                clientDocuments: ClientDocumentsResolver
              }
            },
            {
              path: 'economic-activity',
              canActivate: [economicActivityGuard],
              canDeactivate: [unsavedChangesGuard],
              loadComponent: () =>
                import('./clients-view/economic-activity/client-economic-activity-tab.component').then(
                  (feature) => feature.ClientEconomicActivityTabComponent
                ),
              data: {
                title: 'labels.economicActivity.tab.title',
                breadcrumb: 'labels.economicActivity.tab.title',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'legal-figures',
              canActivate: [legalFiguresGuard],
              canDeactivate: [(component: { canLeave: () => boolean }) => component.canLeave()],
              loadComponent: () =>
                import('./clients-view/legal-figures/legal-figures-tab.component').then(
                  (feature) => feature.LegalFiguresTabComponent
                ),
              data: {
                title: 'labels.legalFigures.title',
                breadcrumb: 'labels.legalFigures.title',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'address',
              component: AddressTabComponent,
              data: { title: 'Address', breadcrumb: 'Address', routeParamBreadcrumb: false },
              resolve: {
                clientAddressFieldConfig: ClientAddressFieldConfigurationResolver,
                clientAddressTemplateData: ClientAddressTemplateResolver,
                clientAddressData: ClientAddressResolver
              }
            },
            {
              path: 'family-members',
              data: { title: 'Family Members', breadcrumb: 'Family Members', routeParamBreadcrumb: false },
              children: [
                {
                  path: '',
                  component: FamilyMembersTabComponent,
                  resolve: {
                    clientFamilyMembers: ClientFamilyMembersResolver
                  }
                },
                {
                  path: 'add',
                  component: AddFamilyMemberComponent,
                  data: { title: 'Add', breadcrumb: 'Add', routeParamBreadcrumb: false },
                  resolve: {
                    clientTemplate: ClientTemplateResolver
                  }
                },
                {
                  path: ':familyMemberId',
                  children: [
                    {
                      path: 'edit',
                      component: EditFamilyMemberComponent,
                      data: { title: 'Family Member View', routeParamBreadcrumb: 'familyMemberId' },
                      resolve: {
                        clientTemplate: ClientTemplateResolver,
                        editFamilyMember: ClientFamilyMemberResolver
                      }
                    }
                  ]
                }
              ]
            },

            {
              path: 'guarantees',
              component: GuaranteesTabComponent,
              data: {
                title: 'labels.heading.Guarantees',
                breadcrumb: 'labels.heading.Guarantees',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'identities',
              component: IdentitiesTabComponent,
              data: { title: 'Identities', breadcrumb: 'Identities', routeParamBreadcrumb: false },
              resolve: {
                clientIdentities: ClientIdentitiesResolver,
                clientIdentifierTemplate: ClientIdentifierTemplateResolver
              }
            },
            {
              path: 'documents',
              component: DocumentsTabComponent,
              data: { title: 'Documents', breadcrumb: 'Documents', routeParamBreadcrumb: false },
              resolve: {
                clientDocuments: ClientDocumentsResolver
              }
            },
            {
              path: 'notes',
              component: NotesTabComponent,
              data: { title: 'Notes', breadcrumb: 'Notes', routeParamBreadcrumb: false },
              resolve: {
                clientNotes: ClientNotesResolver
              }
            },
            {
              path: 'enrollment-status',
              component: EnrollmentStatusComponent,
              canActivate: [enrollmentStatusGuard],
              data: {
                title: 'labels.inputs.Enrollment Status',
                breadcrumb: 'labels.inputs.Enrollment Status',
                routeParamBreadcrumb: false,
                permissions: ['READ_ENROLLMENT_STATUS']
              }
            },
            {
              path: 'bureau-readiness',
              component: BureauReadinessComponent,
              data: {
                title: 'labels.inputs.Bureau Readiness',
                breadcrumb: 'labels.inputs.Bureau Readiness',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'credit-profile',
              component: CreditProfileComponent,
              data: {
                title: 'labels.inputs.Credit Profile',
                breadcrumb: 'labels.inputs.Credit Profile',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'dispute-management',
              component: DisputeManagementComponent,
              data: {
                title: 'labels.inputs.Dispute Management',
                breadcrumb: 'labels.inputs.Dispute Management',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'audit-trail',
              component: AuditTrailComponent,
              data: {
                title: 'labels.inputs.Audit Trail',
                breadcrumb: 'labels.inputs.Audit Trail',
                routeParamBreadcrumb: false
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
                    clientDatatable: ClientDatatableResolver
                  }
                }
              ]
            }
          ]
        }
      ]
    },
    {
      path: '',
      data: { title: 'Clients', breadcrumb: 'Clients', routeParamBreadcrumb: false },
      children: [
        {
          path: ':clientId',
          data: { title: 'Clients View', routeParamBreadcrumb: 'clientId' },
          resolve: {
            clientViewData: ClientViewResolver
          },
          children: [
            ...[
              'investment-contracting',
              'investment-contracting/:applicationId'
            ].map((path) => ({
              path,
              canDeactivate: [investmentUnsavedGuard],
              loadComponent: () =>
                import('../products/investment-products/investment-contracting/investment-contracting.component').then(
                  (m) => m.InvestmentContractingComponent
                ),
              data: {
                title: 'Investment.contracting.title',
                breadcrumb: 'Investment.contracting.title',
                routeParamBreadcrumb: false
              }
            })),
            {
              // Portfolio of investment applications verified for this resolved customer (no listing API exists).
              path: 'investments',
              loadComponent: () =>
                import('../products/investment-products/investment-management/investment-portfolio.component').then(
                  (m) => m.InvestmentPortfolioComponent
                ),
              data: {
                title: 'Investment.management.portfolio.title',
                breadcrumb: 'Investment.management.portfolio.title',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'investments/:applicationId',
              loadComponent: () =>
                import('../products/investment-products/investment-management/investment-account.component').then(
                  (m) => m.InvestmentAccountComponent
                ),
              data: {
                title: 'Investment.management.account.title',
                breadcrumb: 'Investment.management.account.title',
                routeParamBreadcrumb: false
              }
            },
            {
              // Customer-scoped simulator: the client comes only from this resolved, backend-authorized route.
              path: 'investment-simulator',
              loadComponent: () =>
                import('../products/investment-products/investment-simulator/investment-simulator.component').then(
                  (m) => m.InvestmentSimulatorComponent
                ),
              data: {
                title: 'Investment.simulator.title',
                breadcrumb: 'Investment.simulator.title',
                routeParamBreadcrumb: false
              }
            },
            {
              path: 'edit',
              data: { title: 'Edit Client', breadcrumb: 'Edit', routeParamBreadcrumb: false },
              component: EditClientComponent,
              resolve: {
                clientDataAndTemplate: ClientDataAndTemplateResolver
              }
            },
            {
              path: 'actions/:name',
              data: { title: 'Client Actions', routeParamBreadcrumb: 'name' },
              component: ClientActionsComponent,
              resolve: {
                clientActionData: ClientActionsResolver
              }
            },
            {
              path: 'charges',
              children: [
                {
                  path: 'overview',
                  data: { title: 'Charges Overview', breadcrumb: 'Charges Overview', routeParamBreadcrumb: false },
                  component: ChargesOverviewComponent,
                  resolve: {
                    clientChargesData: ClientChargeOverviewResolver
                  }
                },
                {
                  path: ':chargeId',
                  data: { title: 'Charges', routeParamBreadcrumb: 'chargeId' },
                  children: [
                    {
                      path: '',
                      component: ViewChargeComponent,
                      resolve: {
                        clientChargeData: ClientChargeViewResolver
                      }
                    },
                    {
                      path: 'pay',
                      data: { title: 'Pay Charge', breadcrumb: 'Pay Charge', routeParamBreadcrumb: false },
                      component: ClientPayChargesComponent,
                      resolve: {
                        transactionData: ClientTransactionPayResolver
                      }
                    }
                  ]
                }
              ]
            },
            {
              path: 'loans-accounts',
              loadChildren: () => import('../loans/loans.module').then((m) => m.LoansModule)
            },
            {
              path: 'client-collateral',
              loadChildren: () => import('../collaterals/collaterals.module').then((m) => m.CollateralsModule)
            },
            {
              path: 'fixed-deposits-accounts',
              loadChildren: () =>
                import('../deposits/fixed-deposits/fixed-deposits.module').then((m) => m.FixedDepositsModule)
            },
            {
              path: 'savings-accounts',
              loadChildren: () => import('../savings/savings.module').then((m) => m.SavingsModule)
            },
            {
              path: 'recurring-deposits-accounts',
              loadChildren: () =>
                import('../deposits/recurring-deposits/recurring-deposits.module').then(
                  (m) => m.RecurringDepositsModule
                )
            },
            {
              path: 'shares-accounts',
              loadChildren: () => import('../shares/shares.module').then((m) => m.SharesModule)
            },
            {
              path: 'standing-instructions',
              loadChildren: () =>
                import('../account-transfers/account-transfers.module').then((m) => m.AccountTransfersModule)
            }
          ]
        }
      ]
    }
  ])
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  providers: [
    ClientViewResolver,
    ClientAccountsResolver,
    ClientAddressResolver,
    ClientChargesResolver,
    ClientSummaryResolver,
    ClientFamilyMembersResolver,
    ClientFamilyMemberResolver,
    ClientTemplateResolver,
    ClientIdentitiesResolver,
    ClientNotesResolver,
    ClientDocumentsResolver,
    ClientDatatablesResolver,
    ClientDatatableResolver,
    ClientIdentifierTemplateResolver,
    ClientAddressFieldConfigurationResolver,
    ClientAddressTemplateResolver,
    ClientChargeOverviewResolver,
    ClientActionsResolver,
    ClientChargeViewResolver,
    ClientTransactionPayResolver,
    ClientDataAndTemplateResolver,
    ClientCollateralResolver
  ]
})
export class ClientsRoutingModule {}
