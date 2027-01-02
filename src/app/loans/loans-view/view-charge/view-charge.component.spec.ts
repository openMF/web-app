/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { DecimalPipe } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { ViewChargeComponent } from './view-charge.component';

describe('ViewChargeComponent', () => {
  let component: ViewChargeComponent;
  let dialogStub: { open: jest.Mock };
  let loansServiceStub: { executeLoansAccountChargesCommand: jest.Mock };
  let translateServiceStub: { instant: jest.Mock };
  let alertStub: { alert: jest.Mock };
  let loanProductServiceStub: { isWorkingCapital: boolean; loanAccountPath: string };

  const chargeData = {
    id: 3109,
    loanId: 115,
    name: 'Application Fee',
    amountOutstanding: 110,
    chargePayable: true,
    paid: false,
    chargeTimeType: { waived: false }
  };

  const loanDetailsData = {
    id: 115,
    status: { value: 'Active' }
  };

  beforeEach(() => {
    dialogStub = {
      open: jest.fn().mockReturnValue({
        afterClosed: () => of({ confirm: true })
      })
    };

    alertStub = { alert: jest.fn() };

    loansServiceStub = {
      executeLoansAccountChargesCommand: jest.fn().mockReturnValue(of({}))
    };

    translateServiceStub = {
      instant: jest.fn((key: string) => {
        if (key === 'labels.heading.Waive Charge') {
          return 'Waive Charge';
        }
        if (key === 'labels.dialogContext.Are you sure you want to waive charge with id:') {
          return 'Are you sure you want to waive charge with id:';
        }
        return key;
      })
    };

    loanProductServiceStub = {
      isWorkingCapital: false,
      loanAccountPath: 'loans'
    };

    TestBed.configureTestingModule({
      providers: [
        ViewChargeComponent,
        { provide: MatDialog, useValue: dialogStub },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: AlertService, useValue: alertStub },
        { provide: TranslateService, useValue: translateServiceStub },
        { provide: LoanProductService, useValue: loanProductServiceStub },
        { provide: SettingsService, useValue: { businessDate: new Date() } },
        { provide: Dates, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountCharge: chargeData,
              loanDetailsData: loanDetailsData
            })
          }
        }
      ]
    });

    component = TestBed.inject(ViewChargeComponent);
  });

  it.each([
    { scenario: 'missing', fields: {} },
    { scenario: 'null', fields: { amountOrPercentage: null } }
  ])('requires an explicit installment amount when the fee is $scenario', ({ fields }) => {
    Object.assign(TestBed.inject(Dates), { parseDate: () => new Date(2027, 0, 15) });
    component.chargeData = {
      ...chargeData,
      chargeTimeType: { id: 8 },
      chargeCalculationType: { code: 'chargeCalculationType.flat' },
      amount: 50,
      ...fields
    };

    component.editCharge();

    expect(dialogStub.open.mock.calls[0][1].data.formfields[0]).toMatchObject({
      label: 'labels.inputs.Installment Amount',
      value: '',
      required: true
    });
  });

  it('should initialize component and determine waive permission', () => {
    expect(component).toBeTruthy();
    expect(component.chargeData.id).toBe(3109);
    expect(component.allowWaive).toBe(true);
  });

  it.each([
    { name: 'an amortized charge', periodType: 'FULL_LOAN_TERM', total: 50, workingCapital: false, expected: true },
    { name: 'a charge that is not amortized', periodType: 'NONE', total: 50, workingCapital: false, expected: false },
    {
      name: 'a loan without deferred income',
      periodType: 'FULL_LOAN_TERM',
      total: 0,
      workingCapital: false,
      expected: false
    },
    { name: 'a Working Capital loan', periodType: 'FULL_LOAN_TERM', total: 50, workingCapital: true, expected: false }
  ])('links to the amortization schedule for $name: $expected', ({ periodType, total, workingCapital, expected }) => {
    loanProductServiceStub.isWorkingCapital = workingCapital;
    TestBed.inject(ActivatedRoute).data = of({
      loansAccountCharge: { ...chargeData, amortizationPeriodType: { id: periodType } },
      loanDetailsData: { ...loanDetailsData, summary: { totalDeferredChargeIncome: total } }
    });

    const charge = TestBed.runInInjectionContext(() => new ViewChargeComponent());
    expect(charge.showAmortizationSchedule).toBe(expected);
  });

  describe('Refund Charge', () => {
    const paidCharge = { ...chargeData, amountPaid: 110, amountOutstanding: 0, paid: true };
    const allowRefund = (charge: object, loan: object, isWorkingCapital = false): boolean => {
      loanProductServiceStub.isWorkingCapital = isWorkingCapital;
      TestBed.inject(ActivatedRoute).data = of({ loansAccountCharge: charge, loanDetailsData: loan });
      return TestBed.runInInjectionContext(() => new ViewChargeComponent()).allowRefund;
    };
    const activeLoan = { id: 115, status: { value: 'Active', active: true } };

    it('is offered for a paid charge until all of it was refunded', () => {
      const refunded = {
        type: { chargeRefund: true },
        loanChargePaidByList: [{ chargeId: 3109, amount: -110 }]
      };

      expect(allowRefund(paidCharge, activeLoan)).toBe(true);
      expect(allowRefund(chargeData, activeLoan)).toBe(false);
      expect(allowRefund(paidCharge, { ...activeLoan, transactions: [refunded] })).toBe(false);
    });

    it('is offered on a closed loan, but not on a pending or working capital loan', () => {
      expect(allowRefund(paidCharge, { id: 115, status: { value: 'Closed', closedObligationsMet: true } })).toBe(true);
      expect(allowRefund(paidCharge, { id: 115, status: { value: 'Approved' } })).toBe(false);
      expect(allowRefund(paidCharge, activeLoan, true)).toBe(false);
    });
  });

  it('should not throw TypeError and should open confirmation dialog on waiveCharge', () => {
    const reloadSpy = jest.spyOn(component as any, 'reload').mockImplementation();

    expect(() => component.waiveCharge()).not.toThrow();

    expect(dialogStub.open).toHaveBeenCalledWith(ConfirmationDialogComponent, {
      data: {
        heading: 'Waive Charge',
        dialogContext: 'Are you sure you want to waive charge with id: 3109',
        type: 'Basic'
      }
    });

    expect(loansServiceStub.executeLoansAccountChargesCommand).toHaveBeenCalledWith('loans', 115, 'waive', {}, 3109);
    expect(reloadSpy).toHaveBeenCalled();
  });

  it('keeps the charge as it is and says so when maker-checker holds the waive', () => {
    const reloadSpy = jest.spyOn(component as any, 'reload').mockImplementation();
    loansServiceStub.executeLoansAccountChargesCommand.mockReturnValue(
      of({ commandId: 42, rollbackTransaction: true })
    );

    component.waiveCharge();

    expect(reloadSpy).not.toHaveBeenCalled();
    expect(alertStub.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
  });
});

