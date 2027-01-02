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

import { SystemService } from 'app/system/system.service';
import { CreateDataTableComponent } from './create-data-table.component';

describe('CreateDataTableComponent', () => {
  let fixture: ComponentFixture<CreateDataTableComponent>;
  let component: CreateDataTableComponent;
  let dialogOpenSpy: jest.Mock;

  beforeEach(async () => {
    const translations: Record<string, string> = {};
    const translateService = {
      instant: jest.fn((key: string) => translations[key] || key),
      get: jest.fn((key: string) => of(translations[key] || key)),
      onLangChange: of({ lang: 'en' }),
      onTranslationChange: of({}),
      onDefaultLangChange: of({ lang: 'en' })
    };

    dialogOpenSpy = jest.fn();

    await TestBed.configureTestingModule({
      imports: [
        CreateDataTableComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ columnCodes: [] }) } },
        { provide: MatDialog, useValue: { open: dialogOpenSpy } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SystemService, useValue: { createDataTable: jest.fn(() => of({})) } },
        { provide: TranslateService, useValue: translateService }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faCheckCircle, faEdit, faPlus, faTimesCircle, faTrash);

    fixture = TestBed.createComponent(CreateDataTableComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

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

  const addColumn = (name: string, type: string) => {
    dialogOpenSpy.mockReturnValueOnce({
      afterClosed: () => of({ name, type, length: 10, mandatory: false, unique: false, indexed: false, code: '' })
    });
    component.addColumn();
    fixture.detectChanges();
  };

  it('keeps an edited column length when the dialog is closed with changes', () => {
    component.columnData = [
      {
        columnName: 'existing_column',
        columnDisplayType: 'String',
        isColumnNullable: true,
        columnLength: '10',
        columnCode: '',
        type: 'existing',
        isColumnUnique: false,
        isColumnIndexed: false
      }
    ];
    component.setColumns();

    dialogOpenSpy.mockReturnValue({
      afterClosed: () =>
        of({
          name: 'existing_column',
          type: 'String',
          length: '50',
          mandatory: false,
          unique: false,
          indexed: false,
          code: ''
        })
    });

    component.editColumn(component.columnData[0]);

    expect(component.columnData.length).toBe(1);
    expect(component.columnData[0].columnLength).toBe('50');
  });

  it('sorts the columns, also when one is added, and creates them in the order they were added', () => {
    addColumn('village', 'Text');
    addColumn('age', 'Number');

    expect(sortBy('Name')).toEqual([
      'age',
      'village'
    ]);
    expect(sortBy('Name')).toEqual([
      'village',
      'age'
    ]);
    addColumn('phone', 'String');
    expect(shownColumns()).toEqual([
      'village',
      'phone',
      'age'
    ]);

    component.submit();
    const [[request]] = (TestBed.inject(SystemService).createDataTable as jest.Mock).mock.calls as any[][];
    expect(request.columns.map((column: any) => column.name)).toEqual([
      'village',
      'age',
      'phone'
    ]);
  });

  it('creates a column with all its details after it is edited twice (WEB-2110)', () => {
    const column = { type: 'String', length: 50, mandatory: false, unique: false, indexed: true, code: '' };
    const answers = [
      'col1',
      'col2',
      'col3'
    ].map((name) => ({ afterClosed: () => of({ ...column, name }) }));
    answers.forEach((answer) => dialogOpenSpy.mockReturnValueOnce(answer));

    component.addColumn();
    component.editColumn(component.columnData[0]);
    component.editColumn(component.columnData[0]);

    // The dialog disables Type and hides Length for an existing column.
    const [
      ,
      { data }
    ] = dialogOpenSpy.mock.lastCall as any[];
    expect(data).toMatchObject({ columnName: 'col2', type: 'new' });

    component.submit();
    const [[request]] = (TestBed.inject(SystemService).createDataTable as jest.Mock).mock.calls as any[][];
    expect(request.columns).toEqual([{ ...column, name: 'col3' }]);
  });

  it('keeps a mandatory column unique when it is edited', () => {
    const column = { name: 'phone', type: 'String', length: 50, mandatory: true, indexed: false, code: '' };
    dialogOpenSpy.mockReturnValueOnce({ afterClosed: () => of({ ...column, unique: true }) });
    component.addColumn();
    dialogOpenSpy.mockReturnValueOnce({ afterClosed: () => of({ ...column, length: 60 }) });
    component.editColumn(component.columnData[0]);

    expect(component.columnData[0]).toMatchObject({ isColumnUnique: true, columnLength: 60 });
  });

  it('counts the added columns in the paginator', async () => {
    addColumn('village', 'Text');
    addColumn('age', 'Number');
    await fixture.whenStable();

    expect(component.paginator.length).toBe(2);
  });

  it('names the column in the Delete dialog', () => {
    addColumn('village', 'Text');
    dialogOpenSpy.mockReturnValueOnce({ afterClosed: () => of(undefined) });

    component.deleteColumn(component.columnData[0]);

    expect(dialogOpenSpy).toHaveBeenLastCalledWith(expect.anything(), {
      data: { deleteContext: 'labels.inputs.Column village' }
    });
  });
});
