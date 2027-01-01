/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectorRef, EnvironmentInjector, SimpleChange, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faPen, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { LoansAccountChargesStepComponent } from './loans-account-charges-step.component';

describe('LoansAccountChargesStepComponent - charges table refresh', () => {
  const charge = {
    chargeId: 1,
    name: 'Fee',
    amount: 12,
    feeInterval: 1,
    chargeTimeType: { value: 'Specified due date' },
    chargeCalculationType: { code: 'chargeCalculationType.flat' }
  };
  let markForCheck: jest.Mock;

  /**
   * Builds the component with a dialog that closes with the given response, without rendering the template.
   * @param dialogResponse Value emitted by `afterClosed()`.
   * @returns The component holding a single charge.
   */
  function createComponent(dialogResponse: unknown): LoansAccountChargesStepComponent {
    markForCheck = jest.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(dialogResponse) })) } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '01 January 2026') } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {} } } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', maxFutureDate: new Date() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoansAccountChargesStepComponent());
    component.chargesDataSource = [charge];
    return component;
  }

  it.each([
    [
      'flat installment fee',
      8,
      'chargeCalculationType.flat',
      10
    ],
    [
      'flat disbursement fee',
      1,
      'chargeCalculationType.flat',
      120
    ],
    [
      'percentage installment fee',
      8,
      'chargeCalculationType.percent.of.amount',
      2
    ]
  ])('uses the editable amount for a saved %s', (_, timeId, code, expected) => {
    const saved = {
      ...charge,
      id: 42,
      chargeTimeType: { id: timeId },
      chargeCalculationType: { code },
      amount: 120,
      amountOrPercentage: 10,
      percentage: 2
    };
    const component = createComponent(null);
    component.loansAccountTemplate = { charges: [saved] };
    component.ngOnInit();

    expect(component.loansAccountCharges.charges[0]).toMatchObject({ id: 42, amount: expected });
    expect(saved.amount).toBe(120);
  });

  it('opens a reloaded installment fee with its per-installment amount and keeps a confirmed edit', () => {
    const component = createComponent({ data: { value: { amount: 15 } } });
    component.loanId = 1;
    component.loansAccountTemplate = {
      charges: [{ ...charge, id: 42, chargeTimeType: { id: 8 }, amount: 120, amountOrPercentage: 10 }]
    };
    component.loansAccountProductTemplate = { chargeOptions: [] };
    component.ngOnChanges({
      loansAccountProductTemplate: new SimpleChange(null, component.loansAccountProductTemplate, false)
    });

    component.editChargeAmount(component.chargesDataSource[0]);

    const open = TestBed.inject(MatDialog).open as jest.Mock;
    expect(open.mock.calls[0][1].data.formfields[0].value).toBe(10);
    expect(component.loansAccountCharges.charges[0]).toMatchObject({ id: 42, amount: 15 });
  });

  it('opens a new percentage fee with the rate shown in the table', () => {
    const component = createComponent(null);
    // A charge option from the loan template has the rate in amount and no amountOrPercentage.
    const option = {
      id: 8,
      name: 'Percent fee',
      amount: 2,
      chargeTimeType: { id: 1 },
      chargeCalculationType: { code: 'chargeCalculationType.percent.of.amount' }
    };
    component.addCharge({ value: option });
    expect(component.loansAccountCharges.charges[1]).toMatchObject({ chargeId: 8, amount: 2 });

    component.editChargeAmount(component.chargesDataSource[1]);

    const open = TestBed.inject(MatDialog).open as jest.Mock;
    expect(open.mock.calls[0][1].data.formfields[0].value).toBe(2);
  });

  it('opens a saved percentage fee with the rate confirmed last, not the saved one', () => {
    const component = createComponent({ data: { value: { amount: 4 } } });
    component.loansAccountTemplate = {
      charges: [
        {
          ...charge,
          id: 20,
          chargeTimeType: { id: 1 },
          chargeCalculationType: { code: 'chargeCalculationType.percent.of.amount' },
          amount: 35,
          amountOrPercentage: 3.5,
          percentage: 3.5
        }
      ]
    };
    component.ngOnInit();

    component.editChargeAmount(component.chargesDataSource[0]);
    component.editChargeAmount(component.chargesDataSource[0]);

    const open = TestBed.inject(MatDialog).open as jest.Mock;
    expect(open.mock.calls[0][1].data.formfields[0].value).toBe(3.5);
    expect(open.mock.calls[1][1].data.formfields[0].value).toBe(4);
    expect(component.loansAccountCharges.charges[0]).toMatchObject({ id: 20, amount: 4 });
  });

  it.each([
    { scenario: 'null', fields: { amountOrPercentage: null }, expected: 120 },
    { scenario: 'missing', fields: {}, expected: 120 },
    { scenario: 'zero', fields: { amountOrPercentage: 0 }, expected: 0 },
    { scenario: 'decimal', fields: { amountOrPercentage: 10.25 }, expected: 10.25 }
  ])('uses the same amount for editing and submission when amountOrPercentage is $scenario', ({ fields, expected }) => {
    const component = createComponent(null);
    component.loansAccountTemplate = {
      charges: [{ ...charge, id: 88, chargeTimeType: { id: 8 }, amount: 120, ...fields }]
    };
    component.ngOnInit();

    expect(component.loansAccountCharges.charges[0]).toMatchObject({ id: 88, amount: expected });
    component.editChargeAmount(component.chargesDataSource[0]);

    const open = TestBed.inject(MatDialog).open as jest.Mock;
    expect(open.mock.calls[0][1].data.formfields[0].value).toBe(expected);
  });

  it('keeps a new installment fee separate from saved percentage and flat charges', () => {
    const component = createComponent(null);
    const types = [
      'percent.of.amount',
      'percent.of.interest',
      'percent.of.amount.and.interest',
      'percent.of.disbursement.amount',
      'flat'
    ];
    component.loansAccountTemplate = {
      charges: types.map((type, index) => ({
        ...charge,
        id: 50 + index,
        chargeId: 30 + index,
        chargeCalculationType: { code: 'chargeCalculationType.' + type },
        chargeTimeType: { id: 1 },
        amount: 123,
        amountOrPercentage: 10,
        percentage: 2 + index
      }))
    };
    component.ngOnInit();

    component.addCharge({ value: { ...charge, id: 99, chargeTimeType: { id: 8 }, amount: 3.75 } });

    expect(component.loansAccountCharges.charges).toMatchObject([
      { id: 50, amount: 2 },
      { id: 51, amount: 3 },
      { id: 52, amount: 4 },
      { id: 53, amount: 5 },
      { id: 54, amount: 123 },
      { chargeId: 99, amount: 3.75 }
    ]);
  });

  it('refreshes the table after the charge amount is edited', () => {
    const component = createComponent({ data: { value: { amount: 13 } } });

    component.editChargeAmount(charge);

    expect(component.chargesDataSource).toEqual([{ ...charge, amount: 13 }]);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('refreshes the table after the charge date is edited', () => {
    const date = new Date(2027, 10, 5);
    const component = createComponent({ data: { value: { date } } });

    component.editChargeDate(charge);

    expect(component.chargesDataSource).toEqual([{ ...charge, dueDate: date }]);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('keeps the day of an annual fee as text, which the request sends as it is', () => {
    const annualFee = { ...charge, chargeTimeType: { value: 'Annual Fee' } };
    const component = createComponent({ data: { value: { date: new Date(2026, 0, 1) } } });
    component.chargesDataSource = [annualFee];

    component.editChargeDate(annualFee);

    expect(component.chargesDataSource).toEqual([{ ...annualFee, feeOnMonthDay: '01 January 2026' }]);
  });

  it('keeps the picked Date when editing a charge date and passes it back on reopen', () => {
    const pickedDate = new Date(2027, 10, 5);
    const component = createComponent({ data: { value: { date: pickedDate } } });

    component.editChargeDate(charge);
    const updatedCharge = component.chargesDataSource[0] as { dueDate: Date };
    expect(updatedCharge.dueDate).toBe(pickedDate);

    component.editChargeDate(updatedCharge);
    const open = TestBed.inject(MatDialog).open as jest.Mock;
    expect(open.mock.calls[1][1].data.formfields[0].value).toBe(pickedDate);
  });

  it('refreshes the table after the fee interval is edited', () => {
    const component = createComponent({ data: { value: { feeInterval: 2 } } });

    component.editChargeFeeInterval(charge);

    expect(component.chargesDataSource).toEqual([{ ...charge, feeInterval: 2 }]);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('refreshes the table after a charge is deleted', () => {
    const component = createComponent({ delete: true });

    component.deleteCharge(charge);

    expect(component.chargesDataSource).toEqual([]);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('leaves the table untouched when the dialog is cancelled', () => {
    const component = createComponent(undefined);

    component.editChargeAmount(charge);

    expect(component.chargesDataSource).toEqual([charge]);
    expect(markForCheck).not.toHaveBeenCalled();
  });
});

describe('LoansAccountChargesStepComponent - several charges of the same type', () => {
  const visitFee = { id: 4, name: 'Visit fee', amount: 50 };
  let component: LoansAccountChargesStepComponent;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: Dates, useValue: {} },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } } } },
        { provide: SettingsService, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new LoansAccountChargesStepComponent());
  });

  it('returns every charge shown in the table', () => {
    const charges = [
      { id: 21, chargeId: 4, amount: 50, dueDate: [
          2026,
          3,
          10
        ] },
      { id: 22, chargeId: 4, amount: 50, dueDate: [
          2026,
          4,
          10
        ] },
      { id: 23, chargeId: 7, amount: 15 }
    ];
    component.chargesDataSource = charges;

    expect(component.loansAccountCharges.charges).toEqual(charges);
  });

  it('adds the same charge twice without giving it the id of a saved loan charge', () => {
    component.addCharge({ value: visitFee });
    component.addCharge({ value: visitFee });

    expect(component.loansAccountCharges.charges).toEqual([
      { chargeId: 4, name: 'Visit fee', amount: 50 },
      { chargeId: 4, name: 'Visit fee', amount: 50 }
    ]);
    expect(component.pristine).toBe(false);
  });

  it('keeps the ids of the remaining saved charges when one is deleted and a new one is added', () => {
    const savedFee = (id: number) => ({ id, chargeId: 4, name: 'Visit fee', amount: 50 });
    const deleted = savedFee(22);
    component.chargesDataSource = [
      savedFee(21),
      deleted,
      savedFee(23)
    ];

    component.deleteCharge(deleted);
    component.addCharge({ value: visitFee });

    expect(component.loansAccountCharges.charges).toEqual([
      savedFee(21),
      savedFee(23),
      { chargeId: 4, name: 'Visit fee', amount: 50 }
    ]);
  });
});

