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

import { CatalogCodeLists, ServiceCatalogService } from './service-catalog.service';

describe('ServiceCatalogService', () => {
  let service: ServiceCatalogService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(ServiceCatalogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('returns the ID of a created requirement', () => {
    let id: number;
    service
      .createRequirement(5, {
        requirementType: 'OTHER',
        name: 'Folio',
        description: null,
        mandatory: true,
        displayOrder: 0,
        documentTypeIds: []
      })
      .subscribe((value) => (id = value));

    http.expectOne({ method: 'POST', url: '/v2/service-catalog/5/requirements' }).flush({ resourceId: 30 });
    expect(id).toBe(30);
  });

  it('changes the status with a command', () => {
    service.setActive(5, false).subscribe();

    http.expectOne({ method: 'POST', url: '/v2/service-catalog/5?command=deactivate' }).flush({});
  });

  it('reads both code lists by name, sorted by position', () => {
    let lists: CatalogCodeLists;
    service.getCodeLists().subscribe((value) => (lists = value));

    http.expectOne('/codes').flush([{ id: 1, name: 'Customer Identifier' }]);
    http.expectOne('/codes/1/codevalues').flush([
      { id: 22, name: 'Old card', active: false, position: 2 },
      { id: 21, name: 'Passport', active: true, position: 1 }
    ]);
    expect(lists).toEqual({
      categories: [],
      documentTypes: [
        { id: 21, name: 'Passport', active: true },
        { id: 22, name: 'Old card', active: false }
      ]
    });
  });

  it('reports unreadable code lists without failing', () => {
    let lists: CatalogCodeLists;
    service.getCodeLists().subscribe((value) => (lists = value));

    http.expectOne('/codes').flush({}, { status: 403, statusText: 'Forbidden' });
    expect(lists).toEqual({ categories: null, documentTypes: null });
  });
});
