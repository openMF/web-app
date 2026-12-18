/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import { TranslateService } from '@ngx-translate/core';

import { SettingsService } from 'app/settings/settings.service';
import { Datatables } from './datatables';

describe('Datatables JSON support', () => {
  let datatables: Datatables;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'yyyy-MM-dd',
            maxAllowedDate: new Date(2030, 0, 1)
          }
        },
        {
          provide: TranslateService,
          useValue: {
            instant: jest.fn((key: string) => (key === 'labels.inputs.Invalid JSON' ? 'Enter valid JSON.' : key)),
            get: jest.fn((key: string) => of(key))
          }
        }
      ]
    });
    datatables = TestBed.inject(Datatables);
  });

  it('creates textarea form fields for both Fineract JSON metadata forms', () => {
    const formfields = datatables.getFormfields(
      [
        { columnName: 'json_display_type', columnDisplayType: 'JSON', isColumnNullable: false },
        { columnName: 'json_column_type', columnDisplayType: 'TEXT', columnType: 'JSON', isColumnNullable: true }
      ],
      [],
      {}
    );

    expect(formfields.map((field: any) => field.controlType)).toEqual([
      'textarea',
      'textarea'
    ]);
    expect(formfields[0].required).toBe(true);
    expect(formfields[1].required).toBe(false);
  });

  it('keeps existing non-JSON datatable field types unchanged', () => {
    const dateTransformColumns: string[] = [];
    const entryObject: any = {};
    const formfields = datatables.getFormfields(
      [
        { columnName: 'number_value', columnDisplayType: 'INTEGER', isColumnNullable: false },
        { columnName: 'decimal_value', columnDisplayType: 'DECIMAL', isColumnNullable: true },
        { columnName: 'string_value', columnDisplayType: 'STRING', isColumnNullable: true },
        { columnName: 'text_value', columnDisplayType: 'TEXT', isColumnNullable: true },
        { columnName: 'date_value', columnDisplayType: 'DATE', isColumnNullable: true },
        { columnName: 'datetime_value', columnDisplayType: 'DATETIME', isColumnNullable: true },
        {
          columnName: 'status_cd_Status',
          columnDisplayType: 'CODELOOKUP',
          isColumnNullable: true,
          columnValues: [{ id: 1, value: 'Active' }]
        },
        { columnName: 'boolean_value', columnDisplayType: 'BOOLEAN', isColumnNullable: true }
      ],
      dateTransformColumns,
      entryObject
    );

    expect(formfields.map((field: any) => field.controlType)).toEqual([
      'input',
      'input',
      'input',
      'input',
      'datepicker',
      'datetimepicker',
      'select',
      'checkbox'
    ]);
    expect(dateTransformColumns).toEqual([
      'date_value',
      'datetime_value'
    ]);
  });

  it('lets mandatory boolean columns be saved unchecked', () => {
    const [
      mandatoryFlag,
      optionalFlag
    ] = datatables.getFormfields(
      [
        { columnName: 'mandatory_flag', columnDisplayType: 'BOOLEAN', isColumnNullable: false },
        { columnName: 'optional_flag', columnDisplayType: 'BOOLEAN', isColumnNullable: true }
      ],
      [],
      {}
    );

    expect(mandatoryFlag.value).toBe(false);
    expect(mandatoryFlag.required).toBe(false);
    expect(optionalFlag.value).toBe('');
    expect(optionalFlag.required).toBe(false);
  });

  it('does not limit date columns to dates from the year 2000 on', () => {
    const [dateOfBirth] = datatables.getFormfields(
      [{ columnName: 'date_of_birth', columnDisplayType: 'DATE', isColumnNullable: true }],
      [],
      {}
    );

    expect(dateOfBirth.minDate).toBeNull();
    expect(dateOfBirth.maxDate).toEqual(new Date(2030, 0, 1));
  });

  it.each([
    [
      'nested object',
      '{"customerType":"business","risk":{"score":12}}'
    ],
    [
      'array',
      '["priority","verified"]'
    ],
    [
      'JSON string',
      '"plain string"'
    ],
    [
      'number',
      '12'
    ],
    [
      'boolean',
      'true'
    ],
    [
      'null',
      'null'
    ],
    [
      'empty object',
      '{}'
    ],
    [
      'empty array',
      '[]'
    ]
  ])('accepts valid JSON values: %s', (_label, value) => {
    expect(datatables.jsonValidator({ value } as any)).toBeNull();
  });

  it('rejects malformed JSON but allows nullable empty values', () => {
    expect(datatables.jsonValidator({ value: '{"name":"John",}' } as any)).toEqual({ json: true });
    expect(datatables.jsonValidator({ value: '' } as any)).toBeNull();
    expect(datatables.jsonValidator({ value: null } as any)).toBeNull();
  });

  it('formats JSON safely without rendering object values as [object Object]', () => {
    expect(datatables.formatJsonValue({ customerType: 'business', risk: { score: 12 } })).toContain(
      '"customerType": "business"'
    );
    expect(datatables.formatJsonValue(['priority'])).toContain('"priority"');
    expect(datatables.formatJsonValue('{"customerType":"business"}')).toBe('{\n  "customerType": "business"\n}');
    expect(datatables.formatJsonValue('legacy malformed {')).toBe('legacy malformed {');
    expect(datatables.formatJsonValue({ customerType: 'business' })).not.toContain('[object Object]');
  });

  it('submits JSON field values as JSON text, matching the current Fineract datatable entry contract', () => {
    const jsonText = '{\n  "customerType": "business",\n  "risk": {\n    "score": 12\n  }\n}';
    const payload = datatables.buildPayload(
      [{ columnName: 'profile', columnDisplayType: 'JSON' }],
      { profile: jsonText },
      'yyyy-MM-dd',
      { locale: 'en' }
    );

    expect(payload).toEqual({ locale: 'en', profile: jsonText });
    expect(typeof payload.profile).toBe('string');
    expect(JSON.parse(payload.profile)).toEqual({ customerType: 'business', risk: { score: 12 } });
  });

  it('tells two columns with the same code apart, also when the name of the code is translated', () => {
    const instant = TestBed.inject(TranslateService).instant as jest.Mock;
    instant.mockImplementation((key: string) => (key === 'labels.inputs.Gender' ? 'Género' : key));
    const columns = [
      { columnName: 'Gender_cd_applicant_gender', columnDisplayType: 'CODELOOKUP' },
      { columnName: 'Gender_cd_spouse_gender', columnDisplayType: 'CODELOOKUP' }
    ];
    const labels = (headers: any[]) => datatables.getFormfields(headers, [], {}).map((field: any) => field.label);

    expect(labels(columns)).toEqual([
      'applicant gender',
      'spouse gender'
    ]);
    expect(labels([columns[0]])).toEqual(['Género']);
  });

  it('submits the answer of each dropdown when two columns use the same code', () => {
    const inputs = [
      { columnName: 'Contact_cd_first_contact', columnDisplayType: 'CODELOOKUP' },
      { columnName: 'Contact_cd_second_contact', columnDisplayType: 'CODELOOKUP' }
    ];
    const answers = { [datatables.getInputName(inputs[0])]: 24, [datatables.getInputName(inputs[1])]: 25 };

    expect(datatables.buildPayload(inputs, answers, 'yyyy-MM-dd', {})).toEqual({
      Contact_cd_first_contact: 24,
      Contact_cd_second_contact: 25
    });
  });

  it('keeps blank optional number fields empty instead of submitting 0', () => {
    const inputs = [
      { columnName: 'never_touched', columnDisplayType: 'INTEGER' },
      { columnName: 'cleared', columnDisplayType: 'DECIMAL' },
      { columnName: 'missing', columnDisplayType: 'INTEGER' }
    ];
    const payload = datatables.buildPayload(inputs, { never_touched: '', cleared: null }, 'yyyy-MM-dd', {
      locale: 'en'
    });

    expect(payload).toEqual({ locale: 'en', never_touched: null, cleared: null, missing: null });
  });

  it('submits entered number fields as numbers, including 0', () => {
    const inputs = [
      { columnName: 'children', columnDisplayType: 'INTEGER' },
      { columnName: 'income', columnDisplayType: 'DECIMAL' },
      { columnName: 'loans_elsewhere', columnDisplayType: 'INTEGER' }
    ];
    const payload = datatables.buildPayload(
      inputs,
      { children: 2, income: '1500.75', loans_elsewhere: 0 },
      'yyyy-MM-dd',
      { locale: 'en' }
    );

    expect(payload).toEqual({ locale: 'en', children: 2, income: 1500.75, loans_elsewhere: 0 });
  });

  it('keeps blank optional date fields as null without attaching dateFormat and formats entered dates', () => {
    const inputs = [
      { columnName: 'birth_date', columnDisplayType: 'DATE' },
      { columnName: 'verified_at', columnDisplayType: 'DATETIME' }
    ];

    const blankPayload = datatables.buildPayload(inputs, { birth_date: '', verified_at: null }, 'yyyy-MM-dd', {
      locale: 'en'
    });
    expect(blankPayload).toEqual({ locale: 'en', birth_date: null, verified_at: null });
    expect('dateFormat' in blankPayload).toBe(false);

    const populatedPayload = datatables.buildPayload(
      inputs,
      { birth_date: new Date(2024, 0, 15), verified_at: undefined },
      'yyyy-MM-dd',
      { locale: 'en' }
    );
    expect(populatedPayload).toEqual({
      locale: 'en',
      birth_date: '2024-01-15',
      verified_at: null,
      dateFormat: 'yyyy-MM-dd'
    });
  });

  it('handles null or non-array inputs safely in buildPayload, getFormfields, filterSystemColumns, getInputName, and getCodeLookupValue', () => {
    expect(datatables.buildPayload(null as any, null as any, 'yyyy-MM-dd', { locale: 'en' })).toEqual({
      locale: 'en'
    });
    expect(datatables.buildPayload(undefined as any, undefined as any, 'yyyy-MM-dd', undefined as any)).toEqual({});
    expect(datatables.getFormfields(null as any, null as any, null as any)).toEqual([]);
    expect(datatables.filterSystemColumns(null as any)).toEqual([]);
    expect(datatables.getInputName(null as any)).toBe('');
    expect(datatables.getInputName({ columnName: 'gender_cd_gender' })).toBe('gender_cd_gender');
    expect(datatables.getCodeLookupValue({ columnValues: 'invalid' }, 10)).toBe('');
    expect(datatables.getCodeLookupValue({ columnValues: [{ id: 10, value: 'Active' }] }, 10)).toBe('Active');
    expect(datatables.getCodeLookupValue({ columnValues: [{ id: 10, value: 'Active' }] }, 99)).toBe('99');

    const filtered = datatables.filterSystemColumns([
      { columnName: 'id' },
      { columnName: 'custom_field' }
    ]);
    expect(filtered).toEqual([{ columnName: 'custom_field', idx: 1 }]);
  });

  it('matches snake_case and compact phone field names while rejecting non-phone names', () => {
    expect(datatables.isPhoneNumberField('client_phone')).toBe(true);
    expect(datatables.isPhoneNumberField('office_phone_number')).toBe(true);
    expect(datatables.isPhoneNumberField('home_phone')).toBe(true);
    expect(datatables.isPhoneNumberField('officePhone')).toBe(true);
    expect(datatables.isPhoneNumberField('officephone')).toBe(true);
    expect(datatables.isPhoneNumberField('mobile_no')).toBe(true);
    expect(datatables.isPhoneNumberField('client_name')).toBe(false);
    expect(datatables.isPhoneNumberField('')).toBe(false);
    expect(datatables.isPhoneNumberField(null as any)).toBe(false);
  });

  it('accepts only http and https URLs in isValidUrl', () => {
    expect(datatables.isValidUrl('https://mifos.org/path')).toBe(true);
    expect(datatables.isValidUrl('http://localhost:4200')).toBe(true);
    expect(datatables.isValidUrl('httpd://example.com')).toBe(false);
    expect(datatables.isValidUrl('javascript:alert(1)')).toBe(false);
    expect(datatables.isValidUrl('not-a-url')).toBe(false);
    expect(datatables.isValidUrl('')).toBe(false);
  });
});
