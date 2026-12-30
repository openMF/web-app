/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { DatePipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faPen, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

import { FixedDepositAccountChargesStepComponent } from './fixed-deposit-account-charges-step.component';

registerLocaleData(localeEN);

describe('FixedDepositAccountChargesStepComponent', () => {
  let component: FixedDepositAccountChargesStepComponent;
  let dialog: { open: jest.Mock };

  beforeEach(async () => {
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) };

    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        Dates,
        DatePipe,
        { provide: MatDialog, useValue: dialog },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: CdkStepper, useValue: { next: jest.fn(), previous: jest.fn() } },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy'
          }
        }
      ]
    }).compileComponents();

    component = TestBed.runInInjectionContext(() => new FixedDepositAccountChargesStepComponent());
  });

  it('keeps the ISO fee day of a saved account charge when initializing the table', () => {
    component.fixedDepositsAccountTemplate = {
      id: 42,
      charges: [{ chargeId: 7, amount: 10, feeOnMonthDay: '--03-15' }]
    };

    component.ngOnInit();

    expect(component.chargesDataSource).toEqual([
      expect.objectContaining({ id: 7, feeOnMonthDay: '--03-15' })
    ]);
  });

  it('displays the ISO fee day of a saved account charge as a day and month', () => {
    expect(component.formatFeeOnMonthDay('--03-15')).toBe('15 March');
  });

  it('displays the [month, day] of a charge template as a day and month', () => {
    expect(
      component.formatFeeOnMonthDay([
        7,
        22
      ])
    ).toBe('22 July');
  });

  it('displays a fee date picked in the charges step without its year', () => {
    expect(component.formatFeeOnMonthDay('15 March 2027')).toBe('15 March');
  });

  it('leaves the fee day empty when the charge has none', () => {
    expect(component.formatFeeOnMonthDay(undefined)).toBeUndefined();
    expect(component.formatFeeOnMonthDay('')).toBe('');
  });

  it('shows the charge types and missing dates in Spanish', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        catalogs: {
          Flat: 'Monto fijo',
          'Specified due date': 'Fecha de Vencimiento',
          'Monthly Fee': 'Comisión mensual'
        },
        inputs: { Unassigned: 'No asignado' }
      }
    });
    translate.use('es');
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight, faPen, faPlus, faTrash);
    const currency = { displaySymbol: '$' };
    const fixture = TestBed.createComponent(FixedDepositAccountChargesStepComponent);
    fixture.componentInstance.fixedDepositsAccountTemplate = {
      id: 42,
      charges: [
        {
          chargeId: 1,
          name: 'Due Fee',
          currency,
          chargeCalculationType: { value: 'Flat' },
          chargeTimeType: { value: 'Specified due date' }
        },
        {
          chargeId: 2,
          name: 'Monthly Fee',
          currency,
          chargeCalculationType: { value: 'Flat' },
          chargeTimeType: { value: 'Monthly Fee' }
        }
      ]
    };
    fixture.detectChanges();

    const cells = (column: string) =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)).map((cell) =>
        cell.textContent.trim()
      );
    expect(cells('chargeCalculationType')).toEqual([
      'Monto fijo',
      'Monto fijo'
    ]);
    expect(cells('chargeTimeType')).toEqual([
      'Fecha de Vencimiento',
      'Comisión mensual'
    ]);
    expect(cells('date')).toEqual([
      'No asignado*',
      'No asignado'
    ]);
  });

  it('keeps the picked due date as a date', () => {
    const pickedDate = new Date(2027, 10, 5);
    const charge = { id: 1, dueDate: '', chargeTimeType: { value: 'Specified due date' } };
    component.chargesDataSource = [charge];
    dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { date: pickedDate } } }) });

    component.editChargeDate(charge);

    expect(component.chargesDataSource).toEqual([{ ...charge, dueDate: pickedDate }]);
  });

  describe('product fees', () => {
    const currency = { code: 'USD', displaySymbol: '$' };
    const fee = (chargeId: number, amount: number) => ({
      chargeId,
      name: `Fee ${chargeId}`,
      amount,
      currency,
      chargeCalculationType: { value: 'Flat' },
      chargeTimeType: { value: 'Savings Activation' }
    });
    const product = (...charges: any[]) => ({ currency, chargeOptions: [] as any[], charges });

    function openChargesStep(accountTemplate: any) {
      TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight, faPen, faPlus, faTrash);
      const step = TestBed.createComponent(FixedDepositAccountChargesStepComponent);
      step.componentRef.setInput('fixedDepositsAccountTemplate', accountTemplate);
      step.detectChanges();
      return step;
    }

    function selectProduct(step: ComponentFixture<FixedDepositAccountChargesStepComponent>, productTemplate: any) {
      step.componentRef.setInput('fixedDepositsAccountProductTemplate', productTemplate);
      step.detectChanges();
    }

    it('loads the fees of the selected product for a new account', () => {
      const step = openChargesStep({ clientId: 1 });

      selectProduct(step, product(fee(80, 15), fee(81, 2)));

      expect(step.componentInstance.chargesDataSource).toEqual([
        { ...fee(80, 15), id: 80 },
        { ...fee(81, 2), id: 81 }
      ]);
    });

    it('replaces the fees when another product is selected', () => {
      const step = openChargesStep({ clientId: 1 });
      selectProduct(step, product(fee(80, 15)));

      selectProduct(step, product(fee(90, 7)));
      expect(step.componentInstance.chargesDataSource).toEqual([{ ...fee(90, 7), id: 90 }]);

      selectProduct(step, product());
      expect(step.componentInstance.chargesDataSource).toEqual([]);
    });

    it('does not bring back a removed fee when the form validity changes', () => {
      const step = openChargesStep({ clientId: 1 });
      selectProduct(step, product(fee(80, 15), fee(81, 2)));

      step.componentInstance.deleteCharge(step.componentInstance.chargesDataSource[0]);
      step.componentRef.setInput('fixedDepositAccountFormValid', true);
      step.detectChanges();

      expect(step.componentInstance.chargesDataSource).toEqual([{ ...fee(81, 2), id: 81 }]);
    });

    it('shows the new amount after the user edits a fee', () => {
      const dialogClosed = new Subject<any>();
      dialog.open.mockReturnValue({ afterClosed: () => dialogClosed });
      const step = openChargesStep({ clientId: 1 });
      selectProduct(step, product(fee(80, 15)));

      step.componentInstance.editChargeAmount(step.componentInstance.chargesDataSource[0]);
      dialogClosed.next({ data: { value: { amount: 20 } } });
      step.detectChanges();

      expect(step.nativeElement.querySelector('td.mat-column-amount').textContent.trim()).toBe('20');
    });

    it.each([
      [
        'editChargeAmount',
        { data: { value: { amount: 20 } } }
      ],
      [
        'editChargeDate',
        { data: { value: { date: new Date(2026, 2, 15) } } }
      ],
      [
        'editChargeFeeInterval',
        { data: { value: { feeInterval: 2 } } }
      ]
    ] as const)(
      'does not change the fees of the new product when a dialog of an old fee is confirmed (%s)',
      (action, result) => {
        const dialogClosed = new Subject<any>();
        dialog.open.mockReturnValue({ afterClosed: () => dialogClosed });
        const step = openChargesStep({ clientId: 1 });
        selectProduct(step, product(fee(80, 15)));
        step.componentInstance[action](step.componentInstance.chargesDataSource[0]);

        selectProduct(step, product(fee(90, 7)));
        dialogClosed.next(result);

        expect(step.componentInstance.chargesDataSource).toEqual([{ ...fee(90, 7), id: 90 }]);
      }
    );

    it('shows the percentage of a saved percentage fee instead of 0', () => {
      const percentageFee = { ...fee(81, 0), amountOrPercentage: 2, chargeCalculationType: { value: '% Amount' } };
      const flatFee = { ...fee(80, 15), amountOrPercentage: 15 };
      const step = openChargesStep({ id: 42, currency, charges: [
          percentageFee,
          flatFee
        ] });

      expect(step.componentInstance.chargesDataSource).toEqual([
        { ...percentageFee, id: 81, amount: 2 },
        { ...flatFee, id: 80 }
      ]);
    });

    it('keeps the charges of a saved account', () => {
      const step = openChargesStep({ id: 42, currency, charges: [fee(80, 20)] });

      selectProduct(step, product(fee(80, 15), fee(81, 2)));

      expect(step.componentInstance.chargesDataSource).toEqual([{ ...fee(80, 20), id: 80 }]);
    });
  });

  describe('dialog dismiss and confirm handling', () => {
    interface TestCharge {
      id: number;
      amount: number;
      dueDate: string | Date;
      feeOnMonthDay: string;
      feeInterval: number;
      chargeTimeType: { value: string };
    }

    const createCharge = (overrides: Partial<TestCharge> = {}): TestCharge => ({
      id: 1,
      amount: 100,
      dueDate: '',
      feeOnMonthDay: '',
      feeInterval: 1,
      chargeTimeType: { value: 'Specified due date' },
      ...overrides
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.clearAllMocks();
    });

    it.each([
      ['editChargeAmount'],
      ['editChargeDate'],
      ['editChargeFeeInterval']
    ] as const)('does not throw and leaves charges unchanged when %s dialog is dismissed', (methodName) => {
      jest.useFakeTimers();
      const charge = createCharge();
      component.chargesDataSource = [charge];
      dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      expect(() => {
        component[methodName](charge);
        jest.runAllTimers();
      }).not.toThrow();
      expect(component.chargesDataSource).toEqual([charge]);
    });

    it('updates the charge amount when editChargeAmount dialog is confirmed', () => {
      const charge = createCharge({ amount: 100 });
      component.chargesDataSource = [charge];
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { amount: 250 } } }) });

      component.editChargeAmount(charge);

      expect(component.chargesDataSource).toEqual([{ ...charge, amount: 250 }]);
    });

    it('updates feeOnMonthDay when editChargeDate dialog is confirmed for an Annual Fee', () => {
      const pickedDate = new Date(2027, 6, 22);
      const charge = createCharge({ chargeTimeType: { value: 'Annual Fee' } });
      component.chargesDataSource = [charge];
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { date: pickedDate } } }) });

      component.editChargeDate(charge);

      expect(component.chargesDataSource).toEqual([{ ...charge, feeOnMonthDay: '22 July 2027' }]);
    });

    it('updates feeInterval when editChargeFeeInterval dialog is confirmed', () => {
      const charge = createCharge({ feeInterval: 1 });
      component.chargesDataSource = [charge];
      dialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { feeInterval: 3 } } }) });

      component.editChargeFeeInterval(charge);

      expect(component.chargesDataSource).toEqual([{ ...charge, feeInterval: 3 }]);
    });
  });
});
