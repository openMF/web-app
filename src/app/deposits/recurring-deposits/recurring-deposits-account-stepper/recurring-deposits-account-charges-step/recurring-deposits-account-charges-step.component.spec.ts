/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { config, of, Subject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RecurringDepositsAccountChargesStepComponent } from './recurring-deposits-account-charges-step.component';

describe('RecurringDepositsAccountChargesStepComponent', () => {
  let component: RecurringDepositsAccountChargesStepComponent;
  let fixture: ComponentFixture<RecurringDepositsAccountChargesStepComponent>;
  let mockDialog: { open: jest.Mock };
  let mockDates: { formatDate: jest.Mock; formatMonthDay: jest.Mock };
  let sampleCharge: any;
  let otherCharge: any;
  let markForCheckSpy: jest.SpyInstance;

  beforeEach(async () => {
    mockDialog = {
      open: jest.fn()
    };
    mockDates = {
      formatDate: jest.fn(() => '15 March 2026'),
      formatMonthDay: jest.fn(() => '01 March')
    };

    await TestBed.configureTestingModule({
      imports: [RecurringDepositsAccountChargesStepComponent],
      providers: [
        { provide: MatDialog, useValue: mockDialog },
        { provide: Dates, useValue: mockDates },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy',
            maxFutureDate: new Date('2035-12-31')
          }
        }
      ]
    })
      .overrideComponent(RecurringDepositsAccountChargesStepComponent, {
        set: { template: '' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(RecurringDepositsAccountChargesStepComponent);
    component = fixture.componentInstance;
    sampleCharge = {
      id: 1,
      name: 'Service Fee',
      amount: 100,
      dueDate: '01 January 2026',
      feeInterval: 2,
      chargeTimeType: { value: 'Specified due date' }
    };
    otherCharge = {
      id: 2,
      name: 'Late Fee',
      amount: 50,
      dueDate: '10 January 2026',
      feeInterval: 1,
      chargeTimeType: { value: 'Specified due date' }
    };
    component.chargesDataSource = [
      sampleCharge,
      otherCharge
    ];
    component.pristine = true;
    markForCheckSpy = jest.spyOn((component as any).cdr, 'markForCheck');
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  describe('dialog dismissed (undefined result)', () => {
    it('should ignore undefined result in editChargeAmount without throwing or marking dirty', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.editChargeAmount(sampleCharge);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.chargesDataSource).toEqual([
        sampleCharge,
        otherCharge
      ]);
      expect(component.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in editChargeDate without throwing or marking dirty', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.editChargeDate(sampleCharge);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.chargesDataSource).toEqual([
        sampleCharge,
        otherCharge
      ]);
      expect(component.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in editChargeFeeInterval without throwing or marking dirty', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.editChargeFeeInterval(sampleCharge);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.chargesDataSource).toEqual([
        sampleCharge,
        otherCharge
      ]);
      expect(component.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));

    it('should ignore undefined result in deleteCharge without throwing or marking dirty', fakeAsync(() => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err) => unhandledErrors.push(err);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

      component.deleteCharge(sampleCharge);
      flush();

      expect(unhandledErrors).toEqual([]);
      expect(component.chargesDataSource).toEqual([
        sampleCharge,
        otherCharge
      ]);
      expect(component.pristine).toBe(true);
      expect(markForCheckSpy).not.toHaveBeenCalled();
    }));
  });

  describe('dialog confirmed', () => {
    it('should update charge amount, mark pristine false, and trigger markForCheck in editChargeAmount', () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { amount: 250 } } }) });

      component.editChargeAmount(sampleCharge);

      expect(component.chargesDataSource[0]).toEqual({ ...sampleCharge, amount: 250 });
      expect(component.chargesDataSource[1]).toEqual(otherCharge);
      expect(component.pristine).toBe(false);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should update charge dueDate, mark pristine false, and trigger markForCheck in editChargeDate', () => {
      const pickedDate = new Date('2026-03-15');
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { date: pickedDate } } }) });

      component.editChargeDate(sampleCharge);

      expect(mockDates.formatDate).toHaveBeenCalledWith(pickedDate, 'dd MMMM yyyy');
      expect(component.chargesDataSource[0]).toEqual({ ...sampleCharge, dueDate: '15 March 2026' });
      expect(component.chargesDataSource[1]).toEqual(otherCharge);
      expect(component.pristine).toBe(false);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should update feeOnMonthDay, mark pristine false, and trigger markForCheck for Annual Fee in editChargeDate', () => {
      const annualFeeCharge = {
        ...sampleCharge,
        chargeTimeType: { value: 'Annual Fee' }
      };
      component.chargesDataSource = [
        annualFeeCharge,
        otherCharge
      ];
      const pickedDate = new Date('2026-04-20');
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { date: pickedDate } } }) });

      component.editChargeDate(annualFeeCharge);

      expect(mockDates.formatDate).toHaveBeenCalledWith(pickedDate, 'dd MMMM yyyy');
      expect(component.chargesDataSource[0]).toEqual({ ...annualFeeCharge, feeOnMonthDay: '15 March 2026' });
      expect(component.chargesDataSource[1]).toEqual(otherCharge);
      expect(component.pristine).toBe(false);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should update charge feeInterval, mark pristine false, and trigger markForCheck in editChargeFeeInterval', () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ data: { value: { feeInterval: 4 } } }) });

      component.editChargeFeeInterval(sampleCharge);

      expect(component.chargesDataSource[0]).toEqual({ ...sampleCharge, feeInterval: 4 });
      expect(component.chargesDataSource[1]).toEqual(otherCharge);
      expect(component.pristine).toBe(false);
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should remove only the targeted charge, mark pristine false, and trigger markForCheck in deleteCharge', () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      component.deleteCharge(sampleCharge);

      expect(component.chargesDataSource).toEqual([otherCharge]);
      expect(component.pristine).toBe(false);
      expect(markForCheckSpy).toHaveBeenCalled();
    });
  });

  it('shows the fee day of a product fee as a day and month', () => {
    expect(
      component.formatFeeOnMonthDay([
        3,
        1
      ])
    ).toBe('01 March');
    expect(mockDates.formatMonthDay).toHaveBeenCalledWith(
      [
        3,
        1
      ],
      'dd MMMM',
      'dd MMMM yyyy'
    );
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
      const step = TestBed.createComponent(RecurringDepositsAccountChargesStepComponent);
      step.componentRef.setInput('recurringDepositsAccountTemplate', accountTemplate);
      step.detectChanges();
      return step;
    }

    function selectProduct(step: ComponentFixture<RecurringDepositsAccountChargesStepComponent>, productTemplate: any) {
      step.componentRef.setInput('recurringDepositsAccountProductTemplate', productTemplate);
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
      mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

      step.componentInstance.deleteCharge(step.componentInstance.chargesDataSource[0]);
      step.componentRef.setInput('recurringDepositAccountFormValid', true);
      step.detectChanges();

      expect(step.componentInstance.chargesDataSource).toEqual([{ ...fee(81, 2), id: 81 }]);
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
      ],
      [
        'deleteCharge',
        { delete: true }
      ]
    ] as const)(
      'does not change the fees of the new product when a dialog of an old fee is confirmed (%s)',
      (action, result) => {
        const dialogClosed = new Subject<any>();
        mockDialog.open.mockReturnValue({ afterClosed: () => dialogClosed });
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
});