describe('ViewChargeComponent edit', () => {
  /**
   * Opens Edit on a loan charge, changes only the due date and confirms.
   * @param charge Fields of the loan charge that matter for its amount.
   * @returns The amount shown in the dialog and the data sent to the server.
   */
  function editDueDate(charge: Record<string, unknown>) {
    let amountShown: unknown;
    const editLoansAccountCharge = jest.fn((_path: string, _loanId: number, _data: unknown, _chargeId: number) =>
      of({})
    );
    const open = jest.fn(
      (_dialog: unknown, config: { data: { formfields: { controlName: string; value: unknown }[] } }) => {
        amountShown = config.data.formfields.find((field) => field.controlName === 'amount').value;
        return { afterClosed: () => of({ data: { value: { amount: amountShown, dueDate: new Date(2027, 0, 20) } } }) };
      }
    );
    TestBed.configureTestingModule({
      providers: [
        ViewChargeComponent,
        { provide: MatDialog, useValue: { open } },
        { provide: LoansService, useValue: { editLoansAccountCharge } },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: LoanProductService, useValue: { isWorkingCapital: false, loanAccountPath: 'loans' } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: Dates, useValue: { parseDate: () => new Date(2027, 0, 15), formatDate: () => '20 January 2027' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountCharge: { id: 7, loanId: 115, chargeTimeType: { waived: false }, ...charge },
              loanDetailsData: { id: 115 }
            })
          }
        }
      ]
    });
    const component = TestBed.inject(ViewChargeComponent);
    jest.spyOn(component as any, 'reload').mockImplementation();

    component.editCharge();

    return { amountShown, sent: editLoansAccountCharge.mock.calls[0][2] };
  }

  it.each([
    { amount: 50, amountOrPercentage: 10 },
    { amount: 61.25, amountOrPercentage: 12.25 },
    { amount: 0, amountOrPercentage: 0 }
  ])(
    'keeps the per-installment fee of $amountOrPercentage when only the date changes',
    ({ amount, amountOrPercentage }) => {
      const { amountShown, sent } = editDueDate({
        amount,
        amountOrPercentage,
        chargeTimeType: { id: 8 },
        chargeCalculationType: { code: 'chargeCalculationType.flat' }
      });
      expect(amountShown).toBe(amountOrPercentage);
      expect(sent).toEqual({
        amount: amountOrPercentage,
        dueDate: '20 January 2027',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
    }
  );

  it('shows and sends the percentage of a percentage charge, not the calculated fee', () => {
    const { amountShown, sent } = editDueDate({
      amount: 150,
      amountOrPercentage: 3,
      chargeCalculationType: { id: 2, code: 'chargeCalculationType.percent.of.amount', value: '% Amount' }
    });

    expect(amountShown).toBe(3);
    expect(sent).toEqual({ amount: 3, dueDate: '20 January 2027', dateFormat: 'dd MMMM yyyy', locale: 'en' });
  });

  it('shows and sends the amount of a flat charge', () => {
    const { amountShown, sent } = editDueDate({
      amount: 110,
      amountOrPercentage: 110,
      chargeCalculationType: { id: 1, code: 'chargeCalculationType.flat', value: 'Flat' }
    });

    expect(amountShown).toBe(110);
    expect(sent).toEqual({ amount: 110, dueDate: '20 January 2027', dateFormat: 'dd MMMM yyyy', locale: 'en' });
  });
});

