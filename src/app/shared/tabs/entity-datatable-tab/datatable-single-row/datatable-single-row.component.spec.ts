/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePipe, DecimalPipe } from '@angular/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FormControlName } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faEye, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { config, of, Subject } from 'rxjs';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { UsersService } from 'app/users/users.service';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { DatetimeFormatPipe } from 'app/pipes/datetime-format.pipe';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { DatatableSingleRowComponent } from './datatable-single-row.component';

describe('DatatableSingleRowComponent', () => {
  let fixture: ComponentFixture<DatatableSingleRowComponent>;
  let component: DatatableSingleRowComponent;
  let matDialog: { open: jest.Mock };
  let systemService: {
    getEntityDatatable: jest.Mock;
    addEntityDatatableEntry: jest.Mock;
    editEntityDatatableEntry: jest.Mock;
    deleteDatatableContent: jest.Mock;
  };

  const createDataObject = () => ({
    columnHeaders: [
      { columnName: 'id', columnDisplayType: 'INTEGER' },
      { columnName: 'is_active', columnDisplayType: 'BOOLEAN' },
      { columnName: 'is_verified', columnDisplayType: 'BOOLEAN' },
      {
        columnName: 'Marital Status_cd_Estado Civil',
        columnDisplayType: 'CODELOOKUP',
        columnValues: [
          { id: 11, value: 'Single' },
          { id: 12, value: 'Married' }
        ]
      },
      { columnName: 'first_name', columnDisplayType: 'STRING' },
      { columnName: 'created_at', columnDisplayType: 'DATETIME', columnType: 'created_at' },
      { columnName: 'updated_at', columnDisplayType: 'DATETIME', columnType: 'updated_at' }
    ],
    data: [
      {
        row: [
          7,
          true,
          false,
          12,
          'Ada',
          '2025-01-15T12:30:00Z',
          '2025-01-16T13:45:00Z'
        ]
      }
    ]
  });

  const getDataItems = (): Element[] => Array.from(fixture.nativeElement.querySelectorAll('.data-item'));

  const getDataItemText = (index: number, selector: string): string =>
    getDataItems()[index].querySelector(selector).textContent.replace(/\s+/g, ' ').trim();

  const setDataObject = (dataObject: any) => {
    fixture.componentRef.setInput('dataObject', dataObject);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    const translations: Record<string, string> = {
      'labels.buttons.Add': 'Agregar',
      'labels.text.Client': 'Cliente',
      'labels.text.for': 'para',
      'labels.buttons.Yes': 'Sí',
      'labels.buttons.No': 'No',
      'labels.inputs.Created At': 'Creado en',
      'labels.inputs.Updated At': 'Actualizado en'
    };
    const translateService = {
      instant: jest.fn((key: string) => translations[key] || key),
      get: jest.fn((key: string) => of(translations[key] || key)),
      onLangChange: of({ lang: 'en' }),
      onTranslationChange: of({}),
      onDefaultLangChange: of({ lang: 'en' })
    };

    matDialog = { open: jest.fn(() => ({ afterClosed: () => of({}) })) };
    systemService = {
      getEntityDatatable: jest.fn(),
      addEntityDatatableEntry: jest.fn(() => of({})),
      editEntityDatatableEntry: jest.fn(() => of({})),
      deleteDatatableContent: jest.fn(() => of({}))
    };

    await TestBed.configureTestingModule({
      imports: [
        DatatableSingleRowComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({ datatableName: 'client_extra_data' })
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) }
        },
        { provide: MatDialog, useValue: matDialog },
        // Lets a test render the dialog that edit() asked the mocked MatDialog to open.
        { provide: MAT_DIALOG_DATA, useFactory: () => (matDialog.open.mock.calls[0][1] as any).data },
        { provide: MatDialogRef, useValue: { updateSize: jest.fn() } },
        provideNativeDateAdapter(),
        DatePipe,
        DecimalPipe,
        DateFormatPipe,
        DatetimeFormatPipe,
        { provide: SystemService, useValue: systemService },
        { provide: UsersService, useValue: { getUser: jest.fn(() => of({})) } },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            datetimeFormat: 'dd MMMM yyyy HH:mm'
          }
        },
        { provide: TranslateService, useValue: translateService }
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faEdit, faEye, faPlus, faTrash);

    fixture = TestBed.createComponent(DatatableSingleRowComponent);
    component = fixture.componentInstance;
    component.dataObject = createDataObject();
    component.entityId = '99';
    component.entityType = 'Client';
    fixture.detectChanges();
  });

  afterEach(() => {
    config.onUnhandledError = null;
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('displays the configured field name for a Code Value column label', () => {
    expect(getDataItemText(3, '.data-label')).toBe('Estado Civil');
  });

  it('renders the Code Value display value', () => {
    expect(getDataItemText(3, '.data-value')).toBe('Married');
  });

  it('renders boolean values as translated Yes and No labels', () => {
    expect(getDataItemText(1, '.data-value')).toBe('Sí');
    expect(getDataItemText(2, '.data-value')).toBe('No');
  });

  it('leaves normal single-row field labels unchanged', () => {
    expect(getDataItemText(4, '.data-label')).toBe('First Name');
    expect(getDataItemText(4, '.data-value')).toBe('Ada');
  });

  it('renders long field labels and text values in wrapping containers', () => {
    const longFieldName = 'very_long_customer_information_field_name_that_should_wrap_completely';
    const longValue =
      'This is a very long customer information value that should wrap across multiple lines instead of being truncated or hidden.';
    setDataObject({
      columnHeaders: [{ columnName: longFieldName, columnDisplayType: 'TEXT' }],
      data: [{ row: [longValue] }]
    });

    const dataItem = getDataItems()[0];
    const label = dataItem.querySelector('.data-label') as HTMLElement;
    const value = dataItem.querySelector('.data-value') as HTMLElement;
    const longText = dataItem.querySelector('.long-text') as HTMLElement;
    const stylesheet = readFileSync(join(__dirname, 'datatable-single-row.component.scss'), 'utf8');

    expect(label.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Very Long Customer Information Field Name That Should Wrap Completely'
    );
    expect(value.textContent.trim()).toBe(longValue);
    expect(longText.textContent.trim()).toBe(longValue);
    expect(dataItem.classList).toContain('data-item');
    expect(stylesheet).toContain('align-items: stretch;');
    expect(stylesheet).toContain('align-items: flex-start;');
    expect(stylesheet).toContain('min-width: 0;');
  });

  it('renders JSON values as formatted structured text', () => {
    setDataObject({
      columnHeaders: [{ columnName: 'profile', columnDisplayType: 'TEXT', columnType: 'JSON' }],
      data: [{ row: ['{"customerType":"business","risk":{"score":12},"tags":["priority"]}'] }]
    });

    const jsonValue = fixture.nativeElement.querySelector('.json-value') as HTMLElement;

    expect(jsonValue.textContent).toContain('"customerType": "business"');
    expect(jsonValue.textContent).toContain('"score": 12');
    expect(jsonValue.textContent).toContain('"tags": [');
    expect(jsonValue.textContent).not.toContain('[object Object]');
  });

  it('uses a JSON textarea with validation for adding JSON fields', () => {
    setDataObject({
      columnHeaders: [
        { columnName: 'profile', columnDisplayType: 'TEXT', columnType: 'JSON', isColumnNullable: false }
      ],
      data: []
    });

    component.add();

    const dialogData = (matDialog.open.mock.calls[0][1] as any).data;
    const jsonField = dialogData.formfields[0] as any;

    expect(jsonField.controlType).toBe('textarea');
    expect(jsonField.required).toBe(true);
    expect(jsonField.validators[0]({ value: '{"name":"John",}' })).toEqual({ json: true });
    expect(jsonField.validators[0]({ value: '{"name":"John"}' })).toBeNull();
  });

  it('enables Submit once a missing field is filled, keeping stored pre-2000 dates, zero and false values', () => {
    setDataObject({
      columnHeaders: [
        { columnName: 'id', columnDisplayType: 'INTEGER', isColumnNullable: false },
        { columnName: 'second_surname', columnDisplayType: 'STRING', isColumnNullable: true },
        { columnName: 'date_of_birth', columnDisplayType: 'DATE', isColumnNullable: true },
        { columnName: 'dependents', columnDisplayType: 'INTEGER', isColumnNullable: false },
        { columnName: 'is_head_of_household', columnDisplayType: 'BOOLEAN', isColumnNullable: false }
      ],
      data: [
        {
          row: [
            7,
            null,
            '1955-05-27',
            0,
            false
          ]
        }
      ]
    });

    component.edit();

    // Render the real dialog so the template validators (datepicker min, required checkbox) run as they do in the app.
    const dialog = TestBed.createComponent(FormDialogComponent);
    dialog.detectChanges();

    expect(dialog.componentInstance.form.getRawValue()).toEqual(
      expect.objectContaining({ second_surname: '', dependents: 0, is_head_of_household: false })
    );

    const secondSurname: HTMLInputElement = dialog.debugElement
      .queryAll(By.directive(FormControlName))
      .find((element) => element.injector.get(FormControlName).name === 'second_surname').nativeElement;
    secondSurname.value = 'Lopez';
    secondSurname.dispatchEvent(new Event('input'));
    dialog.detectChanges();

    const submitButton: HTMLButtonElement = dialog.nativeElement.querySelectorAll('mat-dialog-actions button')[1];
    expect(dialog.componentInstance.form.valid).toBe(true);
    expect(submitButton.disabled).toBe(false);
  });

  it('translates single-row system timestamp labels', () => {
    expect(getDataItemText(5, '.data-label')).toBe('Creado en');
    expect(getDataItemText(6, '.data-label')).toBe('Actualizado en');
  });

  it('translates the Add dialog title while preserving the Data Table name', () => {
    component.add();

    expect(matDialog.open).toHaveBeenCalledWith(FormDialogComponent, {
      data: expect.objectContaining({
        title: 'Agregar Client extra data para Cliente'
      }),
      width: '50rem'
    });
  });

  it('adds data table values with locale en when the app is in German', () => {
    (TestBed.inject(SettingsService) as any).language = { code: 'de' };
    const systemService: any = TestBed.inject(SystemService);
    systemService.addEntityDatatableEntry = jest.fn(() => of({}));
    systemService.getEntityDatatable.mockReturnValue(of(createDataObject()));
    setDataObject({
      columnHeaders: [
        { columnName: 'id', columnDisplayType: 'INTEGER', isColumnNullable: false },
        { columnName: 'amount', columnDisplayType: 'DECIMAL', isColumnNullable: true },
        { columnName: 'visit_date', columnDisplayType: 'DATE', isColumnNullable: true }
      ],
      data: []
    });
    matDialog.open.mockReturnValue({
      afterClosed: () => of({ data: { value: { amount: 10.5, visit_date: new Date(2027, 1, 5) } } })
    });

    component.add();

    expect(systemService.addEntityDatatableEntry).toHaveBeenCalledWith('99', 'client_extra_data', {
      amount: 10.5,
      visit_date: '2027-02-05',
      dateFormat: 'yyyy-MM-dd',
      locale: 'en'
    });
  });

  it('shows the saved date time in the edit box and saves the same date time when it is not changed', () => {
    const systemService: any = TestBed.inject(SystemService);
    systemService.editEntityDatatableEntry = jest.fn(() => of({}));
    systemService.getEntityDatatable.mockReturnValue(of(createDataObject()));
    setDataObject({
      columnHeaders: [
        { columnName: 'id', columnDisplayType: 'INTEGER' },
        { columnName: 'visit_time', columnDisplayType: 'DATETIME', isColumnNullable: true },
        { columnName: 'next_visit', columnDisplayType: 'DATETIME', isColumnNullable: true }
      ],
      data: [{ row: [
            7,
            [
              2025,
              12,
              10,
              9,
              30,
              0
            ],
            null
          ] }]
    });
    const dialogClosed = new Subject<any>();
    matDialog.open.mockReturnValue({ afterClosed: () => dialogClosed });

    component.edit();

    const dialog = TestBed.createComponent(FormDialogComponent);
    dialog.detectChanges();
    const boxes: HTMLInputElement[] = Array.from(dialog.nativeElement.querySelectorAll('input[type="datetime-local"]'));
    expect(boxes.map((box) => box.value)).toEqual([
      '2025-12-10T09:30',
      ''
    ]);

    dialogClosed.next({ data: dialog.componentInstance.form });

    expect(systemService.editEntityDatatableEntry).toHaveBeenCalledWith('99', 'client_extra_data', {
      visit_time: '2025-12-10 09:30',
      next_visit: null,
      dateFormat: 'yyyy-MM-dd HH:mm',
      locale: 'en'
    });
  });

  describe('dialog afterClosed handling', () => {
    it.each<[
        string,
        'add' | 'edit' | 'delete',
        undefined | null
      ]>([
      [
        'add dialog dismissed with undefined',
        'add',
        undefined
      ],
      [
        'add dialog dismissed with null',
        'add',
        null
      ],
      [
        'edit dialog dismissed with undefined',
        'edit',
        undefined
      ],
      [
        'edit dialog dismissed with null',
        'edit',
        null
      ],
      [
        'delete dialog dismissed with undefined',
        'delete',
        undefined
      ],
      [
        'delete dialog dismissed with null',
        'delete',
        null
      ]
    ])('does not throw or call SystemService when %s', (_label, action, dismissResult) => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err: unknown) => {
        unhandledErrors.push(err);
      };
      jest.useFakeTimers();
      matDialog.open.mockReturnValue({ afterClosed: () => of(dismissResult) });

      expect(() => component[action]()).not.toThrow();
      jest.runAllTimers();

      expect(unhandledErrors).toEqual([]);
      expect(systemService.addEntityDatatableEntry).not.toHaveBeenCalled();
      expect(systemService.editEntityDatatableEntry).not.toHaveBeenCalled();
      expect(systemService.deleteDatatableContent).not.toHaveBeenCalled();
      expect(systemService.getEntityDatatable).not.toHaveBeenCalled();
      expect(component.isLoading).toBe(false);
    });

    it('submits and refreshes data when add dialog returns form data', () => {
      const updatedDataObject = createDataObject();
      systemService.getEntityDatatable.mockReturnValue(of(updatedDataObject));
      matDialog.open.mockReturnValue({
        afterClosed: () => of({ data: { value: { first_name: 'Grace' } } })
      });

      component.add();

      expect(systemService.addEntityDatatableEntry).toHaveBeenCalledWith('99', 'client_extra_data', {
        first_name: 'Grace',
        locale: 'en'
      });
      expect(systemService.getEntityDatatable).toHaveBeenCalledWith('99', 'client_extra_data');
      expect(component.dataObject).toBe(updatedDataObject);
      expect(component.isLoading).toBe(false);
    });

    it('submits and refreshes data when edit dialog returns form data', () => {
      const updatedDataObject = createDataObject();
      systemService.getEntityDatatable.mockReturnValue(of(updatedDataObject));
      matDialog.open.mockReturnValue({
        afterClosed: () => of({ data: { value: { first_name: 'Grace' } } })
      });

      component.edit();

      expect(systemService.editEntityDatatableEntry).toHaveBeenCalledWith('99', 'client_extra_data', {
        first_name: 'Grace',
        locale: 'en'
      });
      expect(systemService.getEntityDatatable).toHaveBeenCalledWith('99', 'client_extra_data');
      expect(component.dataObject).toBe(updatedDataObject);
      expect(component.isLoading).toBe(false);
    });

    it('deletes and refreshes data when delete dialog is confirmed', () => {
      const emptyDataObject: DatatableSingleRowComponent['dataObject'] = {
        columnHeaders: createDataObject().columnHeaders,
        data: []
      };
      systemService.getEntityDatatable.mockReturnValue(of(emptyDataObject));
      matDialog.open.mockReturnValue({
        afterClosed: () => of({ delete: true })
      });

      component.delete();

      expect(systemService.deleteDatatableContent).toHaveBeenCalledWith('99', 'client_extra_data');
      expect(systemService.getEntityDatatable).toHaveBeenCalledWith('99', 'client_extra_data');
      expect(component.dataObject).toBe(emptyDataObject);
      expect(component.isLoading).toBe(false);
    });

    it('does not delete when delete dialog returns delete: false', () => {
      matDialog.open.mockReturnValue({
        afterClosed: () => of({ delete: false })
      });

      component.delete();

      expect(systemService.deleteDatatableContent).not.toHaveBeenCalled();
      expect(systemService.getEntityDatatable).not.toHaveBeenCalled();
      expect(component.isLoading).toBe(false);
    });
  });
});