describe('LoansAccountChargesStepComponent - down payment fee eligibility', () => {
  const downPaymentFee = { id: 5, name: 'DP fee', chargeTimeType: { id: 17 } };
  const otherFee = { id: 6, name: 'Disbursement fee', chargeTimeType: { id: 1 } };
  const productTemplate = {
    product: { enableDownPayment: true },
    loanScheduleType: { code: 'PROGRESSIVE' },
    chargeOptions: [
      downPaymentFee,
      otherFee
    ],
    charges: [
      downPaymentFee,
      otherFee
    ]
  };
  const firstChanges = {
    loansAccountProductTemplate: new SimpleChange(undefined, productTemplate, true),
    loanEnableDownPayment: new SimpleChange(undefined, undefined, true)
  };

  /**
   * Builds the component without rendering the template, with the product template and loan-level flag set.
   * @param loanEnableDownPayment `enableDownPayment` of the loan from the Terms step.
   * @param loansAccountTemplate The saved account, when modifying an application.
   * @returns The component after its first `ngOnChanges`.
   */
  function createComponent(
    loanEnableDownPayment?: boolean,
    loansAccountTemplate?: any
  ): LoansAccountChargesStepComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: {} },
        { provide: Dates, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: loansAccountTemplate ? { loanId: '1' } : {} } }
        },
        { provide: SettingsService, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoansAccountChargesStepComponent());
    component.loansAccountProductTemplate = productTemplate;
    component.loansSavingsAccountLinked = true;
    component.loanEnableDownPayment = loanEnableDownPayment;
    component.loansAccountTemplate = loansAccountTemplate;
    component.ngOnChanges(firstChanges);
    return component;
  }

  const chargeIds = (charges: {}[]) => charges.map((charge: any) => charge.chargeId ?? charge.id);

  it('offers and pre-fills the down payment fee while the loan keeps down payment enabled', () => {
    const component = createComponent(true);

    expect(chargeIds(component.chargeData)).toEqual([
      5,
      6
    ]);
    expect(chargeIds(component.chargesDataSource)).toEqual([
      5,
      6
    ]);
  });

  it('neither offers nor pre-fills the down payment fee when down payment is turned off for the loan', () => {
    const component = createComponent(false);

    expect(chargeIds(component.chargeData)).toEqual([6]);
    expect(chargeIds(component.chargesDataSource)).toEqual([6]);
  });

  it('removes an added down payment fee and keeps the other charges when down payment is turned off later', () => {
    const component = createComponent(true);
    component.chargesDataSource = component.chargesDataSource.map((charge: any) =>
      charge.id === 6 ? { ...charge, amount: 99 } : charge
    );

    component.loanEnableDownPayment = false;
    component.ngOnChanges({ loanEnableDownPayment: new SimpleChange(true, false, false) });

    expect(component.chargesDataSource).toEqual([{ ...otherFee, chargeId: 6, amount: 99 }]);
    expect(chargeIds(component.chargeData)).toEqual([6]);
    expect(component.pristine).toBe(false);
  });

  const savedAccount = {
    charges: [
      { ...downPaymentFee, chargeId: 5, amount: 10, chargeCalculationType: { code: 'chargeCalculationType.flat' } },
      { ...otherFee, chargeId: 6, amount: 20, chargeCalculationType: { code: 'chargeCalculationType.flat' } }
    ]
  };

  // The parent's form validity follows this step's own `pristine`, so the first edit changes that input.
  it('keeps charge edits on a modified application when only the form validity changes', () => {
    const component = createComponent(true, savedAccount);
    const edited = component.chargesDataSource.map((charge: any) => ({ ...charge, amount: 99 }));
    component.chargesDataSource = edited;

    component.loansAccountFormValid = true;
    component.ngOnChanges({ loansAccountFormValid: new SimpleChange(false, true, false) });

    expect(component.chargesDataSource).toEqual(edited);
  });

  it('does not restore a saved down payment fee from the account when down payment is off for the loan', () => {
    const component = createComponent(false, savedAccount);

    component.ngOnInit();

    expect(chargeIds(component.chargesDataSource)).toEqual([6]);
  });
});

