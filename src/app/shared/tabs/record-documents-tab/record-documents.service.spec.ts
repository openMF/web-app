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
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { RecordDocumentsResource, RecordDocumentsService } from './record-documents.service';

describe('RecordDocumentsService', () => {
  let service: RecordDocumentsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(RecordDocumentsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each<RecordDocumentsResource>([
    'groups',
    'centers',
    'staff',
    'savings'
  ])('reads and changes the documents of a record under /%s', (resource) => {
    const data = new FormData();
    const answers: any[] = [];

    service.getDocuments(resource, '7').subscribe((answer) => answers.push(answer));
    http.expectOne({ method: 'GET', url: `/${resource}/7/documents` }).flush([{ id: 3 }]);

    service.uploadDocument(resource, '7', data).subscribe();
    const upload = http.expectOne({ method: 'POST', url: `/${resource}/7/documents` });
    expect(upload.request.body).toBe(data);
    upload.flush({ resourceId: 4 });

    service.replaceDocument(resource, '7', '3', data).subscribe();
    const replace = http.expectOne({ method: 'PUT', url: `/${resource}/7/documents/3` });
    expect(replace.request.body).toBe(data);
    replace.flush({ resourceId: 3 });

    const file = new Blob(['%PDF-1.4']);
    service.downloadDocument(resource, '7', '3').subscribe((answer) => answers.push(answer));
    const download = http.expectOne({ method: 'GET', url: `/${resource}/7/documents/3/attachment` });
    expect(download.request.responseType).toBe('blob');
    download.flush(file);

    service.deleteDocument(resource, '7', '3').subscribe();
    http.expectOne({ method: 'DELETE', url: `/${resource}/7/documents/3` }).flush({ resourceId: 3 });

    expect(answers).toEqual([
      [{ id: 3 }],
      file
    ]);
  });
});
