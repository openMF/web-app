/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

/** rxjs Imports */
import { EMPTY, Observable } from 'rxjs';
import { expand, reduce, tap } from 'rxjs/operators';

/** Custom Imports */
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat, dateTime } from 'app/shared/list-page/list-page-format';
import { ListPageConfig } from 'app/shared/list-page/list-page.model';
import { SettingsService } from 'app/settings/settings.service';
import { Tenant, TenantsPage } from './models/tenant.model';
import { TenantManagementService } from './tenant-management.service';

/** The most tenants that the backend returns at once. */
const PAGE_SIZE = 200;

const UNRECOGNISED = 'UNRECOGNISED';

/**
 * Tenants component.
 */
@Component({
  selector: 'mifosx-tenants',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TenantsComponent {
  private tenantManagementService = inject(TenantManagementService);
  private settingsService = inject(SettingsService);
  private format = inject(ListPageFormat);

  // The master sign-in guards these pages, so their actions need no permission.
  readonly config: ListPageConfig<Tenant> = {
    title: 'labels.heading.Tenant Management',
    icon: 'building',
    load: () => this.loadTenants(),
    create: { label: 'labels.buttons.Create Tenant' },
    links: [{ label: 'labels.buttons.Edit', icon: 'edit', path: 'edit' }],
    columns: [
      { id: 'identifier', label: 'labels.inputs.Tenant Identifier', value: (tenant) => tenant.identifier },
      { id: 'name', label: 'labels.inputs.Name', value: (tenant) => tenant.name },
      {
        id: 'schemaName',
        label: 'labels.inputs.Schema Name',
        value: (tenant) => tenant.connection?.schemaName ?? '',
        hideWithDetails: true
      },
      {
        id: 'createdDate',
        label: 'labels.inputs.Created On',
        value: (tenant) => this.format.date(tenant.createdDate),
        sortBy: (tenant) => dateTime(tenant.createdDate)
      },
      {
        id: 'status',
        label: 'labels.inputs.Status',
        value: (tenant) => this.status(tenant.status),
        badge: (tenant) => (tenant.status === 'ACTIVE' ? 'active' : 'inactive')
      }
    ],
    filters: [
      {
        id: 'status',
        label: 'labels.inputs.Status',
        kind: 'chips',
        value: (tenant) => tenant.status ?? UNRECOGNISED,
        optionLabel: (status) => this.status(status)
      }
    ],
    details: (tenant) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Name', value: tenant.name },
          { label: 'labels.inputs.Time Zone', value: tenant.timezoneId },
          { label: 'labels.inputs.Description', value: tenant.description },
          { label: 'labels.inputs.Contact Email', value: tenant.contactEmail },
          { label: 'labels.inputs.Created On', value: this.format.date(tenant.createdDate) },
          { label: 'labels.inputs.Updated on', value: this.format.date(tenant.lastModifiedDate) }
        ]
      },
      {
        title: 'labels.heading.Database Connection',
        items: [
          { label: 'labels.inputs.Schema Name', value: tenant.connection?.schemaName },
          { label: 'labels.inputs.Schema Server', value: tenant.connection?.schemaServer },
          { label: 'labels.inputs.Schema Server Port', value: tenant.connection?.schemaServerPort },
          { label: 'labels.inputs.Schema Username', value: tenant.connection?.schemaUsername }
        ]
      }
    ]
  };

  /** Loads every page of tenants, and remembers their identifiers for the login page's tenant selector. */
  private loadTenants(): Observable<Tenant[]> {
    let offset = 0;
    let total = 0;
    const nextPage = () => this.tenantManagementService.getTenants({ offset, limit: PAGE_SIZE });
    return nextPage().pipe(
      expand((page) => {
        offset += page.pageItems.length;
        total = page.totalFilteredRecords;
        return page.pageItems.length > 0 && offset < total ? nextPage() : EMPTY;
      }),
      reduce<TenantsPage, Tenant[]>(
        (tenants, page) => [
          ...tenants,
          ...page.pageItems
        ],
        []
      ),
      tap((tenants) => {
        // An incomplete list would remove the other tenants from the selector.
        if (tenants.length > 0 && tenants.length >= total) {
          this.settingsService.setDiscoveredTenantIdentifiers(tenants.map((tenant) => tenant.identifier));
        }
      })
    );
  }

  /** Name of a status. A tenant has none when its stored status is not one that the backend recognises. */
  private status(status: string | null): string {
    return status && status !== UNRECOGNISED
      ? this.format.catalog(status)
      : this.format.translate('labels.text.Unrecognised status');
  }
}
