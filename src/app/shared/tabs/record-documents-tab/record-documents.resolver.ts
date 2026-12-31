/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';
import { Observable } from 'rxjs';
import { RecordDocumentsService } from './record-documents.service';

/**
 * Loads the documents of a record. The route data names the API resource (`documentsResource`) and
 * the route parameter that holds the record id (`documentsRecordParam`).
 */
@Injectable({
  providedIn: 'root'
})
export class RecordDocumentsResolver {
  private recordDocumentsService = inject(RecordDocumentsService);

  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const { documentsResource, documentsRecordParam } = route.data;
    return this.recordDocumentsService.getDocuments(documentsResource, route.parent.paramMap.get(documentsRecordParam));
  }
}
