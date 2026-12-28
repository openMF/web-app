/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { EditablePeriod } from 'app/loans/models/loan-account.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditRepaymentScheduleComponent } from './edit-repayment-schedule.component';

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

describe('EditRepaymentScheduleComponent', () => {
  let loansServiceStub: { getLoanAccountResource: jest.Mock; applyCommandLoanScheduleVariations: jest.Mock };
  let pendingApprovalStub: { handle: jest.Mock };

  /**
   * Builds the component with Recover Original Schedule confirmed and the given deleteVariations response.
   * @param response Response body of the deleteVariations command.
   * @param held What PendingApprovalService.handle reports for that response.
   */
  function createComponent(response: object, held: boolean): EditRepaymentScheduleComponent {
    loansServiceStub = {
      getLoanAccountResource: jest.fn(() => of({ repaymentSchedule: { periods: [] } })),
      applyCommandLoanScheduleVariations: jest.fn(() => of(response))
    };
    pendingApprovalStub = { handle: jest.fn(() => held) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } }, pathFromRoot: [] } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: LoanProductService, useValue: { isLoanProduct: true, isWorkingCapital: false } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: PendingApprovalService, useValue: pendingApprovalStub },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ confirm: true }) }) } },
        { provide: Dates, useValue: { formatDate: () => '17 October 2026' } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditRepaymentScheduleComponent());
    component.wasChanged = true;
    component.wasValidated = true;
    component.repaymentScheduleChanges = { '1': {} as any };
    component.deletedInstallments = { '2026-11-01': true };
    return component;
  }

  it('keeps the unsaved edits when maker-checker holds Recover Original Schedule', () => {
    const component = createComponent({ commandId: 7, rollbackTransaction: true }, true);

    component.reset();

    expect(loansServiceStub.applyCommandLoanScheduleVariations).toHaveBeenCalledWith('1', 'deleteVariations', {});
    expect(pendingApprovalStub.handle).toHaveBeenCalledWith({ commandId: 7, rollbackTransaction: true });
    expect(component.wasChanged).toBe(true);
    expect(component.wasValidated).toBe(true);
    expect(Object.keys(component.repaymentScheduleChanges)).toEqual(['1']);
    expect(component.deletedInstallments).toEqual({ '2026-11-01': true });
    // Only the schedule load from the constructor, no reload after the held command.
    expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledTimes(1);
  });

  it('clears the edits and reloads the schedule when Recover Original Schedule runs', () => {
    const component = createComponent({ loanId: 1, resourceId: 1 }, false);

    component.reset();

    expect(component.wasChanged).toBe(false);
    expect(component.wasValidated).toBe(false);
    expect(component.repaymentScheduleChanges).toEqual({});
    expect(component.deletedInstallments).toEqual({});
    expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledTimes(2);
  });

  it('keeps a row edit that only changes the principal', () => {
    const component = createComponent({}, false);
    component.repaymentScheduleChanges = {};

    component.onInstallmentEdited({ dueDate: '01 April 2026', principal: 300 });

    expect(component.repaymentScheduleChanges).toEqual({
      '01 April 2026': { dueDate: '01 April 2026', principal: 300 }
    });
    expect(component.wasChanged).toBe(true);
  });

  describe('Pattern', () => {
    /**
     * Loads a two-period schedule for a loan with the given interest and amortization type.
     * The Pattern dialog then answers period 1 to period 1 with the amount 300.
     */
    function loadSchedule(interestType: number, amortizationType: number): EditRepaymentScheduleComponent {
      const component = createComponent({}, false);
      loansServiceStub.getLoanAccountResource.mockReturnValue(
        of({
          interestType: { id: interestType },
          amortizationType: { id: amortizationType },
          repaymentSchedule: {
            periods: [
              { period: 1, dueDate: [
                  2026,
                  11,
                  1
                ], principalDue: 500, totalDueForPeriod: 520 },
              { period: 2, dueDate: [
                  2026,
                  12,
                  1
                ], principalDue: 500, totalDueForPeriod: 510 }
            ]
          }
        })
      );
      component.getRepaymentSchedule();
      component.repaymentScheduleChanges = {};
      component.deletedInstallments = {};
      component.wasChanged = false;
      (TestBed.inject(MatDialog) as any).open = () => ({
        afterClosed: () => of({ data: { value: { fromPeriod: 1, toPeriod: 1, amount: 300 } } })
      });
      return component;
    }

    it('sends the principal on a Flat loan', () => {
      const component = loadSchedule(1, 1);

      component.applyPattern();

      expect(component.editPrincipal).toBe(true);
      expect(component.repaymentScheduleChanges).toEqual({
        '17 October 2026': { dueDate: '17 October 2026', principal: 300 }
      });
      expect(component.repaymentScheduleDetails.periods[0].principalDue).toBe(300);
      expect(component.repaymentScheduleDetails.periods[0].totalDueForPeriod).toBe(520);
      expect(component.repaymentScheduleDetails.periods[1].principalDue).toBe(500);
    });

    it('sends the principal on a Declining Balance loan with Equal principal payments', () => {
      const component = loadSchedule(0, 0);

      component.applyPattern();

      expect(component.repaymentScheduleChanges).toEqual({
        '17 October 2026': { dueDate: '17 October 2026', principal: 300 }
      });
    });

    it('sends the installment amount on a Declining Balance loan with Equal installments', () => {
      const component = loadSchedule(0, 1);

      component.applyPattern();

      expect(component.editPrincipal).toBe(false);
      expect(component.repaymentScheduleChanges).toEqual({
        '17 October 2026': { dueDate: '17 October 2026', installmentAmount: 300 }
      });
      expect(component.repaymentScheduleDetails.periods[0].totalDueForPeriod).toBe(300);
    });

    it('keeps the old principal of the row, so a delete can put it back', () => {
      const component = loadSchedule(1, 1);

      component.applyPattern();

      const period = component.repaymentScheduleDetails.periods[0] as EditablePeriod;
      expect(period.originalPrincipalDue).toBe(500);
      expect(period.originalTotalDueForPeriod).toBe(520);
      expect(period.originalDueDate).toBe('17 October 2026');
    });

    it('leaves a row that is marked for deletion alone', () => {
      const component = loadSchedule(1, 1);
      (component.repaymentScheduleDetails.periods[0] as EditablePeriod).deleted = true;

      component.applyPattern();

      expect(component.repaymentScheduleChanges).toEqual({});
      expect(component.repaymentScheduleDetails.periods[0].principalDue).toBe(500);
    });
  });
});
