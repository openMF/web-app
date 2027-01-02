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
import { describe, expect, it, jest, beforeEach, afterEach } from '@jest/globals';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { GroupsService } from './groups.service';

describe('GroupsService', () => {
  let service: GroupsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        GroupsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    service = TestBed.inject(GroupsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads all the groups of an office', () => {
    service.getGroupsByOfficeId(3).subscribe();

    const request = httpMock.expectOne((req) => req.url === '/groups');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('officeId')).toBe('3');
    expect(request.request.params.has('orphansOnly')).toBe(false);
    request.flush([]);
  });

  it('loads only the groups of an office that are not in a center', () => {
    service.getGroupsByOfficeId(3, true).subscribe();

    const request = httpMock.expectOne((req) => req.url === '/groups');
    expect(request.request.params.get('officeId')).toBe('3');
    expect(request.request.params.get('orphansOnly')).toBe('true');
    request.flush([]);
  });

  it('loads the group template for an office', () => {
    service.getStaff(3).subscribe();

    const request = httpMock.expectOne((req) => req.url === '/groups/template');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('officeId')).toBe('3');
    expect(request.request.params.get('staffInSelectedOfficeOnly')).toBe('true');
    expect(request.request.params.has('centerId')).toBe(false);
    request.flush({});
  });

  it('loads the group template for a center', () => {
    service.getCenterGroupTemplate(7).subscribe();

    const request = httpMock.expectOne((req) => req.url === '/groups/template');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('centerId')).toBe('7');
    expect(request.request.params.has('officeId')).toBe(false);
    request.flush({});
  });

  it('reads the saved meetings without the cache', () => {
    service.getMeetings('centers', 4).subscribe();
    service.getMeeting('centers', 4, 9).subscribe();

    const requests = [
      httpMock.expectOne('/centers/4/meetings?limit=100'),
      httpMock.expectOne('/centers/4/meetings/9')
    ];
    requests.forEach((request) => {
      expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
      request.flush([]);
    });
  });

  it.each([
    [
      'MariaDB',
      { activeClients: 3, overdueGroupLoans: 0 }
    ],
    [
      'PostgreSQL',
      { activeclients: 3, overduegrouploans: 0 }
    ]
  ])('reads the summary counts from %s', (_database, row) => {
    const loaded = jest.fn();
    service.getGroupSummary('7').subscribe(loaded);
    httpMock.expectOne((req) => req.url === '/runreports/GroupSummaryCounts').flush([row]);

    expect(loaded).toHaveBeenCalledWith([{ activeclients: 3, overduegrouploans: 0 }]);
  });
});
