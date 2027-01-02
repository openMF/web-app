/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ErrorHandlerService } from 'app/core/error-handler/error-handler.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { WorkingCapitalRecoveryPaymentComponent } from './recovery-payment.component';

describe('WorkingCapitalRecoveryPaymentComponent - RBAC permission guard', () => {
  const businessDate = new Date(2026, 0, 10);
  const template = {
    expectedAmount: 100,
    currency: { code: 'USD', displaySymbol: '$' },
    paymentTypeOptions: [{ id: 1, name: 'Money Transfer' }]
  };

  let rbacWasEnabled: boolean;

  beforeEach(() => {
    rbacWasEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  it.each([
    { permissions: ['RECOVERYPAYMENT_WORKINGCAPITALLOAN'], visible: true },
    { permissions: ['REPAYMENT_LOAN'], visible: false },
    { permissions: ['RECOVERYPAYMENT_LOAN'], visible: false }
  ])('renders Submit=$visible when permissions=$permissions', async ({ permissions, visible }) => {
    await TestBed.configureTestingModule({
      imports: [
        WorkingCapitalRecoveryPaymentComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { loanId: '1' } },
            pathFromRoot: []
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: { applyWorkingCapitalLoanActionCommand: jest.fn(() => of({})) } },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: false,
            isWorkingCapital: true,
            loanAccountPath: 'working-capital-loans',
            productType: { value: 'workingCapital' }
          }
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate,
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' },
            decimals: 2
          }
        },
        {
          provide: Dates,
          useValue: {
            formatDate: (date: Date) =>
              date instanceof Date ? `${date.getDate()} January ${date.getFullYear()}` : String(date)
          }
        },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: ErrorHandlerService, useValue: { handleError: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(WorkingCapitalRecoveryPaymentComponent);
    fixture.componentInstance.dataObject = template;
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button[color="primary"]') !== null).toBe(visible);
  });
});
