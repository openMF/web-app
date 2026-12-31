/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { EntityDocumentsTabComponent } from '../entity-documents-tab/entity-documents-tab.component';
import { RecordDocumentsTabComponent } from './record-documents-tab.component';
import { RecordDocumentsService } from './record-documents.service';

/** Takes the place of the shared tab and gives the test its inputs. */
@Component({ selector: 'mifosx-entity-documents-tab', template: '' })
class EntityDocumentsTabStubComponent {
  @Input() entityId: string;
  @Input() entityType: string;
  @Input() entityDocuments: any[];
  @Input() callbackUpload: (data: FormData) => any;
  @Input() callbackReplace: (documentId: string, data: FormData) => any;
  @Input() callbackDownload: (documentId: string) => any;
  @Input() callbackDelete: (documentId: string) => void;
}

describe('RecordDocumentsTabComponent', () => {
  let fixture: ComponentFixture<RecordDocumentsTabComponent>;
  let service: Record<string, jest.Mock<any>>;
  let route: { data: BehaviorSubject<any>; parent: any };

  const sharedTab = (): EntityDocumentsTabStubComponent =>
    fixture.debugElement.query(By.directive(EntityDocumentsTabStubComponent)).componentInstance;

  beforeEach(() => {
    service = {
      getDocuments: jest.fn(() => of([{ id: 3, name: 'Restored' }])),
      uploadDocument: jest.fn(() => of({ resourceId: 4 })),
      replaceDocument: jest.fn(() => of({ resourceId: 3 })),
      downloadDocument: jest.fn(() => of(new Blob())),
      deleteDocument: jest.fn(() => of({ resourceId: 3 }))
    };
    route = {
      data: new BehaviorSubject({
        documentsResource: 'groups',
        documentsRecordParam: 'groupId',
        recordDocuments: [{ id: 3, name: 'Group rules' }]
      }),
      parent: { snapshot: { paramMap: convertToParamMap({ groupId: '7' }) } }
    };
    TestBed.configureTestingModule({
      imports: [RecordDocumentsTabComponent],
      providers: [
        { provide: RecordDocumentsService, useValue: service },
        { provide: ActivatedRoute, useValue: route }
      ]
    }).overrideComponent(RecordDocumentsTabComponent, {
      remove: { imports: [EntityDocumentsTabComponent] },
      add: { imports: [EntityDocumentsTabStubComponent] }
    });
    fixture = TestBed.createComponent(RecordDocumentsTabComponent);
    fixture.detectChanges();
  });

  it('gives the shared tab the documents of the record', () => {
    expect(sharedTab().entityType).toBe('groups');
    expect(sharedTab().entityId).toBe('7');
    expect(sharedTab().entityDocuments).toEqual([{ id: 3, name: 'Group rules' }]);
  });

  it('sends every action of the shared tab to the record', () => {
    const data = new FormData();

    sharedTab().callbackUpload(data);
    sharedTab().callbackReplace('3', data);
    sharedTab().callbackDownload('3');
    sharedTab().callbackDelete('3');

    expect(service.uploadDocument).toHaveBeenCalledWith('groups', '7', data);
    expect(service.replaceDocument).toHaveBeenCalledWith('groups', '7', '3', data);
    expect(service.downloadDocument).toHaveBeenCalledWith('groups', '7', '3');
    expect(service.deleteDocument).toHaveBeenCalledWith('groups', '7', '3');
    expect(service.getDocuments).not.toHaveBeenCalled();
  });

  it('shows the document again when the server refuses to delete it', () => {
    service.deleteDocument.mockReturnValue(throwError(() => new Error('403')));

    sharedTab().callbackDelete('3');
    fixture.detectChanges();

    expect(service.getDocuments).toHaveBeenCalledWith('groups', '7');
    expect(sharedTab().entityDocuments).toEqual([{ id: 3, name: 'Restored' }]);
  });

  it('ignores a reload that ends after the tab moved on to another record', () => {
    const reload = new Subject<any[]>();
    service.deleteDocument.mockReturnValue(throwError(() => new Error('403')));
    service.getDocuments.mockReturnValue(reload);

    sharedTab().callbackDelete('3');
    route.parent.snapshot.paramMap = convertToParamMap({ groupId: '8' });
    route.data.next({ ...route.data.value, recordDocuments: [{ id: 9, name: 'Other group' }] });
    reload.next([{ id: 3, name: 'Restored' }]);
    fixture.detectChanges();

    expect(sharedTab().entityId).toBe('8');
    expect(sharedTab().entityDocuments).toEqual([{ id: 9, name: 'Other group' }]);
  });
});
