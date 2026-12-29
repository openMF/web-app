/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { LoansService } from 'app/loans/loans.service';
import { RepaymentSchedule } from 'app/loans/models/loan-account.model';
import { SettingsService } from 'app/settings/settings.service';
import { LoansAccountScheduleStepComponent } from './loans-account-schedule-step.component';

describe('LoansAccountScheduleStepComponent', () => {
  let fixture: ComponentFixture<LoansAccountScheduleStepComponent>;
  let component: LoansAccountScheduleStepComponent;
  let requests: Subject<RepaymentSchedule>[];
  let sent: Record<string, unknown>[];
  const OLD = { totalInterestCharged: 12 } as unknown as RepaymentSchedule;
  const NEW = { totalInterestCharged: 20 } as unknown as RepaymentSchedule;

  beforeEach(() => {
    requests = [];
    sent = [];
    TestBed.configureTestingModule({
      imports: [LoansAccountScheduleStepComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } } } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        {
          provide: LoansService,
          useValue: {
            buildLoanRequestPayload: (loansAccount: Record<string, unknown>) => ({ ...loansAccount }),
            calculateLoanSchedule: (payload: Record<string, unknown>) => {
              sent.push(payload);
              const request = new Subject<RepaymentSchedule>();
              requests.push(request);
              return request;
            }
          }
        }
      ]
    }).overrideComponent(LoansAccountScheduleStepComponent, { set: { template: '', imports: [] } });
    fixture = TestBed.createComponent(LoansAccountScheduleStepComponent);
    component = fixture.componentInstance;
    component.loansAccountProductTemplate = {};
  });

  it('ignores the answer to an older calculation', () => {
    component.showRepaymentInfo();
    component.showRepaymentInfo();
    requests[1].next(NEW);
    requests[0].next(OLD);

    expect(component.repaymentScheduleDetails).toBe(NEW);
  });

  it('ignores an answer that arrives after the step is closed', () => {
    component.showRepaymentInfo();
    fixture.destroy();
    requests[0].next(OLD);

    expect(component.repaymentScheduleDetails).toBeNull();
  });

  describe('due date in shorter months', () => {
    const loan = { repaymentFrequencyType: 2, monthEndDueDateStrategy: 'FIRST_DAY_OF_NEXT_MONTH' };

    it('is left out of the calculation, which refuses it', () => {
      component.loansAccount = loan;
      component.showRepaymentInfo();

      expect(sent).toEqual([{ repaymentFrequencyType: 2 }]);
    });

    it('is mentioned only when the loan does not follow its product', () => {
      component.loansAccount = loan;
      expect(component.overriddenMonthEndDueDateLabel).toBe('First day of next month');

      component.loansAccountProductTemplate = {
        product: { monthEndDueDateStrategy: { id: 'FIRST_DAY_OF_NEXT_MONTH' } }
      };
      expect(component.overriddenMonthEndDueDateLabel).toBeNull();

      component.loansAccount = { ...loan, monthEndDueDateStrategy: 'LAST_DAY_OF_MONTH' };
      expect(component.overriddenMonthEndDueDateLabel).toBe('Last day of month');
    });

    it('is not mentioned when the loan has no choice', () => {
      component.loansAccount = { repaymentFrequencyType: 2 };
      expect(component.overriddenMonthEndDueDateLabel).toBeNull();
    });
  });
});
