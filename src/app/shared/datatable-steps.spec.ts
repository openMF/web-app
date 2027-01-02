/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { DatePipe } from '@angular/common';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { ClientDatatableStepComponent } from 'app/clients/client-stepper/client-datatable-step/client-datatable-step.component';
import { LoansAccountDatatableStepComponent } from 'app/loans/loans-account-stepper/loans-account-datatable-step/loans-account-datatable-step.component';
import { SettingsService } from 'app/settings/settings.service';

const steps: [
  string,
  Type<any>
][] = [
  [
    'client',
    ClientDatatableStepComponent
  ],
  [
    'loan',
    LoansAccountDatatableStepComponent
  ]
];

describe.each(steps)('Data table step of a new %s', (_, component) => {
  it('keeps the answer of each dropdown and leaves a blank number empty', () => {
    TestBed.configureTestingModule({
      imports: [
        component,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        { provide: CdkStepper, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    const contact = (columnName: string) => ({
      columnName,
      columnDisplayType: 'CODELOOKUP',
      isColumnNullable: false,
      columnValues: [
        { id: 27, value: 'Owner' },
        { id: 28, value: 'Treasurer' }
      ]
    });
    // With a translation for the name of the code both dropdowns would get the same label.
    TestBed.inject(TranslateService).setTranslation('en', { labels: { inputs: { Contact: 'Contact' } } });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(component);
    fixture.componentInstance.datatableData = {
      registeredTableName: 'contacts',
      columnHeaderData: [
        contact('Contact_cd_first_contact'),
        contact('Contact_cd_second_contact'),
        { columnName: 'household_size', columnDisplayType: 'INTEGER', isColumnNullable: true }
      ]
    };
    fixture.detectChanges();
    const labels = Array.from(fixture.nativeElement.querySelectorAll('mat-label'), (label: HTMLElement) =>
      label.textContent.trim()
    );
    expect(labels).toEqual([
      'first contact',
      'second contact',
      'Household Size'
    ]);

    const [
      first,
      second
    ] = fixture.debugElement.queryAll(By.directive(MatSelect)).map((select) => select.injector.get(MatSelect));
    first.ngControl.control.setValue(27);
    second.ngControl.control.setValue(28);

    expect(fixture.componentInstance.payload).toEqual({
      registeredTableName: 'contacts',
      data: {
        locale: 'en',
        Contact_cd_first_contact: 27,
        Contact_cd_second_contact: 28,
        household_size: null
      }
    });
  });

  it('sends a decimal and a date with locale en and yyyy-MM-dd when the app is in German', () => {
    TestBed.configureTestingModule({
      imports: [
        component,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        { provide: CdkStepper, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'de' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    const fixture = TestBed.createComponent(component);
    fixture.componentInstance.datatableData = {
      registeredTableName: 'extra',
      columnHeaderData: [
        { columnName: 'amount', columnDisplayType: 'DECIMAL', isColumnNullable: true },
        { columnName: 'visit_date', columnDisplayType: 'DATE', isColumnNullable: true }
      ]
    };
    fixture.detectChanges();
    const amount: HTMLInputElement = fixture.nativeElement.querySelector('input[type="number"]');
    amount.value = '10.5';
    amount.dispatchEvent(new Event('input'));
    fixture.componentInstance.datatableForm.patchValue({ visit_date: new Date(2027, 1, 5) });

    expect(fixture.componentInstance.payload).toEqual({
      registeredTableName: 'extra',
      data: { amount: 10.5, visit_date: '2027-02-05', dateFormat: 'yyyy-MM-dd', locale: 'en' }
    });
  });

  describe('with a mandatory checkbox and a date-time column', () => {
    const agrees = { columnName: 'agrees', columnDisplayType: 'BOOLEAN', isColumnNullable: false };
    const metAt = { columnName: 'met_at', columnDisplayType: 'DATETIME', isColumnNullable: true };
    const bornOn = { columnName: 'born_on', columnDisplayType: 'DATE', isColumnNullable: true };

    const createStep = (columnHeaderData: any[], language = 'en') => {
      TestBed.configureTestingModule({
        imports: [
          component,
          TranslateModule.forRoot()
        ],
        providers: [
          DatePipe,
          provideNoopAnimations(),
          provideNativeDateAdapter(),
          { provide: CdkStepper, useValue: {} },
          { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: language } } }
        ]
      });
      TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
      const fixture = TestBed.createComponent(component);
      fixture.componentInstance.datatableData = { registeredTableName: 'visit', columnHeaderData };
      fixture.detectChanges();
      return fixture;
    };

    const enter = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    it('takes an untouched mandatory checkbox as No', () => {
      const step = createStep([agrees]).componentInstance;

      expect(step.datatableForm.valid).toBe(true);
      expect(step.datatableForm.dirty).toBe(false);
      expect(step.payload.data).toEqual({ locale: 'en', agrees: false });
    });

    it('keeps a mandatory checkbox valid when it is ticked and unticked', () => {
      const fixture = createStep([agrees]);
      const checkbox: HTMLInputElement = fixture.nativeElement.querySelector('mat-checkbox input');

      checkbox.click();
      expect(fixture.componentInstance.datatableForm.valid).toBe(true);
      expect(fixture.componentInstance.payload.data.agrees).toBe(true);

      checkbox.click();
      expect(fixture.componentInstance.datatableForm.valid).toBe(true);
      expect(fixture.componentInstance.payload.data.agrees).toBe(false);
    });

    it('leaves an untouched optional checkbox unanswered', () => {
      const step = createStep([{ ...agrees, isColumnNullable: true }]).componentInstance;

      expect(step.datatableForm.valid).toBe(true);
      expect(step.payload.data).toEqual({ locale: 'en', agrees: '' });
    });

    it.each([
      'en',
      'de'
    ])('sends the date and the time of a date-time column when the app is in %s', (language) => {
      const fixture = createStep([metAt], language);
      const inputs = fixture.nativeElement.querySelectorAll('input');
      expect(inputs).toHaveLength(1);
      expect(inputs[0].type).toBe('datetime-local');

      enter(inputs[0], '2027-02-05T14:35');

      expect(fixture.componentInstance.payload.data).toEqual({
        met_at: '2027-02-05 14:35',
        dateTimeFormat: 'yyyy-MM-dd HH:mm',
        locale: 'en'
      });
    });

    it('sends a format for each when the table has a date and a date-time column', () => {
      const fixture = createStep([
        metAt,
        bornOn
      ]);
      expect(fixture.nativeElement.querySelectorAll('mat-datepicker-toggle')).toHaveLength(1);

      enter(fixture.nativeElement.querySelector('input[type="datetime-local"]'), '2027-02-05T14:35');
      fixture.componentInstance.datatableForm.patchValue({ born_on: new Date(1990, 0, 2) });

      expect(fixture.componentInstance.payload.data).toEqual({
        met_at: '2027-02-05 14:35',
        born_on: '1990-01-02',
        dateFormat: 'yyyy-MM-dd',
        dateTimeFormat: 'yyyy-MM-dd HH:mm',
        locale: 'en'
      });
    });

    it('needs a value for a mandatory date-time column', () => {
      const fixture = createStep([{ ...metAt, isColumnNullable: false }]);
      expect(fixture.componentInstance.datatableForm.valid).toBe(false);

      enter(fixture.nativeElement.querySelector('input'), '2027-02-05T14:35');
      expect(fixture.componentInstance.datatableForm.valid).toBe(true);
    });
  });
});
