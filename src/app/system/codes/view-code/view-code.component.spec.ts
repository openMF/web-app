/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ChangeDetectorRef } from '@angular/core';
import { UntypedFormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of, Subject } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { SystemService } from 'app/system/system.service';
import { ViewCodeComponent } from './view-code.component';

describe('ViewCodeComponent code value rows', () => {
  let component: ViewCodeComponent;
  let routeData: Subject<any>;
  let markForCheck: jest.Mock;
  let alert: jest.Mock;
  let navigate: jest.Mock;
  /** Fineract's answer when maker-checker holds the request. */
  const held = { commandId: 42, rollbackTransaction: true };
  let service: {
    createCodeValue: jest.Mock;
    updateCodeValue: jest.Mock;
    deleteCodeValue: jest.Mock;
    deleteCode: jest.Mock;
  };

  beforeEach(() => {
    routeData = new Subject();
    markForCheck = jest.fn();
    alert = jest.fn();
    navigate = jest.fn();
    service = {
      createCodeValue: jest.fn(),
      updateCodeValue: jest.fn(() => of({})),
      deleteCodeValue: jest.fn(() => of({})),
      deleteCode: jest.fn(() => of({}))
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: new Observable<any>((subscriber) => {
              subscriber.next({
                code: { id: 7 },
                codeValues: [{ id: 1, name: 'Original', description: '', position: 0, active: true }]
              });
              return routeData.subscribe(subscriber);
            })
          }
        },
        { provide: SystemService, useValue: service },
        { provide: Router, useValue: { navigate } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: AlertService, useValue: { alert } },
        { provide: UntypedFormBuilder, useValue: new UntypedFormBuilder() },
        { provide: ChangeDetectorRef, useValue: { markForCheck } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ViewCodeComponent());
    component.ngOnInit();
  });

  it('refreshes the view after saving and replaces rows when navigating to another code', () => {
    component.enableRow(0);
    component.codeValues.at(0).patchValue({ name: 'Saved' });
    component.updateCodeValue(0);
    expect(markForCheck).toHaveBeenCalled();
    const response = new Subject<any>();
    service.updateCodeValue.mockReturnValue(response);
    component.enableRow(0);
    component.updateCodeValue(0);
    routeData.next({ code: { id: 8 }, codeValues: [{ id: 2, name: 'Other', position: 1, active: false }] });
    response.next({});
    response.complete();
    expect(component.codeValuesData.map((value) => value.id)).toEqual([2]);
    expect(component.codeValues.at(0).getRawValue().name).toBe('Other');
    expect(component.codeValueRowStatus).toEqual(['disabled']);
  });

  it('restores the latest saved values and active state on cancel', () => {
    component.enableRow(0);
    component.codeValues.at(0).patchValue({ name: 'Saved', isActive: false });
    component.updateCodeValue(0);
    component.enableRow(0);
    component.codeValues.at(0).patchValue({ name: 'Discarded', isActive: true });
    component.disableRow(0);
    expect(component.codeValues.at(0).getRawValue()).toEqual({
      name: 'Saved',
      description: '',
      position: 0,
      isActive: false
    });
  });

  it('deletes the clicked value when new rows are saved in reverse order', () => {
    service.createCodeValue.mockReturnValueOnce(of({ subResourceId: 3 })).mockReturnValueOnce(of({ subResourceId: 2 }));
    component.addCodeValueRow();
    component.addCodeValueRow();
    component.codeValues.at(1).patchValue({ name: 'A', position: 1 });
    component.codeValues.at(2).patchValue({ name: 'B', position: 2 });
    component.addCodeValue(2);
    component.addCodeValue(1);
    component.deleteCodeValue(1);
    expect(service.deleteCodeValue).toHaveBeenCalledWith(7, 2);
    expect(component.codeValuesData.map((value) => value.id)).toEqual([
      1,
      3
    ]);
  });

  it('keeps saved rows aligned when an unsaved row is removed', () => {
    service.createCodeValue.mockReturnValue(of({ subResourceId: 3 }));
    component.addCodeValueRow();
    component.addCodeValueRow();
    component.codeValues.at(2).patchValue({ name: 'B', position: 2 });
    component.addCodeValue(2);
    component.removeNewCodeValue(1);
    component.deleteCodeValue(1);
    expect(service.deleteCodeValue).toHaveBeenCalledWith(7, 3);
  });

  it('tracks the row when an earlier row is removed during a save', () => {
    const response = new Subject<any>();
    service.createCodeValue.mockReturnValue(response);
    component.addCodeValueRow();
    component.addCodeValueRow();
    component.codeValues.at(2).patchValue({ name: 'B', position: 2 });
    component.addCodeValue(2);
    component.addCodeValue(2);
    component.removeNewCodeValue(1);
    response.next({ subResourceId: 3 });
    response.complete();
    expect(service.createCodeValue).toHaveBeenCalledTimes(1);
    expect(component.codeValuesData.map((value) => value.id)).toEqual([
      1,
      3
    ]);
    expect(component.codeValueRowStatus).toEqual([
      'disabled',
      'disabled'
    ]);
  });
  it('preserves edits made while an update is pending', () => {
    const response = new Subject<any>();
    service.updateCodeValue.mockReturnValue(response);
    component.enableRow(0);
    component.codeValues.at(0).patchValue({ name: 'Submitted' });
    component.updateCodeValue(0);
    component.codeValues.at(0).patchValue({ name: 'Newer edit' });
    response.next({});
    response.complete();
    expect(component.codeValues.at(0).getRawValue().name).toBe('Newer edit');
    expect(component.codeValueRowStatus[0]).toBe('edit');
    component.disableRow(0);
    expect(component.codeValues.at(0).getRawValue().name).toBe('Submitted');
  });

  it('keeps edits made while creating a row available for update', () => {
    const response = new Subject<any>();
    service.createCodeValue.mockReturnValue(response);
    component.addCodeValueRow();
    component.codeValues.at(1).patchValue({ name: 'Submitted', position: 1 });
    component.addCodeValue(1);
    component.codeValues.at(1).patchValue({ name: 'Newer edit' });
    response.next({ subResourceId: 2 });
    response.complete();
    expect(component.codeValueRowStatus[1]).toBe('edit');
    component.updateCodeValue(1);
    expect(service.updateCodeValue).toHaveBeenCalledWith(7, 2, expect.objectContaining({ name: 'Newer edit' }));
  });
  it('exposes pending row actions and clears the state after a request completes', () => {
    const response = new Subject<any>();
    service.updateCodeValue.mockReturnValue(response);
    component.enableRow(0);
    component.codeValues.at(0).patchValue({ isActive: false });
    expect(component.isRowPending(0)).toBe(false);
    component.updateCodeValue(0);
    expect(component.isRowPending(0)).toBe(true);
    response.next({});
    response.complete();
    expect(component.isRowPending(0)).toBe(false);
    expect(component.codeValuesData[0].active).toBe(false);
    expect(component.codeValuesData[0].isActive).toBe(false);
  });

  it('clears pending state when a request completes without a response', () => {
    const response = new Subject<any>();
    service.updateCodeValue.mockReturnValue(response);
    component.enableRow(0);
    component.updateCodeValue(0);
    expect(component.isRowPending(0)).toBe(true);
    response.complete();
    expect(component.isRowPending(0)).toBe(false);
  });

  describe('when maker-checker holds the request', () => {
    afterEach(() => {
      expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    });

    it('removes a new value, which has no ID until it is approved', () => {
      service.createCodeValue.mockReturnValue(of(held));
      component.addCodeValueRow();
      component.codeValues.at(1).patchValue({ name: 'New', position: 1 });
      component.addCodeValue(1);
      expect(component.codeValues.length).toBe(1);
      expect(component.codeValuesData.map((value) => value.id)).toEqual([1]);
      expect(component.codeValueRowStatus).toEqual(['disabled']);
    });

    it('removes a new value that was edited while the request was running, so it is not sent twice', () => {
      const response = new Subject<any>();
      service.createCodeValue.mockReturnValue(response);
      component.addCodeValueRow();
      component.codeValues.at(1).patchValue({ name: 'New', position: 1 });
      component.addCodeValue(1);
      component.codeValues.at(1).patchValue({ name: 'Newer edit' });
      response.next(held);
      response.complete();
      expect(component.codeValues.length).toBe(1);
      expect(component.codeValueRowStatus).toEqual(['disabled']);
    });

    it('shows the saved value again after an update', () => {
      service.updateCodeValue.mockReturnValue(of({ ...held, resourceId: 7 }));
      component.enableRow(0);
      component.codeValues.at(0).patchValue({ name: 'Changed' });
      component.updateCodeValue(0);
      expect(component.codeValues.at(0).getRawValue().name).toBe('Original');
      expect(component.codeValuesData[0].name).toBe('Original');
      expect(component.codeValueRowStatus).toEqual(['disabled']);
    });

    it('keeps edits made while the update was pending', () => {
      const response = new Subject<any>();
      service.updateCodeValue.mockReturnValue(response);
      component.enableRow(0);
      component.codeValues.at(0).patchValue({ name: 'Submitted' });
      component.updateCodeValue(0);
      component.codeValues.at(0).patchValue({ name: 'Newer edit' });
      response.next(held);
      response.complete();
      expect(component.codeValues.at(0).getRawValue().name).toBe('Newer edit');
      expect(component.codeValueRowStatus).toEqual(['edit']);
      expect(component.codeValuesData[0].name).toBe('Original');
    });

    it('keeps a value whose delete is waiting', () => {
      service.deleteCodeValue.mockReturnValue(of(held));
      component.deleteCodeValue(0);
      expect(component.codeValuesData.map((value) => value.id)).toEqual([1]);
      expect(component.codeValues.length).toBe(1);
    });

    it('stays on the code whose delete is waiting', () => {
      service.deleteCode.mockReturnValue(of(held));
      component.delete();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
