/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * API resources whose documents are shown in the record documents tab. The server keeps the
 * documents of fixed and recurring deposit accounts under `savings`.
 */
export type RecordDocumentsResource = 'groups' | 'centers' | 'staff' | 'savings';

/** Documents of a record. The calls are the same for every resource, only the path changes. */
@Injectable({
  providedIn: 'root'
})
export class RecordDocumentsService {
  private http = inject(HttpClient);

  getDocuments(resource: RecordDocumentsResource, recordId: string): Observable<any> {
    return this.http.get(this.documentsUrl(resource, recordId));
  }

  uploadDocument(resource: RecordDocumentsResource, recordId: string, data: FormData): Observable<any> {
    return this.http.post(this.documentsUrl(resource, recordId), data);
  }

  replaceDocument(
    resource: RecordDocumentsResource,
    recordId: string,
    documentId: string,
    data: FormData
  ): Observable<any> {
    return this.http.put(`${this.documentsUrl(resource, recordId)}/${documentId}`, data);
  }

  downloadDocument(resource: RecordDocumentsResource, recordId: string, documentId: string): Observable<Blob> {
    return this.http.get(`${this.documentsUrl(resource, recordId)}/${documentId}/attachment`, { responseType: 'blob' });
  }

  deleteDocument(resource: RecordDocumentsResource, recordId: string, documentId: string): Observable<any> {
    return this.http.delete(`${this.documentsUrl(resource, recordId)}/${documentId}`);
  }

  private documentsUrl(resource: RecordDocumentsResource, recordId: string): string {
    return `/${resource}/${recordId}/documents`;
  }
}
