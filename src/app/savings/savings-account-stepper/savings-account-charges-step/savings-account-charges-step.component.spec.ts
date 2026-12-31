/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { ChangeDetectorRef, EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

import { SavingsAccountChargesStepComponent } from './savings-account-charges-step.component';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

describe('SavingsAccountChargesStepComponent', () => {
  let component: SavingsAccountChargesStepComponent;
  let dialog: { open: jest.Mock };

  const maxFutureDate = new Date(2100, 0, 1);
  const businessDate = new Date(2026, 0, 15);

  const openedDatepicker = () => (dialog.open.mock.calls[0][1] as any).data.formfields[0];

  beforeEach(async () => {
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) };

    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: MatDialog, useValue: dialog },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '20 March 2100') } },
        { provide: SettingsService, useValue: { maxFutureDate, businessDate } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    }).compileComponents();

    component = TestBed.runInInjectionContext(() => new SavingsAccountChargesStepComponent());
  });

  it('allows future due dates when editing a Specified due date charge', () => {
    component.editChargeDate({ chargeTimeType: { value: 'Specified due date' }, dueDate: '15 January 2026' });

    expect(openedDatepicker().maxDate).toBe(maxFutureDate);
  });

  it('allows future dates when editing an Annual Fee charge', () => {
    component.editChargeDate({ chargeTimeType: { value: 'Annual Fee' }, feeOnMonthDay: '15 January' });

    expect(openedDatepicker().maxDate).toBe(maxFutureDate);
  });

  describe('when modifying an application', () => {
    const flatCharge = { chargeId: 3, name: 'Withdrawal Fee', amount: 2, amountOrPercentage: 2 };
    const percentageCharge = { chargeId: 4, name: 'Withdrawal Fee %', amount: 0, amountOrPercentage: 1 };

    beforeEach(() => {
      component.savingsAccountTemplate = { id: 4, charges: [
          flatCharge,
          percentageCharge
        ] };
      component.ngOnInit();
    });

    it("loads the account's own charges, with the entered amount or percentage", () => {
      expect(component.chargesDataSource).toEqual([
        { ...flatCharge, id: 3, amount: 2 },
        { ...percentageCharge, id: 4, amount: 1 }
      ]);
    });

    it("keeps the account's charges when the product template arrives", () => {
      component.savingsAccountProductTemplate = { chargeOptions: [], charges: [] };
      component.ngOnChanges();

      expect(component.chargesDataSource.length).toBe(2);
    });
  });

  describe('when the product template arrives on Modify Application', () => {
    const savedCharge = { chargeId: 3, name: 'Withdrawal Fee', amount: 2, amountOrPercentage: 2 };
    const savedProduct = { savingsProductId: 1, charges: [{ chargeId: 7, amount: 5 }] };
    const otherProduct = { savingsProductId: 2, charges: [{ chargeId: 8, amount: 9 }] };

    const openApplication = (charges?: any[]) => {
      component.savingsAccountTemplate = { id: 4, savingsProductId: 1, charges };
      component.ngOnChanges();
      component.ngOnInit();
    };

    const receiveTemplate = (productTemplate: any) => {
      component.savingsAccountProductTemplate = productTemplate;
      component.ngOnChanges();
    };

    it('keeps an application that was saved without charges free of charges', () => {
      openApplication();
      receiveTemplate(savedProduct);

      expect(component.chargesDataSource).toEqual([]);
    });

    it('loads the charges of another product when it is selected', () => {
      openApplication([savedCharge]);
      receiveTemplate(savedProduct);
      receiveTemplate(otherProduct);

      expect(component.chargesDataSource).toEqual([{ chargeId: 8, amount: 9, id: 8 }]);
    });

    it('restores the saved charges when the saved product is selected again', () => {
      openApplication([savedCharge]);
      receiveTemplate(otherProduct);
      receiveTemplate(savedProduct);

      expect(component.chargesDataSource).toEqual([{ ...savedCharge, id: 3 }]);
    });

    it('keeps a charge change made before the template arrives', () => {
      openApplication([savedCharge]);
      component.chargesDataSource = [];
      receiveTemplate(savedProduct);

      expect(component.chargesDataSource).toEqual([]);
    });
  });

  it('uses the product charges when creating an application', () => {
    component.savingsAccountTemplate = { clientId: 1 };
    component.ngOnInit();
    component.savingsAccountProductTemplate = { chargeOptions: [], charges: [{ chargeId: 7, amount: 5 }] };
    component.ngOnChanges();

    expect(component.chargesDataSource).toEqual([{ chargeId: 7, amount: 5, id: 7 }]);
  });
});

