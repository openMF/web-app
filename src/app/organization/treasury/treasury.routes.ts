/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Routes } from '@angular/router';

import { unsavedChangesGuard } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { AuthorizationDetailComponent } from './authorization-detail/authorization-detail.component';
import { AuthorizationInboxComponent } from './authorization-inbox/authorization-inbox.component';
import { BatchDetailComponent } from './batch-detail/batch-detail.component';
import { ConfigurationVersionComponent } from './configuration/configuration-version/configuration-version.component';
import { PolicyEditorComponent } from './configuration/policy-editor/policy-editor.component';
import { TreasuryConfigurationComponent } from './configuration/treasury-configuration.component';
import { TreasuryDashboardComponent } from './treasury-dashboard/treasury-dashboard.component';
import { treasuryGuard } from './treasury-access';
import { TreasuryComponent } from './treasury.component';

export const TREASURY_ROUTES: Routes = [
  {
    path: '',
    component: TreasuryComponent,
    canActivate: [treasuryGuard('READ_TREASURY')],
    children: [
      { path: '', pathMatch: 'full', component: TreasuryDashboardComponent },
      {
        path: 'authorizations',
        data: { title: 'treasury.nav.inbox', breadcrumb: 'treasury.nav.inbox' },
        children: [
          { path: '', component: AuthorizationInboxComponent },
          {
            path: ':authorizationId',
            component: AuthorizationDetailComponent,
            data: {
              title: 'treasury.detail.title',
              breadcrumb: 'treasury.detail.title',
              reuseByParam: 'authorizationId'
            }
          }
        ]
      },
      {
        path: 'exceptions',
        canActivate: [treasuryGuard('READ_TREASURY', 'APPROVE_TREASURY_EXCEPTION')],
        data: { title: 'treasury.nav.exceptions', breadcrumb: 'treasury.nav.exceptions', executive: true },
        children: [
          { path: '', component: AuthorizationInboxComponent },
          {
            path: ':authorizationId',
            component: AuthorizationDetailComponent,
            data: {
              title: 'treasury.detail.title',
              breadcrumb: 'treasury.detail.title',
              reuseByParam: 'authorizationId'
            }
          }
        ]
      },
      {
        path: 'processing',
        data: { title: 'treasury.nav.processing', breadcrumb: 'treasury.nav.processing' },
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'batches' },
          ...[
            'batches',
            'issues',
            'runs'
          ].map((list) => ({
            path: list,
            loadComponent: () => import('./processing/processing.component').then((m) => m.ProcessingComponent),
            data: { list, title: `treasury.operations.${list}`, breadcrumb: `treasury.operations.${list}` }
          })),
          {
            path: 'runs/:runId',
            loadComponent: () => import('./processing/processing.component').then((m) => m.ProcessingRunComponent),
            data: { title: 'treasury.operations.runs', breadcrumb: 'treasury.operations.runs', reuseByParam: 'runId' }
          }
        ]
      },
      {
        path: 'reconciliation',
        data: { title: 'treasury.nav.reconciliation', breadcrumb: 'treasury.nav.reconciliation' },
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'records' },
          ...[
            'records',
            'transactions'
          ].flatMap((list) => [
            {
              path: list,
              loadComponent: () =>
                import('./reconciliation/reconciliation.component').then((m) => m.ReconciliationComponent),
              data: {
                list,
                title: list === 'records' ? 'treasury.operations.records' : 'treasury.operations.movements',
                breadcrumb: list === 'records' ? 'treasury.operations.records' : 'treasury.operations.movements'
              }
            },
            {
              path: `${list}/:entryId`,
              loadComponent: () =>
                import('./reconciliation/reconciliation-detail.component').then((m) => m.ReconciliationDetailComponent),
              data: {
                list,
                title: list === 'records' ? 'treasury.operations.bankEvidence' : 'treasury.operations.movementDetail',
                breadcrumb:
                  list === 'records' ? 'treasury.operations.bankEvidence' : 'treasury.operations.movementDetail',
                reuseByParam: 'entryId'
              }
            }
          ])
        ]
      },
      {
        path: 'reports',
        loadComponent: () => import('./reports/treasury-reports.component').then((m) => m.TreasuryReportsComponent),
        data: { title: 'treasury.nav.reports', breadcrumb: 'treasury.nav.reports' }
      },
      {
        path: 'daily',
        loadComponent: () => import('./daily/treasury-day.component').then((m) => m.TreasuryDayComponent),
        data: { title: 'treasury.nav.daily', breadcrumb: 'treasury.nav.daily' }
      },
      {
        path: 'audit',
        loadComponent: () => import('./audit/treasury-audit.component').then((m) => m.TreasuryAuditComponent),
        data: { title: 'treasury.nav.audit', breadcrumb: 'treasury.nav.audit' }
      },
      {
        path: 'configuration',
        data: { title: 'treasury.nav.configuration', breadcrumb: 'treasury.nav.configuration' },
        children: [
          { path: '', component: TreasuryConfigurationComponent },
          {
            path: 'edit',
            component: PolicyEditorComponent,
            canActivate: [treasuryGuard('UPDATE_TREASURY_CONFIGURATION')],
            canDeactivate: [unsavedChangesGuard],
            data: { title: 'treasury.configuration.editor.title', breadcrumb: 'treasury.configuration.editor.title' }
          },
          {
            path: 'versions/:version',
            component: ConfigurationVersionComponent,
            data: {
              title: 'treasury.configuration.history.title',
              breadcrumb: 'treasury.configuration.history.title',
              reuseByParam: 'version'
            }
          }
        ]
      },
      {
        path: 'batches/:batchId',
        component: BatchDetailComponent,
        data: { title: 'treasury.batch.title', breadcrumb: 'treasury.batch.title', reuseByParam: 'batchId' }
      }
    ]
  }
];
