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
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { nextSessionEpoch } from 'app/core/authentication/session-epoch';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { SettingsService } from 'app/settings/settings.service';
import { IndustryCatalogService } from './industry-catalog.service';
import { OccupationService } from './occupation.service';
import {
  childrenOf,
  industryClass,
  industryMetadata,
  occupation,
  SECTORS
} from './testing/economic-classification.fixtures';

describe('classification catalog services', () => {
  let http: HttpTestingController;
  let industries: IndustryCatalogService;
  let occupations: OccupationService;
  const settings = { server: 'https://bank.example', tenantIdentifier: 'default' };
  const credentials = { userId: 7, sessionId: 'session-a' };

  beforeEach(() => {
    settings.server = 'https://bank.example';
    settings.tenantIdentifier = 'default';
    credentials.userId = 7;
    credentials.sessionId = 'session-a';
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: settings },
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    industries = TestBed.inject(IndustryCatalogService);
    occupations = TestBed.inject(OccupationService);
  });

  afterEach(() => http.verify());

  it('calls the BE-01 paths relative to the versioned API root and handles errors locally', () => {
    industries.getMetadata().subscribe();
    industries.getClassByCode('211112').subscribe();
    industries.getClassById(211112).subscribe();
    occupations.getMetadata().subscribe();
    occupations.getById(2271).subscribe();

    for (const url of [
      '/industry-catalog/metadata',
      '/industry-catalog/classes/211112',
      '/industry-catalog/classes/id/211112',
      '/occupations/metadata',
      '/occupations/id/2271'
    ]) {
      const request = http.expectOne(url);
      expect(request.request.url.startsWith('/v1')).toBe(false);
      expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
      expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
      request.flush({});
    }
  });

  it('searches with the documented default limits and clamps to the backend maximum', () => {
    industries.searchClasses(' gas natural ').subscribe();
    industries.searchClasses('2111', 500).subscribe();
    occupations.search('ingeniero').subscribe();

    const classSearch = http.expectOne(
      (request) => request.url === '/industry-catalog/classes/search' && request.params.get('q') === 'gas natural'
    );
    expect(classSearch.request.params.get('limit')).toBe('25');
    const codeSearch = http.expectOne((request) => request.params.get('q') === '2111');
    expect(codeSearch.request.params.get('limit')).toBe('50');
    const occupationSearch = http.expectOne((request) => request.url === '/occupations/search');
    expect(occupationSearch.request.params.get('limit')).toBe('20');
    for (const request of [
      classSearch,
      codeSearch,
      occupationSearch
    ]) {
      request.flush({ catalog: null, matchedBy: 'NAME', items: [], truncated: false });
    }
  });

  it('asks for popular classes without an office so the server uses the signed-in user’s office', () => {
    const received = jest.fn();
    industries.getPopularClasses().subscribe(received);

    const request = http.expectOne((value) => value.url === '/industry-catalog/classes/popular');
    expect(request.request.params.get('limit')).toBe('3');
    expect(request.request.params.has('officeId')).toBe(false);
    request.flush({ officeId: 2, institutionFallback: true, items: [industryClass()] });
    expect(received).toHaveBeenCalledWith(expect.objectContaining({ institutionFallback: true }));
  });

  it('reuses tree reads only within the same tenant, user, sign-in and catalog revision', () => {
    const metadata = industryMetadata();
    const read = () => {
      const received = jest.fn();
      industries.getChildren('21', metadata).subscribe(received);
      return received;
    };

    read();
    http.expectOne('/industry-catalog/nodes/21/children').flush(childrenOf('21'));
    expect(read()).toHaveBeenCalledWith(childrenOf('21'));
    http.expectNone('/industry-catalog/nodes/21/children');

    settings.tenantIdentifier = 'other-bank';
    read();
    http.expectOne('/industry-catalog/nodes/21/children').flush(childrenOf('21'));

    credentials.userId = 8;
    read();
    http.expectOne('/industry-catalog/nodes/21/children').flush(childrenOf('21'));

    nextSessionEpoch();
    read();
    http.expectOne('/industry-catalog/nodes/21/children').flush(childrenOf('21'));
  });

  it('reads the tree again after a catalog revision or version change', () => {
    industries.getSectors(industryMetadata()).subscribe();
    http.expectOne('/industry-catalog/sectors').flush(SECTORS);
    industries.getSectors(industryMetadata()).subscribe();
    http.expectNone('/industry-catalog/sectors');

    const revised = industryMetadata();
    revised.versions = revised.versions.map((version) => (version.active ? { ...version, revision: 8 } : version));
    industries.getSectors(revised).subscribe();
    http.expectOne('/industry-catalog/sectors').flush(SECTORS);

    industries.getSectors(industryMetadata({ activeVersion: null })).subscribe();
    http.expectOne('/industry-catalog/sectors').flush([]);
  });

  it('never caches a failed read, a response that arrives for another user, metadata or searches', () => {
    const metadata = industryMetadata();
    industries.getChildren('21', metadata).subscribe({ error: () => undefined });
    http.expectOne('/industry-catalog/nodes/21/children').flush({}, { status: 503, statusText: 'Unavailable' });

    industries.getChildren('21', metadata).subscribe();
    const late = http.expectOne('/industry-catalog/nodes/21/children');
    credentials.userId = 8;
    late.flush(childrenOf('21'));
    credentials.userId = 7;
    industries.getChildren('21', metadata).subscribe();
    http.expectOne('/industry-catalog/nodes/21/children').flush(childrenOf('21'));

    industries.getMetadata().subscribe();
    industries.getMetadata().subscribe();
    expect(http.match('/industry-catalog/metadata')).toHaveLength(2);
    occupations.search('ingeniero').subscribe();
    occupations.search('ingeniero').subscribe();
    const searches = http.match((request) => request.url === '/occupations/search');
    expect(searches).toHaveLength(2);
    searches.forEach((request) =>
      request.flush({ catalog: null, matchedBy: 'NAME', items: [occupation()], truncated: false })
    );
  });
});
