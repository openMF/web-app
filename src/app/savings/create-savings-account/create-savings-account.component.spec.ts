/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { take } from 'rxjs/operators';

import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

import { SavingsService } from '../savings.service';
import { CreateSavingsAccountComponent } from './create-savings-account.component';

registerLocaleData(localeEN);

describe('CreateSavingsAccountComponent charges', () => {
  let savingsService: { createSavingsAccount: jest.Mock };

  function createComponent(charges: any[], dateFormat = 'dd MMMM yyyy'): CreateSavingsAccountComponent {
    TestBed.resetTestingModule();
    savingsService = {
      createSavingsAccount: jest.fn(() => of({ resourceId: 77 }))
    };

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ savingsAccountTemplate: { clientId: 11 } }) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SavingsService, useValue: savingsService },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat
          }
        },
        Dates,
        DatePipe
      ]
    });

    const component = TestBed.runInInjectionContext(() => new CreateSavingsAccountComponent());
    component.savingsAccountDetailsStep = {
      savingsAccountDetails: {
        productId: 22,
        submittedOnDate: new Date(2026, 0, 1)
      }
    } as any;
    component.savingsAccountTermsStep = {
      savingsAccountTerms: {}
    } as any;
    component.savingsAccountChargesStep = {
      savingsAccountCharges: {
        charges
      }
    } as any;

    return component;
  }

  function submittedCharge(index = 0): any {
    return savingsService.createSavingsAccount.mock.calls[0][0].charges[index];
  }

  it('sends the [month, day] of a charge template as a day and month', () => {
    const feeOnMonthDay = [
      7,
      22
    ];
    const component = createComponent([{ id: 8, amount: 5, feeOnMonthDay, feeInterval: 1 }]);

    component.submit();

    expect(submittedCharge().feeOnMonthDay).toBe('22 July');
  });

  it('drops the year from a manually selected fee date', () => {
    const component = createComponent([{ id: 9, amount: 5, feeOnMonthDay: '15 March 2027', feeInterval: 1 }]);

    component.submit();

    expect(submittedCharge().feeOnMonthDay).toBe('15 March');
  });

  it('leaves a charge without a fee day unchanged', () => {
    const component = createComponent([
      { id: 11, amount: 5, feeInterval: 1 },
      { id: 12, amount: 5, feeOnMonthDay: '', feeInterval: 1 },
      { id: 13, amount: 5, feeOnMonthDay: null, feeInterval: 1 }
    ]);

    component.submit();

    expect(submittedCharge(0).feeOnMonthDay).toBeUndefined();
    expect(submittedCharge(1).feeOnMonthDay).toBe('');
    expect(submittedCharge(2).feeOnMonthDay).toBeNull();
  });
});

