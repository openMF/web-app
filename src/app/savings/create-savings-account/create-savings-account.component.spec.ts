/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject } from 'rxjs';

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
