/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { config, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RecurringDepositsAccountChargesStepComponent } from './recurring-deposits-account-charges-step.component';

describe('RecurringDepositsAccountChargesStepComponent', () => {
  let component: RecurringDepositsAccountChargesStepComponent;
  let fixture: ComponentFixture<RecurringDepositsAccountChargesStepComponent>;
  let mockDialog: { open: jest.Mock };
  let mockDates: { formatDate: jest.Mock };
  let sampleCharge: any;
  let otherCharge: any;
  let markForCheckSpy: jest.SpyInstance;

  beforeEach(async () => {
    mockDialog = {
      open: jest.fn()
    };
    mockDates = {
      formatDate: jest.fn(() => '15 March 2026')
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
});
