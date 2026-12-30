/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { OrganizationService } from '../organization.service';
import { BulkImportResolver } from './bulk-import.resolver';

describe('BulkImportResolver', () => {
  it('reads the imports of the opened page past the cache', async () => {
    const getImports = jest.fn().mockReturnValue(of([{ importId: 9 }]));
    TestBed.configureTestingModule({
      providers: [
        BulkImportResolver,
        { provide: OrganizationService, useValue: { getImports } }
      ]
    });
    const route = { params: { 'import-name': 'Clients' } } as unknown as ActivatedRouteSnapshot;

    expect(await firstValueFrom(TestBed.inject(BulkImportResolver).resolve(route))).toEqual([{ importId: 9 }]);
    const [
      entity,
      context
    ] = getImports.mock.calls[0];
    expect(entity).toBe('client');
    expect(context.get(BYPASS_HTTP_CACHE)).toBe(true);
  });
});