describe('CreateSavingsAccountComponent unsaved changes', () => {
  let component: CreateSavingsAccountComponent;
  let createResponse: Subject<any>;
  let navigate: jest.Mock;

  beforeEach(() => {
    TestBed.resetTestingModule();
    createResponse = new Subject<any>();
    // The redirect to the new account does not happen, so the page stays open.
    navigate = jest.fn().mockResolvedValue(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ savingsAccountTemplate: { clientId: 11 } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: SavingsService, useValue: { createSavingsAccount: jest.fn(() => createResponse) } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        Dates,
        DatePipe
      ]
    });
    component = TestBed.runInInjectionContext(() => new CreateSavingsAccountComponent());
    component.savingsAccountDetailsStep = {
      savingsAccountDetailsForm: { dirty: false },
      savingsAccountDetails: { productId: 22, submittedOnDate: new Date(2026, 0, 1) }
    } as any;
    component.savingsAccountTermsStep = {
      savingsAccountTermsForm: { dirty: false },
      savingsAccountTerms: { nominalAnnualInterestRate: 5 }
    } as any;
    component.savingsAccountChargesStep = {
      pristine: true,
      savingsAccountCharges: { charges: [] },
      hasChargeDraft: () => false
    } as any;
  });

  /** Fills in the application and submits it, leaving the create request pending. */
  function submitFilledInApplication(): void {
    (component.savingsAccountDetailsForm as any).dirty = true;
    (component.savingsAccountTermsForm as any).dirty = true;
    component.submit();
  }

  it('has nothing to lose when the user has not touched the application', () => {
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it.each([
    [
      'the details step',
      (c: CreateSavingsAccountComponent) => ((c.savingsAccountDetailsForm as any).dirty = true)
    ],
    [
      'the terms step',
      (c: CreateSavingsAccountComponent) => ((c.savingsAccountTermsForm as any).dirty = true)
    ],
    [
      'the charges step',
      (c: CreateSavingsAccountComponent) => (c.savingsAccountChargesStep.pristine = false)
    ]
  ])('reports unsaved changes made on %s', (_step, edit) => {
    edit(component);
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('lets the page go once the application has been submitted', () => {
    (component.savingsAccountTermsForm as any).dirty = true;
    component.isSubmitting = true;
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('lets the page go while the submitted application is being saved', () => {
    submitFilledInApplication();

    expect(component.isSubmitting).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('reports an edit made while the application is being saved', () => {
    submitFilledInApplication();

    component.savingsAccountTermsStep.savingsAccountTerms.nominalAnnualInterestRate = 6;

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports an edit made after the account was created when the redirect fails', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 77 });

    expect(navigate).toHaveBeenCalled();
    expect(component.hasUnsavedChanges()).toBe(false);

    component.savingsAccountChargesStep.savingsAccountCharges.charges.push({ id: 8, amount: 5 });

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports an unconfirmed charge edit made after the account was created when the redirect fails', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 77 });

    component.savingsAccountChargesStep.hasChargeDraft = () => true;

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('reports a field left invalid after the account was created when the redirect fails', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 77 });

    // Unparseable text in a date field leaves the value empty, so only the form's validity shows the edit.
    (component.savingsAccountDetailsForm as any).controls = { submittedOnDate: { invalid: true } };

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('keeps the created values clean when nothing changed after creating the account', () => {
    submitFilledInApplication();
    createResponse.next({ resourceId: 77 });

    expect(component.isSubmitting).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('reports the filled-in application again when the create request fails', () => {
    submitFilledInApplication();
    createResponse.error(new Error('400'));

    expect(component.isSubmitting).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(true);
  });
});

describe('CreateSavingsAccountComponent data tables', () => {
  const productTemplate = {
    currency: { code: 'USD', decimalPlaces: 2 },
    nominalAnnualInterestRate: 5,
    interestCompoundingPeriodType: { id: 1 },
    interestPostingPeriodType: { id: 4 },
    interestCalculationType: { id: 1 },
    interestCalculationDaysInYearType: { id: 365 }
  };
  const purposeTable = {
    registeredTableName: 'Savings Purpose',
    columnHeaderData: [
      { columnName: 'savings_account_id', columnDisplayType: 'INTEGER', isColumnNullable: false },
      { columnName: 'Purpose', columnDisplayType: 'STRING', isColumnNullable: false }
    ]
  };
  const optionalTable = {
    registeredTableName: 'Savings Notes',
    columnHeaderData: [{ columnName: 'Notes', columnDisplayType: 'STRING', isColumnNullable: true }]
  };
  // Product 22 needs a table with a required field, 24 a table with an optional field, 23 needs no table.
  const templates: Record<number, any> = {
    22: { ...productTemplate, datatables: [purposeTable] },
    23: productTemplate,
    24: { ...productTemplate, datatables: [optionalTable] }
  };

  function render() {
    const templateResponse = new Subject<any>();
    const savingsService = {
      getSavingsAccountTemplate: jest.fn(() => templateResponse.pipe(take(1))),
      createSavingsAccount: jest.fn(() => new Subject<any>())
    };
    TestBed.configureTestingModule({
      imports: [
        CreateSavingsAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ savingsAccountTemplate: { clientId: 11 } }) } },
        { provide: SavingsService, useValue: savingsService },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: '2',
            businessDate: new Date(2026, 11, 30)
          }
        },
        Dates,
        DatePipe,
        DecimalPipe
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const fixture = TestBed.createComponent(CreateSavingsAccountComponent);
    fixture.detectChanges();

    const selectProduct = (productId: number) => {
      fixture.componentInstance.savingsAccountDetailsForm.get('productId').setValue(productId);
      fixture.detectChanges();
      // The product comes from the server after the page has been drawn.
      templateResponse.next(templates[productId]);
      fixture.detectChanges();
    };
    const steps = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-step-header .mat-step-text-label')).map(
        (label) => label.textContent.trim()
      );
    const typePurpose = (value: string) => {
      const input = fixture.nativeElement.querySelector('mifosx-client-datatable-step input');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, component: fixture.componentInstance, savingsService, selectProduct, steps, typePurpose };
  }

  it('shows a step for the data table, and Preview only after it is filled in', () => {
    const { fixture, component, selectProduct, steps, typePurpose } = render();

    selectProduct(22);
    expect(fixture.nativeElement.querySelector('input[formControlName=submittedOnDate]')).not.toBeNull();
    expect(steps()).toContain('Savings Purpose');
    expect(steps()).not.toContain('labels.inputs.PREVIEW');

    typePurpose('School fees');
    expect(steps()).toContain('labels.inputs.PREVIEW');
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('shows Preview when the data table has only optional fields', () => {
    const { selectProduct, steps } = render();

    selectProduct(24);

    expect(steps()).toContain('Savings Notes');
    expect(steps()).toContain('labels.inputs.PREVIEW');
  });

  it('sends the values of the data table', () => {
    const { component, savingsService, selectProduct, typePurpose } = render();
    selectProduct(22);
    typePurpose('School fees');

    component.submit();

    expect(savingsService.createSavingsAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        datatables: [{ registeredTableName: 'Savings Purpose', data: { locale: 'en', Purpose: 'School fees' } }]
      }),
      expect.any(String)
    );
  });

  it('removes the step when the new product does not need the data table', () => {
    const { component, savingsService, selectProduct, steps } = render();
    selectProduct(22);

    selectProduct(23);
    expect(steps()).not.toContain('Savings Purpose');
    expect(steps()).toContain('labels.inputs.PREVIEW');

    component.submit();
    expect((savingsService.createSavingsAccount.mock.calls as any)[0][0]).not.toHaveProperty('datatables');
  });
});
