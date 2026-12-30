/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Routes } from '@angular/router';

import { AuthorizationDetailComponent } from './authorization-detail/authorization-detail.component';
import { AuthorizationInboxComponent } from './authorization-inbox/authorization-inbox.component';
import { BatchDetailComponent } from './batch-detail/batch-detail.component';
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
        path: 'batches/:batchId',
        component: BatchDetailComponent,
        data: { title: 'treasury.batch.title', breadcrumb: 'treasury.batch.title', reuseByParam: 'batchId' }
      }
    ]
  }
];
