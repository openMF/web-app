/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Observable } from 'rxjs';
import { EntityDocumentsTabComponent } from '../entity-documents-tab/entity-documents-tab.component';
import { RecordDocumentsResource, RecordDocumentsService } from './record-documents.service';

/**
 * Documents tab of a group, center, employee, fixed deposit or recurring deposit. The route says
 * which record it belongs to, see `RecordDocumentsResolver`.
 */
@Component({
  selector: 'mifosx-record-documents-tab',
  templateUrl: './record-documents-tab.component.html',
  imports: [EntityDocumentsTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecordDocumentsTabComponent {
  private route = inject(ActivatedRoute);
  private recordDocumentsService = inject(RecordDocumentsService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  resource: RecordDocumentsResource;
  recordId: string;
  documents: any[] = [];

  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data) => {
      this.resource = data.documentsResource;
      this.recordId = this.route.parent.snapshot.paramMap.get(data.documentsRecordParam);
      this.documents = data.recordDocuments;
      this.cdr.markForCheck();
    });
  }

  uploadDocument = (data: FormData): Observable<any> =>
    this.recordDocumentsService.uploadDocument(this.resource, this.recordId, data);

  replaceDocument = (documentId: string, data: FormData): Observable<any> =>
    this.recordDocumentsService.replaceDocument(this.resource, this.recordId, documentId, data);

  downloadDocument = (documentId: string): Observable<Blob> =>
    this.recordDocumentsService.downloadDocument(this.resource, this.recordId, documentId);

  /** The list drops the document before the server answers, so it is loaded again when the delete fails. */
  deleteDocument = (documentId: string): void => {
    this.recordDocumentsService.deleteDocument(this.resource, this.recordId, documentId).subscribe({
      error: () => this.reloadDocuments()
    });
  };

  private reloadDocuments(): void {
    const { resource, recordId } = this;
    this.recordDocumentsService
      .getDocuments(resource, recordId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((documents) => {
        // The tab stays alive when the route moves on to another record.
        if (resource !== this.resource || recordId !== this.recordId) {
          return;
        }
        this.documents = documents;
        this.cdr.markForCheck();
      });
  }
}
