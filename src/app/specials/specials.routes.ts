/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Routes } from '@angular/router';

/** Custom Services */
import { Route } from '../core/route/route.service';

/** Custom Components and Guards */
import { CatalogUpdatesComponent } from '../organization/base-teller/catalog-updates/catalog-updates.component';
import { catalogUpdatesGuard } from '../organization/base-teller/catalog-updates/catalog-updates.guard';

/**
 * Routes of the Specials toolbar tab.
 *
 * The WEB-1254 user story places Catalog Updates at "Specials > Catalog Update" (WEB-1497). The screen, its service
 * and its guard remain the Base Teller ones; only their place in the navigation is defined here. The former
 * `/organization/base-teller/catalog-updates` URL redirects to this route.
 *
 * Specials has no page of its own, so its breadcrumb is plain text and `/specials` opens its only screen.
 */
export const SPECIALS_ROUTES: Routes = [
  Route.withShell([
    {
      path: '',
      data: { breadcrumb: 'labels.menus.Specials', addBreadcrumbLink: false },
      children: [
        {
          path: '',
          pathMatch: 'full',
          redirectTo: 'catalog-updates'
        },
        {
          path: 'catalog-updates',
          component: CatalogUpdatesComponent,
          canActivate: [catalogUpdatesGuard],
          data: { title: 'labels.heading.Catalog Updates', breadcrumb: 'labels.heading.Catalog Updates' }
        }
      ]
    }
  ])
];
