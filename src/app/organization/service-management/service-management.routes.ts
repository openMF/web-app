/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Routes } from '@angular/router';

import { unsavedChangesGuard } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { serviceCatalogGuard } from './service-catalog.guard';
import { ServiceFormComponent } from './service-form/service-form.component';
import { ServiceListComponent } from './service-list/service-list.component';

export const SERVICE_MANAGEMENT_ROUTES: Routes = [
  {
    path: '',
    component: ServiceListComponent,
    canActivate: [serviceCatalogGuard('READ')]
  },
  {
    path: 'create',
    component: ServiceFormComponent,
    canActivate: [serviceCatalogGuard('READ', 'CREATE')],
    canDeactivate: [unsavedChangesGuard],
    data: { title: 'serviceManagement.createTitle', breadcrumb: 'serviceManagement.createTitle' }
  },
  {
    path: ':serviceId/edit',
    component: ServiceFormComponent,
    canActivate: [serviceCatalogGuard('READ', 'UPDATE')],
    canDeactivate: [unsavedChangesGuard],
    data: {
      title: 'serviceManagement.editTitle',
      breadcrumb: 'serviceManagement.editTitle',
      reuseByParam: 'serviceId'
    }
  }
];
