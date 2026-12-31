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
import { of, Subject } from 'rxjs';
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

  it('turns Submit off when a row is edited or deleted after Validate', () => {
    const component = createComponent({}, false);

    component.onInstallmentEdited({ dueDate: '01 April 2026', principal: 300 });
    expect(component.wasValidated).toBe(false);

    component.wasValidated = true;
    component.onInstallmentDeleteToggled({ dueDate: '01 May 2026', deleted: true });
    expect(component.wasValidated).toBe(false);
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

    it('keys the change by the unmodified due date after a row edit moved it, and keeps the new date', () => {
      const component = loadSchedule(1, 1);
      (TestBed.inject(Dates) as any).formatDate = (date: number[]) => date.join('-');
      // What the row edit leaves behind when it moves period 1 from 1 to 5 November.
      const period = component.repaymentScheduleDetails.periods[0] as EditablePeriod;
      period.originalDueDate = '2026-11-1';
      period.originalPrincipalDue = 500;
      period.originalTotalDueForPeriod = 520;
      period.originalDueDateValue = [
        2026,
        11,
        1
      ];
      period.dueDate = [
        2026,
        11,
        5
      ];
      component.onInstallmentEdited({ dueDate: '2026-11-1', modifiedDueDate: '2026-11-5' });

      component.applyPattern();

      expect(component.repaymentScheduleChanges).toEqual({
        '2026-11-1': { dueDate: '2026-11-1', principal: 300, modifiedDueDate: '2026-11-5' }
      });
    });

    it('drops the change when Pattern puts the old principal back', () => {
      const component = loadSchedule(1, 1);
      component.applyPattern();
      (TestBed.inject(MatDialog) as any).open = () => ({
        afterClosed: () => of({ data: { value: { fromPeriod: 1, toPeriod: 1, amount: 500 } } })
      });

      component.applyPattern();

      expect(component.repaymentScheduleChanges).toEqual({});
      expect((component.repaymentScheduleDetails.periods[0] as EditablePeriod).principalChanged).toBe(false);
      expect(component.wasChanged).toBe(false);
    });

    it('turns Submit off until the next Validate', () => {
      const component = loadSchedule(1, 1);
      component.wasValidated = true;

      component.applyPattern();

      expect(component.wasValidated).toBe(false);
    });

    it('loads the schedule once when Pattern puts the old principal back on several rows', () => {
      const component = loadSchedule(1, 1);
      (TestBed.inject(MatDialog) as any).open = () => ({
        afterClosed: () => of({ data: { value: { fromPeriod: 1, toPeriod: 2, amount: 500 } } })
      });
      const loads = loansServiceStub.getLoanAccountResource.mock.calls.length;

      component.applyPattern();

      expect(component.repaymentScheduleChanges).toEqual({});
      expect(component.wasChanged).toBe(false);
      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledTimes(loads + 1);
    });

    it('keeps Submit on when the Pattern range has no row', () => {
      const component = loadSchedule(1, 1);
      component.wasValidated = true;
      (TestBed.inject(MatDialog) as any).open = () => ({
        afterClosed: () => of({ data: { value: { fromPeriod: 3, toPeriod: 1, amount: 500 } } })
      });

      component.applyPattern();

      expect(component.wasValidated).toBe(true);
    });

    it('keeps the old values of an edited row through Validate', () => {
      const component = loadSchedule(1, 1);
      (TestBed.inject(Dates) as any).formatDate = (date: number[]) => date.join('-');
      component.applyPattern();
      // A row edit then moves period 1 to 5 November.
      const [
        moved,
        opened
      ] = component.repaymentScheduleDetails.periods as EditablePeriod[];
      moved.dueDate = [
        2026,
        11,
        5
      ];
      component.onInstallmentEdited({ dueDate: '2026-11-1', principal: 300, modifiedDueDate: '2026-11-5' });
      // Period 2 was opened in the row dialog but has no pending change.
      opened.originalDueDate = '2026-12-1';
      opened.originalPrincipalDue = 500;
      loansServiceStub.applyCommandLoanScheduleVariations.mockReturnValue(
        of({
          periods: [
            { period: 1, dueDate: [
                2026,
                11,
                5
              ], principalDue: 300, totalDueForPeriod: 320 },
            { period: 2, dueDate: [
                2026,
                12,
                1
              ], principalDue: 700, totalDueForPeriod: 710 }
          ]
        })
      );

      component.validate();

      const [
        first,
        second
      ] = component.repaymentScheduleDetails.periods as EditablePeriod[];
      expect(component.wasValidated).toBe(true);
      expect(first.principalDue).toBe(300);
      expect(first.originalPrincipalDue).toBe(500);
      expect(first.originalDueDate).toBe('2026-11-1');
      expect(first.principalChanged).toBe(true);
      expect(first.dueDateChanged).toBe(true);
      // A row without a pending change compares with the calculated values.
      expect(second.originalPrincipalDue).toBeUndefined();
      expect(second.originalDueDate).toBeUndefined();
    });

    it('compares a date-only change with the calculated principal after Validate', () => {
      const component = loadSchedule(1, 1);
      (TestBed.inject(Dates) as any).formatDate = (date: number[]) => date.join('-');
      const second = component.repaymentScheduleDetails.periods[1] as EditablePeriod;
      second.originalDueDate = '2026-12-1';
      second.originalPrincipalDue = 500;
      second.originalTotalDueForPeriod = 510;
      second.originalDueDateValue = [
        2026,
        12,
        1
      ];
      second.dueDate = [
        2026,
        12,
        5
      ];
      component.onInstallmentEdited({ dueDate: '2026-12-1', modifiedDueDate: '2026-12-5' });
      loansServiceStub.applyCommandLoanScheduleVariations.mockReturnValue(
        of({
          periods: [
            { period: 1, dueDate: [
                2026,
                11,
                1
              ], principalDue: 500, totalDueForPeriod: 520 },
            { period: 2, dueDate: [
                2026,
                12,
                5
              ], principalDue: 480, totalDueForPeriod: 495 }
          ]
        })
      );

      component.validate();

      const calculated = component.repaymentScheduleDetails.periods[1] as EditablePeriod;
      expect(calculated.originalDueDate).toBe('2026-12-1');
      expect(calculated.originalPrincipalDue).toBe(480);
      expect(calculated.originalTotalDueForPeriod).toBe(495);
      expect(calculated.originalDueDateValue).toEqual([
        2026,
        12,
        1
      ]);
      expect(calculated.principalChanged).toBe(false);
      expect(calculated.dueDateChanged).toBe(true);
    });

    it('shows the saved schedule again when the last change is undone after Validate', () => {
      const component = loadSchedule(1, 1);
      (TestBed.inject(Dates) as any).formatDate = (date: number[]) => date.join('-');
      component.applyPattern();
      loansServiceStub.applyCommandLoanScheduleVariations.mockReturnValue(
        of({
          periods: [
            { period: 1, dueDate: [
                2026,
                11,
                1
              ], principalDue: 300, totalDueForPeriod: 320 },
            { period: 2, dueDate: [
                2026,
                12,
                1
              ], principalDue: 700, totalDueForPeriod: 710 }
          ]
        })
      );
      component.validate();
      const saved = new Subject<object>();
      loansServiceStub.getLoanAccountResource.mockReturnValue(saved);
      (TestBed.inject(MatDialog) as any).open = () => ({
        afterClosed: () => of({ data: { value: { fromPeriod: 1, toPeriod: 1, amount: 500 } } })
      });

      component.applyPattern();
      saved.next({
        interestType: { id: 1 },
        amortizationType: { id: 1 },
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
      });

      expect(component.repaymentScheduleChanges).toEqual({});
      expect(component.wasChanged).toBe(false);
      expect(component.repaymentScheduleDetails.periods.map((period) => period.principalDue)).toEqual([
        500,
        500
      ]);
    });

    it('drops a Validate answer that comes back after a later change', () => {
      const component = loadSchedule(1, 1);
      (TestBed.inject(Dates) as any).formatDate = (date: number[]) => date.join('-');
      component.applyPattern();
      const answer = new Subject<object>();
      loansServiceStub.applyCommandLoanScheduleVariations.mockReturnValue(answer);
      component.validate();

      component.onInstallmentEdited({ dueDate: '2026-12-1', principal: 400 });
      answer.next({
        periods: [
          { period: 1, dueDate: [
              2026,
              11,
              1
            ], principalDue: 300, totalDueForPeriod: 320 },
          { period: 2, dueDate: [
              2026,
              12,
              1
            ], principalDue: 700, totalDueForPeriod: 710 }
        ]
      });

      expect(component.wasValidated).toBe(false);
      expect(component.repaymentScheduleDetails.periods[1].principalDue).toBe(500);
      expect(component.repaymentScheduleChanges['2026-12-1']).toEqual({ dueDate: '2026-12-1', principal: 400 });
    });
  });
});
