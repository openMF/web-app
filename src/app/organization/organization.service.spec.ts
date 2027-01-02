/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { OrganizationService } from './organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';

describe('Office extension API contracts', () => {
  let service: OrganizationService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: {} }
      ] });
    service = TestBed.inject(OrganizationService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('uses the strong profile ETag as a condition on the office type write', () => {
    service.getOfficeProfile(2).subscribe((profile) => service.setOfficeType(2, 'MOBILE', profile.etag).subscribe());
    const url = '/v2/offices/2/operational-profile';
    http.expectOne(url).flush({ officeId: 2, officeType: 'FIXED' }, { headers: { ETag: '"revision-1"' } });
    const write = http.expectOne(url);
    expect(write.request.headers.get('If-Match')).toBe('"revision-1"');
    write.flush({});
  });
  it('bypasses cached status on every branch profile read', () => {
    service.getOfficeProfile(2).subscribe();
    const req = http.expectOne('/v2/offices/2/operational-profile');
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({ officeId: 2, status: 'ACTIVE' });
  });
  it('reads the loan without a fields filter that Fineract rejects for clientOfficeId', () => {
    const result = jest.fn();
    service.getLoanOffice('10').subscribe(result);
    http.expectOne('/loans/10').flush({ clientOfficeId: 2, clientId: 58 });
    expect(result).toHaveBeenCalledWith(2);
  });
  it.each([
    'loans',
    'working-capital-loans'
  ])('resolves the borrower office for %s without embedded office data', (resource) => {
    const result = jest.fn();
    service.getLoanOffice('7', resource === 'working-capital-loans').subscribe(result);
    http.expectOne(`/${resource}/7`).flush({ clientId: 5 });
    http.expectOne('/clients/5?fields=officeId').flush({ officeId: 9 });
    expect(result).toHaveBeenCalledWith(9);
  });
  it('normalizes local times before sorting mobile stops', () => {
    const result = jest.fn();
    service.getMobileStops(2).subscribe(result);
    http.expectOne('/v2/offices/2/mobile-stops').flush([{ arrivalTime: [
          9,
          0,
          0
        ], departureTime: '10:00:30' }]);
    expect(result).toHaveBeenCalledWith([{ arrivalTime: '09:00', departureTime: '10:00:30' }]);
  });
  it('creates and rereads the saved office address using the plugin API', () => {
    const address = { addressTypeId: 1, street: 'Persistence test', latitude: 0, longitude: 0 };
    service.createOfficeAddress('2', address).subscribe();
    const create = http.expectOne('/v2/offices/2/addresses');
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(address);
    create.flush({ entityId: 7 });
    service
      .getOfficeAddresses('2')
      .subscribe((addresses) => expect(addresses).toEqual([{ ...address, officeAddressId: 7 }]));
    const read = http.expectOne('/v2/offices/2/addresses');
    expect(read.request.method).toBe('GET');
    read.flush([{ ...address, officeAddressId: 7 }]);
  });
  it('uses real services and schedules resources', () => {
    service.getOfficeServices('2').subscribe();
    http.expectOne('/v2/offices/2/services').flush([]);
    service.getOfficeSchedules('2').subscribe();
    http.expectOne('/v2/offices/2/schedules').flush({ officeId: 2, days: [] });
  });
  it('puts the complete schedule body to the selected office resource', () => {
    const schedule = { days: [
        { weekday: 'MONDAY', enabled: true, openingTime: '08:00', closingTime: '18:00' },
        ...[
          'TUESDAY',
          'WEDNESDAY',
          'THURSDAY',
          'FRIDAY',
          'SATURDAY',
          'SUNDAY'
        ].map((weekday) => ({ weekday, enabled: false }))
      ] };
    service.updateOfficeSchedules('2', schedule).subscribe();
    const update = http.expectOne('/v2/offices/2/schedules');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual(schedule);
    update.flush({ officeId: 2 });
  });
  it('propagates access errors instead of substituting sample data', () => {
    service.getOfficeAddresses('2').subscribe({ error: (error) => expect(error.status).toBe(403) });
    http.expectOne('/v2/offices/2/addresses').flush({}, { status: 403, statusText: 'Forbidden' });
  });
  it('reads status and type from the operational list in one request', () => {
    const offices = [{ id: 2, name: 'Market', hierarchy: '.2.', status: 'DISABLED', officeType: 'MOBILE' }];
    let result;
    service.getOperationalOffices().subscribe((value) => (result = value));
    const request = http.expectOne({ url: '/v2/offices', method: 'GET' });
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    request.flush(offices);
    expect(result).toEqual(offices);
  });

  it('uses the basic directory when the operational list is absent', () => {
    const offices = [{ id: 1, name: 'Head', hierarchy: '.' }];
    let result;
    service.getOperationalOffices().subscribe((value) => (result = value));
    http.expectOne('/v2/offices').flush({}, { status: 404, statusText: 'Not Found' });
    http.expectOne('/offices').flush(offices);
    expect(result).toEqual(offices);
  });

  it.each([
    403,
    500
  ])('propagates operational list error %i without a directory fallback', (status) => {
    let failure;
    service.getOperationalOffices().subscribe({ error: (error) => (failure = error.status) });
    http.expectOne('/v2/offices').flush({}, { status, statusText: 'Request failed' });
    expect(failure).toBe(status);
    http.expectNone('/offices');
  });

  it('reads offices with the shared error alert unless asked to handle errors locally', () => {
    service.getOffices().subscribe();
    const shared = http.expectOne('/offices');
    expect(shared.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(false);
    shared.flush([]);
    service.getOffices(true).subscribe();
    const local = http.expectOne('/offices');
    expect(local.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(local.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    local.flush([]);
  });

  describe('scheduled reports', () => {
    const pageUrl = (offset: number) => `/reportmailingjobs?offset=${offset}&limit=100`;
    const rows = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, index) => ({ id: from + index }));

    it('reads every page when there are more reports than Fineract returns at a time', () => {
      const result = jest.fn();
      service.getScheduledReports().subscribe(result);
      http.expectOne(pageUrl(0)).flush({ totalFilteredRecords: 201, pageItems: rows(1, 100) });
      http.expectOne(pageUrl(100)).flush({ totalFilteredRecords: 201, pageItems: rows(101, 200) });
      expect(result).not.toHaveBeenCalled();
      http.expectOne(pageUrl(200)).flush({ totalFilteredRecords: 201, pageItems: rows(201, 201) });
      expect(result).toHaveBeenCalledTimes(1);
      expect(result).toHaveBeenCalledWith(rows(1, 201));
    });

    it('sends one request when the first page has every report', () => {
      const result = jest.fn();
      service.getScheduledReports().subscribe(result);
      http.expectOne(pageUrl(0)).flush({ totalFilteredRecords: 2, pageItems: rows(1, 2) });
      expect(result).toHaveBeenCalledWith(rows(1, 2));
    });

    it('stops at an empty page even when the total says that there is more', () => {
      const result = jest.fn();
      service.getScheduledReports().subscribe(result);
      http.expectOne(pageUrl(0)).flush({ totalFilteredRecords: 101, pageItems: rows(1, 100) });
      http.expectOne(pageUrl(100)).flush({ totalFilteredRecords: 101, pageItems: [] });
      expect(result).toHaveBeenCalledWith(rows(1, 100));
    });

    it('fails instead of showing a part of the reports when a later page fails', () => {
      const result = jest.fn();
      const failure = jest.fn();
      service.getScheduledReports().subscribe({ next: result, error: failure });
      http.expectOne(pageUrl(0)).flush({ totalFilteredRecords: 101, pageItems: rows(1, 100) });
      http.expectOne(pageUrl(100)).flush({}, { status: 500, statusText: 'Request failed' });
      expect(result).not.toHaveBeenCalled();
      expect(failure).toHaveBeenCalledTimes(1);
    });
  });
});