describe('LoansAccountChargesStepComponent - modify an application without charges', () => {
  const disbursementFee = { name: 'Disbursement fee', amount: 15, chargeTimeType: { id: 1 } };
  /** The saved application, which Fineract sends without a charges list when it has no charges. */
  const savedLoan = { id: 17, loanProductId: 8, product: { id: 8 }, chargeOptions: [{ ...disbursementFee, id: 4 }] };

  /**
   * Builds the step the way Modify Application does: first the saved application is both inputs, then the template
   * of the selected product replaces the product template.
   * @param productId The product picked in the Details step.
   * @returns The component after the product template arrived.
   */
  function modifyWithProduct(productId: number): LoansAccountChargesStepComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '17' } } } },
        { provide: SettingsService, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoansAccountChargesStepComponent());
    component.loansAccountTemplate = savedLoan;
    component.loansAccountProductTemplate = savedLoan;
    component.ngOnChanges({
      loansAccountTemplate: new SimpleChange(undefined, savedLoan, true),
      loansAccountProductTemplate: new SimpleChange(undefined, savedLoan, true)
    });
    component.ngOnInit();

    const productTemplate = {
      product: { id: productId },
      charges: [{ ...disbursementFee, chargeId: 4 }],
      chargeOptions: [{ ...disbursementFee, id: 4 }]
    };
    component.loansAccountProductTemplate = productTemplate;
    component.ngOnChanges({ loansAccountProductTemplate: new SimpleChange(savedLoan, productTemplate, false) });
    return component;
  }

  it('does not add the product charges to a saved application that has none', () => {
    const component = modifyWithProduct(8);

    expect(component.chargesDataSource).toEqual([]);
  });

  it('still adds the charges of another product the officer picks', () => {
    const component = modifyWithProduct(9);

    expect(component.chargesDataSource.map((charge: any) => charge.chargeId)).toEqual([4]);
  });
});

