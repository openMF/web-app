/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheckCircle, faEdit, faPlus, faTimesCircle, faTrash } from '@fortawesome/free-solid-svg-icons';
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SystemService } from 'app/system/system.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { EditDataTableComponent } from './edit-data-table.component';

describe('EditDataTableComponent', () => {
  let fixture: ComponentFixture<EditDataTableComponent>;
  let component: EditDataTableComponent;
  let dialogOpenSpy: jest.Mock;
  /** What Fineract answers when maker-checker holds the request. */
  const held = { commandId: 91, rollbackTransaction: true };

  const columnResponse = (name: string) => ({
    name,
    type: 'String',
    length: 10,
    mandatory: false,
    unique: false,
    indexed: false,
    code: ''
  });

  const answerDialog = (result: unknown) => dialogOpenSpy.mockReturnValueOnce({ afterClosed: () => of(result) });

  const addColumn = (name: string) => {
    answerDialog(columnResponse(name));
    component.addColumn();
  };

  /** Clicks a column header and returns the column names in the order shown. */
  const sortBy = (header: string) => {
    const headers: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('th'));
    headers.find((th) => th.textContent.includes(header)).click();
    fixture.detectChanges();
    return shownColumns();
  };

  const shownColumns = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).map((row) =>
      row.querySelector('td').textContent.trim()
    );

  const columnNamed = (name: string) => component.columnData.find((column) => column.columnName === name);

  beforeEach(async () => {
    const translateService = {
      instant: jest.fn((key: string) => key),
      get: jest.fn((key: string) => of(key)),
      onLangChange: of({ lang: 'en' }),
      onTranslationChange: of({}),
      onDefaultLangChange: of({ lang: 'en' })
    };
    dialogOpenSpy = jest.fn();
    const dataTable = {
      applicationTableName: 'm_client',
      registeredTableName: 'dt_test',
      entitySubType: '',
      columnHeaderData: [
        { columnName: 'existing', columnDisplayType: 'STRING', columnType: 'VARCHAR', isColumnNullable: true }
      ]
    };

    await TestBed.configureTestingModule({
      imports: [
        EditDataTableComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ dataTable, columnCodes: [] }) } },
        { provide: MatDialog, useValue: { open: dialogOpenSpy } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SystemService, useValue: { updateDataTable: jest.fn(() => of({})) } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: TranslateService, useValue: translateService }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faCheckCircle, faEdit, faPlus, faTimesCircle, faTrash);

    fixture = TestBed.createComponent(EditDataTableComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('deleting the first of two new columns keeps the second in the request', () => {
    addColumn('column_x');
    addColumn('column_y');

    answerDialog({ delete: true });
    component.deleteColumn(columnNamed('column_x'));

    expect(component.dataTableChangesData.addColumns.map((column) => column.name)).toEqual(['column_y']);
    expect(component.columnData.map((column) => column.columnName)).toEqual([
      'existing',
      'column_y'
    ]);
  });

  it('editing the first of two new columns changes only that column in the request', () => {
    addColumn('column_x');
    addColumn('column_y');

    answerDialog({ ...columnResponse('column_z'), unique: true, indexed: true });
    component.editColumn(columnNamed('column_x'));

    expect(component.dataTableChangesData.addColumns[0]).toMatchObject({ unique: true, indexed: true });
    expect(component.dataTableChangesData.addColumns.map((column) => column.name)).toEqual([
      'column_z',
      'column_y'
    ]);
  });

  it('renaming a mandatory unique column keeps unique when the dialog omits it', () => {
    answerDialog({ ...columnResponse('column_x'), mandatory: true, unique: true, indexed: true });
    component.addColumn();
    const { unique: _unique, ...withoutUnique } = { ...columnResponse('column_z'), mandatory: true, indexed: true };

    answerDialog(withoutUnique);
    component.editColumn(columnNamed('column_x'));

    expect(component.dataTableChangesData.addColumns[0]).toMatchObject({ name: 'column_z', unique: true });
    expect(columnNamed('column_z')).toMatchObject({ isColumnUnique: true });
  });

  it('rejects renaming a new column to the name of another column', () => {
    addColumn('column_x');
    addColumn('column_y');

    answerDialog({ ...columnResponse('column_y'), length: 20 });
    component.editColumn(columnNamed('column_x'));

    expect(component.dataTableChangesData.addColumns.map((column) => column.name)).toEqual([
      'column_x',
      'column_y'
    ]);
    expect(component.columnData.map((column) => column.columnName)).toEqual([
      'existing',
      'column_x',
      'column_y'
    ]);
  });

  it('reports an update that maker-checker held, then goes back to the data table', () => {
    (TestBed.inject(SystemService).updateDataTable as jest.Mock).mockReturnValue(of(held));
    addColumn('column_x');

    component.submit();

    expect(TestBed.inject(SystemService).updateDataTable).toHaveBeenCalledWith(expect.anything(), 'dt_test');
    expect(TestBed.inject(PendingApprovalService).handle).toHaveBeenCalledWith(held);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['../'], expect.anything());
  });

  it('sorts the columns by each header', () => {
    answerDialog({ ...columnResponse('age'), type: 'Number', length: 5, code: 'B', mandatory: true });
    component.addColumn();
    answerDialog({ ...columnResponse('village'), type: 'Text', length: 40, code: 'A', unique: true, indexed: true });
    component.addColumn();
    fixture.detectChanges();

    expect(sortBy('Name')).toEqual([
      'age',
      'existing',
      'village'
    ]);
    expect(sortBy('Name')).toEqual([
      'village',
      'existing',
      'age'
    ]);
    expect(sortBy('Type')[0]).toBe('age');
    expect(sortBy('Length').slice(-2)).toEqual([
      'age',
      'village'
    ]);
    expect(sortBy('Code').slice(-2)).toEqual([
      'village',
      'age'
    ]);
    expect(sortBy('Mandatory')[0]).toBe('age');
    expect(sortBy('Unique').pop()).toBe('village');
    expect(sortBy('Indexed').pop()).toBe('village');
  });

  it('sends the saved name when an existing column is renamed twice', () => {
    answerDialog(columnResponse('ren_a'));
    component.editColumn(columnNamed('existing'));

    answerDialog(columnResponse('ren_b'));
    component.editColumn(columnNamed('ren_a'));

    // The old name used to be read off the row, which already held ren_a, and Fineract answered
    // 403: column ren_a does not exist.
    expect(component.dataTableChangesData.changeColumns).toEqual([
      expect.objectContaining({ name: 'existing', newName: 'ren_b' })
    ]);
  });

  it('drops a renamed column under the name Fineract knows', () => {
    answerDialog(columnResponse('ren_a'));
    component.editColumn(columnNamed('existing'));

    answerDialog({ delete: true });
    component.deleteColumn(columnNamed('ren_a'));

    expect(component.dataTableChangesData.dropColumns).toEqual([{ name: 'existing' }]);
    expect(component.dataTableChangesData.changeColumns).toEqual([]);
  });

  it('keeps the sorting when a column is added', () => {
    addColumn('village');
    fixture.detectChanges();
    sortBy('Name');

    addColumn('age');
    fixture.detectChanges();

    expect(shownColumns()).toEqual([
      'age',
      'existing',
      'village'
    ]);
  });
});
