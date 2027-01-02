/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { MxIvaService } from 'app/loans/mx-iva/mx-iva.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { LoanSummaryBalanceComponentComponent } from './loan-summary-balance-component.component';

describe('LoanSummaryBalanceComponentComponent charge amortization totals', () => {
  let fixture: ComponentFixture<LoanSummaryBalanceComponentComponent>;
  const totals = {
    totalDeferredChargeIncome: 50,
    totalDeferredChargeIncomeRecognized: 40.22,
    totalDeferredChargeIncomeUnrecognized: 9.78
  };

  /** Amounts of the block, or `null` when it is not shown. */
  function amounts(
    summary: object,
    options: { workingCapital?: boolean; decimalPlaces?: number } = {}
  ): string[] | null {
    const isWorkingCapital = !!options.workingCapital;
    TestBed.configureTestingModule({
      imports: [
        LoanSummaryBalanceComponentComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: MxIvaService, useValue: { enabled: false } },
        { provide: LoanProductService, useValue: { isWorkingCapital, isLoanProduct: !isWorkingCapital } }
      ]
    });
    fixture = TestBed.createComponent(LoanSummaryBalanceComponentComponent);
    fixture.componentRef.setInput('summary', summary);
    fixture.componentRef.setInput('currency', {
      code: 'USD',
      name: 'US Dollar',
      decimalPlaces: options.decimalPlaces ?? 2
    });
    fixture.detectChanges();
    const block = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="charge-amortization-totals"]');
    return block && Array.from(block.querySelectorAll('.refund-value'), (value) => value.textContent.trim());
  }

  it('shows the total, recognized and deferred fee income', () => {
    expect(amounts(totals)).toEqual([
      '$50.00',
      '$40.22',
      '$9.78'
    ]);
  });

  it('uses the decimals of the currency', () => {
    expect(amounts(totals, { decimalPlaces: 3 })).toEqual([
      '$50.000',
      '$40.220',
      '$9.780'
    ]);
  });

  it('shows zero for a total the server left out', () => {
    expect(amounts({ totalDeferredChargeIncome: 50 })).toEqual([
      '$50.00',
      '$0.00',
      '$0.00'
    ]);
  });

  it.each([
    { name: 'a loan without amortized fees', summary: { totalDeferredChargeIncome: 0 }, workingCapital: false },
    { name: 'a server without the feature', summary: {}, workingCapital: false },
    { name: 'a Working Capital loan', summary: totals, workingCapital: true }
  ])('shows nothing for $name', ({ summary, workingCapital }) => {
    expect(amounts(summary, { workingCapital })).toBeNull();
  });
});
