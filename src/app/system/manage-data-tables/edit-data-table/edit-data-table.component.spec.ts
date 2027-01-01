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

  describe('a saved column (WEB-2110)', () => {
    /** The dialog returns only the name, because the other fields of a saved column are disabled. */
    const rename = (from: string, to: string) => {
      answerDialog({ name: to });
      component.editColumn(columnNamed(from));
    };

    const remove = (name: string) => {
      answerDialog({ delete: true });
      component.deleteColumn(columnNamed(name));
    };

    /** Submits and returns the request as Fineract gets it, without the keys that are undefined. */
    const sentRequest = () => {
      component.submit();
      const [request] = (TestBed.inject(SystemService).updateDataTable as jest.Mock).mock.lastCall as any[];
      return JSON.parse(JSON.stringify(request));
    };

    beforeEach(() => {
      Object.assign(columnNamed('existing'), { columnLength: 50, isColumnUnique: true, isColumnIndexed: true });
    });

    it('is sent with its saved name and length after it is renamed twice', () => {
      rename('existing', 'ren_a');
      rename('ren_a', 'ren_b');

      expect(sentRequest().changeColumns).toEqual([{ name: 'existing', newName: 'ren_b', length: 50 }]);
    });

    it.each([
      { columnDisplayType: 'Text', columnLength: 65535 },
      { columnDisplayType: 'String', columnLength: 0 }
    ])('is sent without a length when it is $columnDisplayType with length $columnLength', (details) => {
      Object.assign(columnNamed('existing'), details);

      rename('existing', 'ren_a');

      expect(sentRequest().changeColumns).toEqual([{ name: 'existing', newName: 'ren_a' }]);
    });

    it('is not sent when it gets its saved name back', () => {
      rename('existing', 'ren_a');
      rename('ren_a', 'existing');

      expect(sentRequest()).not.toHaveProperty('changeColumns');
    });

    it('is only dropped, with its saved name, when it is renamed and then deleted', () => {
      rename('existing', 'ren_a');
      remove('ren_a');

      const request = sentRequest();
      expect(request.dropColumns).toEqual([{ name: 'existing' }]);
      expect(request).not.toHaveProperty('changeColumns');
    });

    it('still shows Unique and Indexed after it is renamed', () => {
      rename('existing', 'ren_a');

      expect(columnNamed('ren_a')).toMatchObject({ isColumnUnique: true, isColumnIndexed: true });
    });

    it('can be changed again after a submit, for example when Fineract refused it', () => {
      rename('existing', 'ren_a');
      component.submit();

      addColumn('column_x');
      remove('ren_a');

      const request = sentRequest();
      expect(request.addColumns.map((column: any) => column.name)).toEqual(['column_x']);
      expect(request.dropColumns).toEqual([{ name: 'existing' }]);
    });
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