describe('ViewChargeComponent template', () => {
  /**
   * Renders the charge details with the UI language set to Spanish.
   * @param penalty Whether the loan charge is a penalty.
   */
  async function renderInSpanish(penalty: boolean): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: LoansService, useValue: {} },
        { provide: LoanProductService, useValue: { isWorkingCapital: false, productType: { value: 'loan' } } },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loansAccountCharge: {
                id: 1,
                name: 'Late Fee',
                penalty,
                currency: { displayLabel: 'US Dollar ($)' },
                chargeTimeType: { value: 'Specified due date', waived: false },
                chargeCalculationType: { value: 'Flat' }
              },
              loanDetailsData: { id: 1, status: { value: 'Closed (obligations met)' } }
            })
          }
        }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        inputs: { Penalty: 'Multa', Fees: 'Comisiones' },
        catalogs: { 'Specified due date': 'Fecha de Vencimiento', Flat: 'Monto fijo' }
      }
    });
    translate.use('es');

    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  it('translates the fee type, payment due at and calculation type', async () => {
    const text = await renderInSpanish(false);

    expect(text).toContain('Comisiones');
    expect(text).toContain('Fecha de Vencimiento');
    expect(text).toContain('Monto fijo');
    expect(text).not.toContain('Specified due date');
  });

  it('translates the penalty type', async () => {
    expect(await renderInSpanish(true)).toContain('Multa');
  });
});