describe('SavingsAccountChargesStepComponent unconfirmed charge edits', () => {
  const charge = { chargeTimeType: { value: 'Specified due date' }, dueDate: '15 January 2026', amount: 5 };
  let component: SavingsAccountChargesStepComponent;
  let afterClosed: Subject<unknown>;
  let dialogForm: { dirty: boolean };
  let close: jest.Mock;
  let open: jest.Mock;
  let pageInjector: EnvironmentInjector;

  beforeEach(() => {
    afterClosed = new Subject<unknown>();
    dialogForm = { dirty: false };
    close = jest.fn();
    open = jest.fn(() => ({ afterClosed: () => afterClosed, componentInstance: { form: dialogForm }, close }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: MatDialog, useValue: { open } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '20 March 2100') } },
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1), businessDate: new Date() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    pageInjector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    component = pageInjector.runInContext(() => new SavingsAccountChargesStepComponent());
    component.chargesDataSource = [charge];
  });

  it('keeps the edit charge dialog open on browser Back so the unsaved-changes guard can ask first', () => {
    component.editChargeAmount(charge);

    expect(open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ closeOnNavigation: false }));
  });

  it('closes an open edit charge dialog once the page is left', () => {
    component.editChargeAmount(charge);

    pageInjector.destroy();

    expect(close).toHaveBeenCalled();
  });

  it('has no draft while no edit charge dialog is open', () => {
    expect(component.hasChargeDraft()).toBe(false);
  });

  it('has no draft while the open edit charge dialog is unchanged', () => {
    component.editChargeAmount(charge);

    expect(component.hasChargeDraft()).toBe(false);
  });

  it('reports a changed charge amount that is not confirmed yet', () => {
    component.editChargeAmount(charge);
    dialogForm.dirty = true;

    expect(component.hasChargeDraft()).toBe(true);
  });

  it('drops the draft once the dialog is closed', () => {
    component.editChargeAmount(charge);
    dialogForm.dirty = true;

    afterClosed.next(undefined);

    expect(component.hasChargeDraft()).toBe(false);
  });

  it('keeps pristine true when editChargeAmount, editChargeDate, or editChargeFeeInterval is cancelled', () => {
    component.editChargeAmount(charge);
    afterClosed.next(undefined);
    expect(component.pristine).toBe(true);

    component.editChargeDate(charge);
    afterClosed.next(undefined);
    expect(component.pristine).toBe(true);

    component.editChargeFeeInterval(charge);
    afterClosed.next(undefined);
    expect(component.pristine).toBe(true);
  });

  it('marks pristine false and updates charge when editChargeAmount is confirmed', () => {
    const cdr = TestBed.inject(ChangeDetectorRef);
    component.editChargeAmount(charge);
    afterClosed.next({ data: { value: { amount: 25 } } });

    expect(component.pristine).toBe(false);
    expect(component.chargesDataSource[0]).toEqual({ ...charge, amount: 25 });
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it('keeps the picked due date as a date', () => {
    const pickedDate = new Date(2027, 11, 25);

    component.editChargeDate(charge);
    afterClosed.next({ data: { value: { date: pickedDate } } });

    expect(component.chargesDataSource).toEqual([{ ...charge, dueDate: pickedDate }]);
  });

  it('keeps the picked day of an annual fee as a date', () => {
    const annualFee = { chargeTimeType: { value: 'Annual Fee' }, feeOnMonthDay: [
        3,
        15
      ], amount: 10 };
    const pickedDate = new Date(2027, 11, 15);
    component.chargesDataSource = [annualFee];

    component.editChargeDate(annualFee);
    afterClosed.next({ data: { value: { date: pickedDate } } });

    expect(component.chargesDataSource).toEqual([{ ...annualFee, feeOnMonthDay: pickedDate }]);
  });

  it('does not insert undefined when editChargeDate receives an unsupported chargeTimeType', () => {
    const unknownCharge = { chargeTimeType: { value: 'Unknown Fee' }, amount: 10 };
    component.chargesDataSource = [unknownCharge];

    component.editChargeDate(unknownCharge);
    afterClosed.next({ data: { value: { date: new Date(2026, 5, 1) } } });

    expect(component.chargesDataSource).toEqual([unknownCharge]);
    expect(component.pristine).toBe(true);
  });
});

describe('SavingsAccountChargesStepComponent fee day in Spanish', () => {
  const annualFee = { chargeTimeType: { value: 'Annual Fee' }, feeOnMonthDay: [
      3,
      15
    ], amount: 10 };
  let component: SavingsAccountChargesStepComponent;
  let dates: Dates;

  beforeEach(() => {
    registerLocaleData(localeEs, 'es');
    // setup-jest.ts replaces localStorage with jest.fn() stubs, so the UI language is given through getItem.
    jest
      .mocked(localStorage.getItem)
      .mockImplementation((key: string) =>
        key === 'mifosXLanguage' ? JSON.stringify({ code: 'es', name: 'Español' }) : null
      );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        Dates,
        {
          provide: MatDialog,
          useValue: {
            open: jest.fn(() => ({ afterClosed: () => of({ data: { value: { date: new Date(2026, 11, 15) } } }) }))
          }
        },
        { provide: SettingsService, useValue: { maxFutureDate: new Date(2100, 0, 1), dateFormat: 'dd MMMM yyyy' } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    dates = TestBed.inject(Dates);
    component = TestBed.runInInjectionContext(() => new SavingsAccountChargesStepComponent());
    component.chargesDataSource = [annualFee];
  });

  afterEach(() => jest.mocked(localStorage.getItem).mockReset());

  it('keeps a new fee day that Create Savings Account and GSIM can send', () => {
    component.editChargeDate(annualFee);
    const [editedFee] = component.chargesDataSource as (typeof annualFee)[];

    // The same call as the submit of Create Savings Account and Create GSIM Account.
    expect(dates.formatMonthDay(editedFee.feeOnMonthDay, 'dd MMMM', 'dd MMMM yyyy')).toBe('15 diciembre');
  });
});
