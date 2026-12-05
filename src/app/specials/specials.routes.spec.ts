/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationGuard } from 'app/core/authentication/authentication.guard';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ShellComponent } from 'app/core/shell/shell.component';
import { Dates } from 'app/core/utils/dates';
import { BaseTellerService, CatalogUpdateResponse } from 'app/organization/base-teller/base-teller.service';
import { CatalogUpdatesComponent } from 'app/organization/base-teller/catalog-updates/catalog-updates.component';
import { catalogUpdatesGuard } from 'app/organization/base-teller/catalog-updates/catalog-updates.guard';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { SPECIALS_ROUTES } from './specials.routes';

@Component({ template: '' })
class BlankComponent {}

const status = (
  category: CatalogUpdateResponse['category'],
  value: CatalogUpdateResponse['status']
): CatalogUpdateResponse => ({
  category,
  lastUpdatedAt: '2026-10-20T14:43:29Z',
  lastAttemptAt: '2026-10-20T14:43:29Z',
  needsUpdate: value !== 'CURRENT',
  status: value,
  failureCode: null
});

/**
 * WEB-1497: Catalog Updates opens in the Specials tab, as the WEB-1254 user story requires. Rendering, permissions and
 * synchronization stay covered by the component and guard specs; this covers only what the Specials route adds.
 */
describe('Specials routes', () => {
  const [shell] = SPECIALS_ROUTES;
  const originalRbac = environment.productionModeEnableRBAC;
  let service: jest.Mocked<BaseTellerService>;

  async function open(url: string, statuses: CatalogUpdateResponse[]) {
    environment.productionModeEnableRBAC = true;
    service = {
      getCatalogUpdates: jest.fn(() => of(statuses)),
      getCatalogUpdate: jest.fn(),
      synchronizeCatalog: jest.fn()
    } as unknown as jest.Mocked<BaseTellerService>;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([
          { path: 'specials', children: shell.children },
          { path: 'home', component: BlankComponent }
        ]),
        provideNoopAnimations(),
        { provide: BaseTellerService, useValue: service },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['READ_BASE_TELLER_CATALOG_UPDATE'] }) }
        },
        { provide: SettingsService, useValue: { datetimeFormat: 'dd MMMM yyyy HH:mm:ss', language: { code: 'en' } } },
        {
          provide: Dates,
          useValue: { angularToMomentFormat: () => 'DD MMMM YYYY HH:mm:ss', getMomentLocale: () => 'en' }
        }
      ]
    });
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(url);
    return { harness, component };
  }

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = originalRbac;
  });

  it('nests Catalog Updates, guarded, in the authenticated shell under a plain-text Specials breadcrumb', () => {
    const [specials] = shell.children!;
    const catalogUpdates = specials.children!.find((route) => route.path === 'catalog-updates');

    expect(shell.component).toBe(ShellComponent);
    expect(shell.canActivate).toContain(AuthenticationGuard);
    expect(specials.data).toEqual({ breadcrumb: 'labels.menus.Specials', addBreadcrumbLink: false });
    expect(catalogUpdates?.component).toBe(CatalogUpdatesComponent);
    expect(catalogUpdates?.canActivate).toEqual([catalogUpdatesGuard]);
    expect(catalogUpdates?.data).toEqual({
      title: 'labels.heading.Catalog Updates',
      breadcrumb: 'labels.heading.Catalog Updates'
    });
  });

  it('opens Catalog Updates from /specials and only reads the statuses', async () => {
    const { harness, component } = await open('/specials', [
      status('GENERAL', 'CURRENT'),
      status('ACCOUNTING', 'UPDATE_REQUIRED'),
      status('USERS', 'UPDATE_REQUIRED')
    ]);

    expect(TestBed.inject(Router).url).toBe('/specials/catalog-updates');
    expect(component).toBeInstanceOf(CatalogUpdatesComponent);
    expect(harness.routeNativeElement!.querySelectorAll('.catalog-card')).toHaveLength(3);
    expect(service.getCatalogUpdates).toHaveBeenCalledTimes(1);
    expect(service.synchronizeCatalog).not.toHaveBeenCalled();
  });

  it('stops monitoring when the user leaves and reloads authoritative statuses on return', async () => {
    jest.useFakeTimers();
    const updating = [
      status('GENERAL', 'UPDATING'),
      status('ACCOUNTING', 'CURRENT'),
      status('USERS', 'CURRENT')
    ];
    const { harness, component: first } = await open('/specials/catalog-updates', updating);
    service.getCatalogUpdate.mockReturnValue(of(updating[0]));

    jest.advanceTimersByTime(5000);
    expect(service.getCatalogUpdate).toHaveBeenCalledTimes(1);

    await harness.navigateByUrl('/home');
    jest.advanceTimersByTime(15000);
    expect(service.getCatalogUpdate).toHaveBeenCalledTimes(1);

    const second = await harness.navigateByUrl('/specials/catalog-updates', CatalogUpdatesComponent);
    expect(second).not.toBe(first);
    expect(service.getCatalogUpdates).toHaveBeenCalledTimes(2);

    // The backend still reports the refresh as running, so monitoring resumes: one poll per interval.
    jest.advanceTimersByTime(5000);
    expect(service.getCatalogUpdate).toHaveBeenCalledTimes(2);
    expect(service.synchronizeCatalog).not.toHaveBeenCalled();
  });
});
