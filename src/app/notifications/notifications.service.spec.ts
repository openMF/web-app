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
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    service = TestBed.inject(NotificationsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the notifications fresh on every poll', () => {
    service.getNotifications(false, 9).subscribe();

    const req = httpMock.expectOne((request) => request.url === '/notifications');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('isRead')).toBe('false');
    expect(req.request.params.get('limit')).toBe('9');
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({ totalFilteredRecords: 0, pageItems: [] });
  });
});
