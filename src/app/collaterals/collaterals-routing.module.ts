/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

/** Custom Components */
import { ViewCollateralComponent } from './view-collateral/view-collateral.component';

/** Custom Resolvers */
import { ClientCollateralResolver } from './common-resolvers/client-collateral.resolver';
import { EditCollateralComponent } from './edit-collateral/edit-collateral.component';

const routes: Routes = [
  {
    path: '',
    data: { title: 'Collateral', breadcrumb: 'Collateral', routeParamBreadcrumb: false, addBreadcrumbLink: false },
    children: [
      {
        path: ':collateralId',
        data: { title: 'Collateral View', routeResolveBreadcrumb: [
            'clientCollateralData',
            'name'
          ] },
        resolve: {
          clientCollateralData: ClientCollateralResolver
        },
        runGuardsAndResolvers: 'always',
        children: [
          {
            path: '',
            component: ViewCollateralComponent
          },
          {
            path: 'edit',
            data: { title: 'Edit Collateral', breadcrumb: 'Edit', routeResolveBreadcrumb: false },
            component: EditCollateralComponent
          }
        ]
      }
    ]
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
  declarations: [],
  providers: [
    ClientCollateralResolver
  ]
})
export class CollateralsRoutingModule {}
