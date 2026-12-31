/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { NgModule, Type, inject } from '@angular/core';
import { ResolveFn, Routes, RouterModule } from '@angular/router';
import { Observable, catchError, of } from 'rxjs';

/** Routing Imports */
import { Route } from '../core/route/route.service';

/** Custom Components */
import { HomeComponent } from './home.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { OriginationDashboardComponent } from './dashboard/origination-dashboard/origination-dashboard.component';
import { CreditFileDetailComponent } from './dashboard/files-retention/credit-file-detail.component';
import { ReportingDashboardComponent } from './reporting-dashboard/reporting-dashboard.component';
import { CreditOriginationStatusComponent } from '../loans/loans-view/credit-origination-status/credit-origination-status.component';
import {
  CREDIT_ORIGINATION_BOARD_PERMISSION,
  creditOriginationStatusGuard
} from '../loans/loans-view/credit-origination-status/credit-origination-status.guard';

/** Custom Resolvers */
import { OfficesResolver } from '../accounting/common-resolvers/offices.resolver';
import { LoanProductsResolver } from '../accounting/common-resolvers/loan-products.resolver';

/** READ_LOAN opens the origination dashboard. A filter that cannot be loaded offers no options instead of closing it. */
const optionalFilter =
  (resolver: Type<{ resolve(): Observable<unknown> }>): ResolveFn<unknown> =>
  () =>
    inject(resolver)
      .resolve()
      .pipe(catchError(() => of(null)));

/** Home and Dashboard Routes */
const routes: Routes = [
  Route.withShell([
    {
      path: '',
      redirectTo: '/home',
      pathMatch: 'full'
    },
    {
      path: 'home',
      component: HomeComponent,
      data: { title: 'Home' }
    },
    {
      path: 'dashboard',
      component: DashboardComponent,
      data: { title: 'Global Financial Dashboard', breadcrumb: 'Global Financial Dashboard' },
      resolve: {
        offices: OfficesResolver,
        products: LoanProductsResolver
      }
    },
    {
      // The origination dashboard on its own page, opened from the side menu.
      path: 'dashboard/origination',
      component: OriginationDashboardComponent,
      canActivate: [creditOriginationStatusGuard],
      data: {
        title: 'creditOrigination.dashboard.title',
        breadcrumb: 'creditOrigination.dashboard.title',
        permissions: [CREDIT_ORIGINATION_BOARD_PERMISSION]
      },
      resolve: {
        offices: optionalFilter(OfficesResolver),
        products: optionalFilter(LoanProductsResolver)
      }
    },
    {
      // Read-only board of a Twenty CRM application without a Mifos X loan, keyed by its Application ID.
      path: 'dashboard/origination/prospects/:applicationId',
      component: CreditOriginationStatusComponent,
      canActivate: [creditOriginationStatusGuard],
      data: {
        title: 'creditOrigination.title',
        breadcrumb: 'creditOrigination.title',
        permissions: [CREDIT_ORIGINATION_BOARD_PERMISSION]
      }
    },
    {
      // Read-only regulatory state of one credit file, opened from Files and Retention in the financial panel.
      path: 'dashboard/files/:fileKey',
      component: CreditFileDetailComponent,
      canActivate: [creditOriginationStatusGuard],
      data: {
        title: 'filesRetention.creditFile',
        breadcrumb: 'filesRetention.creditFile',
        permissions: [CREDIT_ORIGINATION_BOARD_PERMISSION]
      }
    },
    {
      path: 'reporting-dashboard',
      component: ReportingDashboardComponent,
      data: { title: 'labels.menus.Reporting Dashboard', breadcrumb: 'Reporting Dashboard' }
    }
  ])
];

/**
 * Home Routing Module
 *
 * Configures the home and dashboard routes.
 */
@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  providers: [
    OfficesResolver,
    LoanProductsResolver
  ]
})
export class HomeRoutingModule {}
