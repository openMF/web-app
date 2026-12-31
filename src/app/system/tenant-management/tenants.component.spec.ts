/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of, throwError } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { environment } from '../../../environments/environment';
import { Tenant, TenantsPage } from './models/tenant.model';
import { TenantManagementService } from './tenant-management.service';
import { TenantsComponent } from './tenants.component';

const tenant = (id: number, identifier: string, status: Tenant['status'] = 'ACTIVE'): Tenant => ({
  id,
  identifier,
  name: `Bank ${identifier}`,
  timezoneId: 'Asia/Kolkata',
  status,
  createdDate: '2026-09-14T10:15:30Z',
  connection: {
    id,
    schemaName: `mifostenant_${identifier}`,
    schemaServer: 'localhost',
    schemaServerPort: '5432',
    schemaUsername: 'fineract',
    autoUpdate: true
  }
});

describe('TenantsComponent', () => {
  const enableRBAC = environment.productionModeEnableRBAC;
  const getTenants = jest.fn();
  const setDiscoveredTenantIdentifiers = jest.fn();

  const create = (permissions?: string[]) =>
    createListPage(
      TenantsComponent,
      [
        { provide: TenantManagementService, useValue: { getTenants } },
        {
          provide: SettingsService,
          useValue: {
            setDiscoveredTenantIdentifiers,
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' },
            decimals: '2'
          }
        }
      ],
      permissions
    );

  beforeEach(() => {
    setDiscoveredTenantIdentifiers.mockReset();
    getTenants.mockReset().mockReturnValue(
      of<TenantsPage>({ pageItems: [
          tenant(1, 'acme'),
          tenant(2, 'beta', null)
        ], totalFilteredRecords: 2 })
    );
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  it('shows the tenants, also with a status that the backend does not recognise', () => {
    expect(create().rows()).toEqual([
      [
        'acme',
        'Bank acme',
        'mifostenant_acme',
        '14 September 2026',
        'Active'
      ],
      [
        'beta',
        'Bank beta',
        'mifostenant_beta',
        '14 September 2026',
        'labels.text.Unrecognised status'
      ]
    ]);
  });

  it('shows the details and the database connection of a tenant', () => {
    const page = create();
    page.select('acme');
    expect(page.details()).toEqual([
      'labels.inputs.Name: Bank acme',
      'labels.inputs.Time Zone: Asia/Kolkata',
      'labels.inputs.Created On: 14 September 2026',
      'labels.inputs.Schema Name: mifostenant_acme',
      'labels.inputs.Schema Server: localhost',
      'labels.inputs.Schema Server Port: 5432',
      'labels.inputs.Schema Username: fineract'
    ]);
  });

  it('loads every page of a long list', () => {
    const page = (offset: number, count: number) =>
      of<TenantsPage>({
        pageItems: Array.from({ length: count }, (_, index) => tenant(offset + index, `t${offset + index}`)),
        totalFilteredRecords: 203
      });
    getTenants.mockImplementation(({ offset }) => page(offset, offset === 0 ? 200 : 3));
    const list = create();
    expect(getTenants.mock.calls).toEqual([
      [{ offset: 0, limit: 200 }],
      [{ offset: 200, limit: 200 }]
    ]);
    expect(list.text(list.element.querySelector('.list-page-summary-count'))).toBe('labels.inputs.Total: 203');
    expect(setDiscoveredTenantIdentifiers.mock.calls[0][0]).toHaveLength(203);
  });

  it('remembers the identifiers for the login tenant selector', () => {
    create();
    expect(setDiscoveredTenantIdentifiers).toHaveBeenCalledWith([
      'acme',
      'beta'
    ]);
  });

  it('does not remember an empty or incomplete list', () => {
    getTenants.mockReturnValueOnce(of({ pageItems: [], totalFilteredRecords: 0 }));
    const page = create();
    getTenants
      .mockReturnValueOnce(of({ pageItems: [tenant(1, 'acme')], totalFilteredRecords: 2 }))
      .mockReturnValueOnce(throwError(() => new Error('500')));
    page.fixture.debugElement.children[0].componentInstance.fetchItems();
    page.fixture.detectChanges();
    expect(page.button('labels.buttons.Retry')).toBeDefined();
    expect(setDiscoveredTenantIdentifiers).not.toHaveBeenCalled();
  });

  it('does not remember a list that ends before its total', () => {
    getTenants
      .mockReturnValueOnce(of({ pageItems: [tenant(1, 'acme')], totalFilteredRecords: 2 }))
      .mockReturnValueOnce(of({ pageItems: [], totalFilteredRecords: 2 }));
    expect(create().names()).toEqual(['acme']);
    expect(getTenants).toHaveBeenCalledTimes(2);
    expect(setDiscoveredTenantIdentifiers).not.toHaveBeenCalled();
  });

  it('offers Create and Edit to every master user, whatever their permissions', () => {
    environment.productionModeEnableRBAC = true;
    const page = create([]);
    expect(page.button('labels.buttons.Create Tenant')).toBeDefined();
    expect(page.button('labels.buttons.Edit acme')).toBeDefined();
  });
});