describe('LoansAccountChargesStepComponent - charge type labels', () => {
  it('shows the charge calculation type and time type in Spanish', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: MatDialog, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {} } } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', decimals: '2' } },
        DecimalPipe,
        { provide: CdkStepper, useValue: { next: jest.fn(), previous: jest.fn() } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        catalogs: {
          Flat: 'Monto fijo',
          Disbursement: 'Desembolso',
          'Overdue Fees': 'Cuotas vencidas'
        }
      }
    });
    translate.use('es');
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight, faPen, faPlus, faTrash);
    const fixture = TestBed.createComponent(LoansAccountChargesStepComponent);
    fixture.componentInstance.chargesDataSource = [
      {
        chargeId: 1,
        name: 'Processing Fee',
        amount: 10,
        chargeCalculationType: { value: 'Flat' },
        chargeTimeType: { value: 'Disbursement' }
      }
    ];
    fixture.componentInstance.overDueChargesDataSource = [
      {
        id: 2,
        name: 'Late Fee',
        amount: 5,
        currency: { displaySymbol: '$' },
        chargeCalculationType: { value: 'Flat' },
        chargeTimeType: { value: 'Overdue Fees' }
      }
    ];
    fixture.detectChanges();

    const cells = (column: string) =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)).map((cell) =>
        cell.textContent.trim()
      );
    expect(cells('chargeCalculationType')).toEqual(['Monto fijo']);
    expect(cells('chargeTimeType')).toEqual(['Desembolso']);
    expect(cells('type')).toEqual(['Monto fijo']);
    expect(cells('collectedon')).toEqual(['Cuotas vencidas']);
  });
});

