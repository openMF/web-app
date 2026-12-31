/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { describe, expect, it, jest } from '@jest/globals';
import { of } from 'rxjs';

import { RecordDocumentsResolver } from './record-documents.resolver';
import { RecordDocumentsService } from './record-documents.service';

describe('RecordDocumentsResolver', () => {
  it('loads the documents of the record that the route data points to', () => {
    const getDocuments = jest.fn(() => of([{ id: 3 }]));
    TestBed.configureTestingModule({
      providers: [{ provide: RecordDocumentsService, useValue: { getDocuments } }]
    });
    const route = {
      data: { documentsResource: 'savings', documentsRecordParam: 'fixedDepositAccountId' },
      parent: { paramMap: convertToParamMap({ clientId: '1', fixedDepositAccountId: '33' }) }
    } as unknown as ActivatedRouteSnapshot;
    let documents: any;

    TestBed.inject(RecordDocumentsResolver)
      .resolve(route)
      .subscribe((data) => (documents = data));

    expect(getDocuments).toHaveBeenCalledWith('savings', '33');
    expect(documents).toEqual([{ id: 3 }]);
  });
});
