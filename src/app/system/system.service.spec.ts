/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';

import { SystemService } from './system.service';

describe('SystemService datatable entries', () => {
  let service: SystemService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SystemService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    service = TestBed.inject(SystemService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('updates a one-to-many datatable row with the selected row id', async () => {
    const payload = {
      first_name: 'Ada Jane',
      active: false,
      percentage: 0,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd'
    };
    const resultPromise = firstValueFrom(
      service.editEntityDatatableEntryOneToMany('99', '7', 'client_extra_data', payload)
    );

    const req = httpMock.expectOne(
      (request) => request.url === '/datatables/client_extra_data/99/7' && request.method === 'PUT'
    );
    expect(req.request.params.get('genericResultSet')).toBe('true');
    expect(req.request.body).toEqual(payload);
    req.flush({ resourceId: 7 });

    await expect(resultPromise).resolves.toEqual({ resourceId: 7 });
  });

  it('reads the COB catch-up status fresh on every poll', () => {
    service.getCOBCatchUpStatus().subscribe();

    const req = httpMock.expectOne('/loans/is-catch-up-running');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({ isCatchUpRunning: false });
  });

  it('reads the external events fresh every time', () => {
    service.getExternalEventConfiguration().subscribe();

    const req = httpMock.expectOne('/externalevents/configuration');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({ externalEventConfiguration: [] });
  });

  it('reads the newest runs of a job first, and any page and order', () => {
    service.getHistoryScheduler('7').subscribe();
    service.getHistoryScheduler('7', 'start_time', 'ASC', 20, 50).subscribe();

    const url = '/jobs/7/runhistory';
    httpMock.expectOne(`${url}?orderBy=version&sortOrder=DESC&offset=0&limit=10`).flush({});
    httpMock.expectOne(`${url}?orderBy=start_time&sortOrder=ASC&offset=20&limit=50`).flush({});
  });
});