describe('LoansAccountChargesStepComponent - unconfirmed charge edits', () => {
  const charge = {
    chargeId: 1,
    name: 'Fee',
    amount: 12,
    feeInterval: 1,
    chargeTimeType: { value: 'Specified due date' },
    chargeCalculationType: { code: 'chargeCalculationType.flat' }
  };
  let component: LoansAccountChargesStepComponent;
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
      providers: [
        { provide: MatDialog, useValue: { open } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '01 January 2026') } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: {} } } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', maxFutureDate: new Date() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    pageInjector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    component = pageInjector.runInContext(() => new LoansAccountChargesStepComponent());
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

  it.each([
    [
      'amount',
      (c: LoansAccountChargesStepComponent) => c.editChargeAmount(charge)
    ],
    [
      'date',
      (c: LoansAccountChargesStepComponent) => c.editChargeDate(charge)
    ],
    [
      'fee interval',
      (c: LoansAccountChargesStepComponent) => c.editChargeFeeInterval(charge)
    ]
  ])('reports a changed charge %s that is not confirmed yet', (_field, open) => {
    open(component);
    dialogForm.dirty = true;

    expect(component.hasChargeDraft()).toBe(true);
  });

  it('drops the draft once the dialog is closed', () => {
    component.editChargeAmount(charge);
    dialogForm.dirty = true;

    afterClosed.next(undefined);

    expect(component.hasChargeDraft()).toBe(false);
  });
});
