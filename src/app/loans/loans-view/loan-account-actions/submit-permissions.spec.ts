/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../../environments/environment';
import { ApproveLoanComponent } from './approve-loan/approve-loan.component';
import { DisburseComponent } from './disburse/disburse.component';
import { RejectLoanComponent } from './reject-loan/reject-loan.component';
import { UndoApprovalComponent } from './undo-approval/undo-approval.component';
import { UndoDisbursalComponent } from './undo-disbursal/undo-disbursal.component';

/**
 * Term loans and Working Capital loans share these pages, but the backend has a permission of its
 * own for each product. Submit must follow the product of the loan, or it is hidden from the users
 * the backend accepts and shown to those it refuses.
 */
describe('Submit permission of the shared loan action pages', () => {
  const rbacWasEnabled = environment.productionModeEnableRBAC;
  const businessDate = new Date(2027, 0, 4);
  const actionData = {
    currency: { code: 'USD', decimalPlaces: 2, displaySymbol: '$' },
    amount: 1000,
    approvalAmount: 1000,
    netDisbursalAmount: 1000,
    paymentTypeOptions: [] as unknown[]
  };

  function rendersSubmit(page: Type<unknown>, isWorkingCapital: boolean, permission: string): boolean {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        page,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        DecimalPipe,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { loanId: '1' } },
            data: of({ actionButtonData: actionData }),
            pathFromRoot: []
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: LoansService,
          useValue: {
            getLoanDelinquencyDataForTemplate: () => of({}),
            isDownPaymentEnabled: () => of(false),
            getLoanAccountResource: () => of({ repaymentSchedule: { periods: [] } }),
            getPostDatedChecks: () => of([])
          }
        },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: !isWorkingCapital,
            isWorkingCapital,
            productType: { value: isWorkingCapital ? 'working-capital' : 'loan' }
          }
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate,
            maxFutureDate: businessDate,
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: () => businessDate,
            formatDate: () => '04 January 2027',
            angularToMomentFormat: (format: string) => format,
            getMomentLocale: () => 'en'
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [permission] }) } }
      ]
    });
    const fixture = TestBed.createComponent(page);
    (fixture.componentInstance as { dataObject: unknown }).dataObject = actionData;
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button[color="primary"]') !== null;
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  const pages: Record<string, Type<unknown>> = {
    APPROVE: ApproveLoanComponent,
    REJECT: RejectLoanComponent,
    DISBURSE: DisburseComponent,
    APPROVALUNDO: UndoApprovalComponent,
    DISBURSALUNDO: UndoDisbursalComponent
  };

  it.each(Object.entries(pages))('%s: follows the product of the loan', (action, page) => {
    expect(rendersSubmit(page, true, `${action}_WORKINGCAPITALLOAN`)).toBe(true);
    expect(rendersSubmit(page, true, `${action}_LOAN`)).toBe(false);
    expect(rendersSubmit(page, false, `${action}_LOAN`)).toBe(true);
    expect(rendersSubmit(page, false, `${action}_WORKINGCAPITALLOAN`)).toBe(false);
  });
});
