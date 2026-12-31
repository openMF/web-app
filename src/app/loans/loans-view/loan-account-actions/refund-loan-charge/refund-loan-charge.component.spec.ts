/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { LoansService } from 'app/loans/loans.service';
import { OrganizationService } from 'app/organization/organization.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { RefundLoanChargeComponent } from './refund-loan-charge.component';

describe('RefundLoanChargeComponent', () => {
  const fee = { id: 12, name: 'Late fee', amountPaid: 50, chargeTimeType: { id: 2 } };
  const installmentFee = {
    id: 11,
    name: 'Service fee',
    amountPaid: 20,
    amountOrPercentage: 10,
    chargeTimeType: { id: 8 },
    chargeCalculationType: { id: 1 },
    installmentChargeData: [{ installmentNumber: 3, amount: 10, amountOutstanding: 10 }]
  };
  const loan = {
    status: { active: true },
    currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 },
    transactions: [
      { type: { chargeRefund: true }, loanChargePaidByList: [{ chargeId: 12, amount: -20 }] }
    ],
    repaymentSchedule: {
      periods: [
        1,
        2,
        3
      ].map((period) => ({ period, dueDate: [
          2026,
          10 + period,
          1
        ] }))
    }
  };

  let loansService: { submitLoanActionButton: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  let alertService: { alert: jest.Mock };
  let router: { navigate: jest.Mock };
  let fixture: ComponentFixture<RefundLoanChargeComponent>;
  let component: RefundLoanChargeComponent;

  const text = () => fixture.nativeElement.textContent as string;
  const submitButton = () => fixture.nativeElement.querySelector('button[color="primary"]') as HTMLButtonElement | null;

  function create(loansAccountCharge: object = fee, loanDetailsData: object = loan): void {
    const snapshot = { params: { loanId: '17' }, data: { loansAccountCharge, loanDetailsData } };
    TestBed.configureTestingModule({
      imports: [
        RefundLoanChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { snapshot, pathFromRoot: [] } },
        { provide: Router, useValue: router },
        { provide: LoansService, useValue: loansService },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: OrganizationService, useValue: { getPaymentTypes: () => of([{ id: 3, name: 'Cash' }]) } },
        { provide: LoanProductService, useValue: { productType: { value: 'loan' } } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 28),
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'de' },
            decimals: '2'
          }
        }
      ]
    });
    fixture = TestBed.createComponent(RefundLoanChargeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    loansService = { submitLoanActionButton: jest.fn(() => of({ resourceId: 306 })) };
    pendingApproval = { handle: jest.fn(() => false) };
    alertService = { alert: jest.fn() };
    router = { navigate: jest.fn() };
  });

  it('offers what was paid less earlier refunds, and refuses more', () => {
    create();

    expect(component.amountControl.value).toBe(30);
    expect(text()).toContain('$50.00');
    expect(text()).toContain('$20.00');

    component.amountControl.setValue(30.01);
    expect(component.form.invalid).toBe(true);
    component.amountControl.setValue(0);
    expect(component.form.invalid).toBe(true);
    component.amountControl.setValue('2.5');
    expect(component.form.valid).toBe(true);
  });

  it('sends the refund as a number and only with the fields that were filled in', () => {
    create();
    component.form.patchValue({ transactionAmount: '2.5', note: '  charged twice ' });

    component.submit();

    expect(loansService.submitLoanActionButton).toHaveBeenCalledWith(
      '17',
      { loanChargeId: 12, transactionAmount: 2.5, note: 'charged twice', locale: 'de' },
      'chargeRefund',
      expect.any(String)
    );
    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Success' }));
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '17',
        'transactions'
      ],
      expect.anything()
    );
  });

  it('needs an installment for an installment fee and limits the amount to it', () => {
    create(installmentFee);

    expect(component.options.installments?.map((row) => row.installmentNumber)).toEqual([
      1,
      2
    ]);
    expect(submitButton()?.disabled).toBe(true);

    component.form.controls.installment.setValue(component.options.installments[1]);
    expect(component.amountControl.value).toBe(10);
    component.amountControl.setValue(11);
    expect(component.form.invalid).toBe(true);

    component.amountControl.setValue(4);
    component.submit();
    expect(loansService.submitLoanActionButton.mock.calls[0][1]).toEqual({
      loanChargeId: 11,
      installmentNumber: 2,
      transactionAmount: 4,
      locale: 'de'
    });
  });

  it('says so when nothing can be refunded', () => {
    create({ ...fee, amountPaid: 20 });

    expect(text()).toContain('labels.text.Nothing can be refunded on this charge');
    expect(submitButton()).toBeNull();
  });

  it('refunds nothing on a loan whose status does not allow it', () => {
    create(fee, { ...loan, status: { active: false } });

    expect(component.canRefund).toBe(false);
  });

  it('does not report success when maker-checker holds the refund', () => {
    pendingApproval.handle.mockReturnValue(true);
    create();

    component.submit();

    expect(alertService.alert).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalled();
  });

  it('sends one request while the first is still running', () => {
    loansService.submitLoanActionButton.mockReturnValue(new Subject());
    create();

    component.submit();
    component.submit();

    expect(loansService.submitLoanActionButton).toHaveBeenCalledTimes(1);
  });

  it('reuses the key for the same refund after a lost answer, and not after a refusal', () => {
    const keyOf = (call: number) => loansService.submitLoanActionButton.mock.calls[call][3];
    const failWith = (status: number) =>
      loansService.submitLoanActionButton.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));
    create();

    failWith(504);
    component.submit();
    failWith(403);
    component.submit();
    component.submit();

    expect(keyOf(1)).toBe(keyOf(0));
    expect(keyOf(2)).not.toBe(keyOf(1));
  });
});
