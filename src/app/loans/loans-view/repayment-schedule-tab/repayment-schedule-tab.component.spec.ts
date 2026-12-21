/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDownload } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { RepaymentSchedule, RepaymentSchedulePeriod } from 'app/loans/models/loan-account.model';
import { LoansService } from 'app/loans/loans.service';
import { LoanScheduleVatBreakdown, LoanScheduleVatPeriod } from 'app/loans/models/loan-schedule-vat.model';
import { SettingsService } from 'app/settings/settings.service';
import { RepaymentScheduleTabComponent } from './repayment-schedule-tab.component';

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

const installment: RepaymentSchedulePeriod = {
  period: 1,
  dueDate: [
    2026,
    12,
    29
  ],
  principalDue: 625,
  principalLoanBalanceOutstanding: 625,
  interestOriginalDue: 0,
  feeChargesDue: 0,
  penaltyChargesDue: 0,
  feeChargesPaid: 0,
  feeChargesOutstanding: 0,
  totalOriginalDueForPeriod: 625,
  totalDueForPeriod: 625,
  totalPaidForPeriod: 0,
  totalOutstandingForPeriod: 625,
  totalActualCostOfLoanForPeriod: 0,
  totalCredits: 0
};

const schedule: RepaymentSchedule = {
  currency: { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 },
  loanTermInDays: 31,
  totalPrincipalDisbursed: 625,
  totalPrincipalExpected: 625,
  totalPrincipalPaid: 0,
  totalInterestCharged: 0,
  totalFeeChargesCharged: 0,
  totalPenaltyChargesCharged: 0,
  totalWaived: 0,
  totalWrittenOff: 0,
  totalRepaymentExpected: 625,
  totalRepayment: 0,
  totalPaidInAdvance: 0,
  totalPaidLate: 0,
  totalOutstanding: 625,
  totalCredits: 0,
  periods: [installment]
};

describe('RepaymentScheduleTabComponent', () => {
  let fixture: ComponentFixture<RepaymentScheduleTabComponent>;
  let loan: BehaviorSubject<{ loanDetailsData?: { id?: number; repaymentSchedule: RepaymentSchedule } }>;
  let vatRequest: jest.Mock<Observable<LoanScheduleVatBreakdown>>;

  beforeEach(async () => {
    loan = new BehaviorSubject({ loanDetailsData: { repaymentSchedule: schedule } });
    vatRequest = jest.fn(() => of(null));
    await TestBed.configureTestingModule({
      imports: [
        RepaymentScheduleTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNoopAnimations(),
        { provide: LoansService, useValue: { getRepaymentScheduleVat: vatRequest } },
        { provide: ActivatedRoute, useValue: { parent: { data: loan } } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 21),
            dateFormat: 'yyyy-MM-dd',
            language: { code: 'en' },
            decimals: 2
          }
        },
        {
          provide: MatDialog,
          useValue: {
            open: () => ({
              afterClosed: () =>
                of({
                  data: { value: { installmentAmount: 650, dueDate: new Date(2026, 11, 30) } }
                })
            })
          }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDownload);
    jest.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({ code: 'en' }));
    fixture = TestBed.createComponent(RepaymentScheduleTabComponent);
  });

  afterEach(() => jest.mocked(localStorage.getItem).mockReset());

  it('aligns grouped headings, rows and totals with or without waived amounts', () => {
    fixture.detectChanges();
    const table: HTMLTableElement = fixture.nativeElement.querySelector('#repaymentSchedule');
    const verifyColumns = (columnCount: number) => {
      expect(Array.from(table.tHead.rows[0].cells).reduce((span, cell) => span + cell.colSpan, 0)).toBe(columnCount);
      expect(Array.from(table.tHead.rows[1].cells).reduce((span, cell) => span + cell.colSpan, 0)).toBe(columnCount);
      expect(table.tHead.rows[2].cells).toHaveLength(6);
      expect(table.tBodies[0].rows[0].cells).toHaveLength(columnCount);
      expect(table.tFoot.rows[0].cells).toHaveLength(columnCount);
    };
    verifyColumns(18);
    loan.next({ loanDetailsData: { repaymentSchedule: { ...schedule, totalWaived: 5 } } });
    fixture.detectChanges();
    verifyColumns(19);
    expect(table.querySelector('tfoot .mat-column-waived').textContent.trim()).toBe('5.00');
  });

  it('uses the explicit preview and updates it when its input schedule changes', () => {
    const preview = { ...schedule, totalRepaymentExpected: 800, periods: [{ ...installment, totalDueForPeriod: 800 }] };
    fixture.componentRef.setInput('repaymentScheduleDetails', preview);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('tbody .mat-column-due').textContent.trim()).toBe('800.00');
    expect(root.querySelector('tbody .mat-column-lateInterest .breakdown-marker').textContent).toBe('—');
    expect(root.querySelector('tbody .mat-column-interestVat .breakdown-marker').textContent).toBe('…');

    fixture.componentRef.setInput('repaymentScheduleDetails', schedule);
    fixture.detectChanges();
    expect(root.querySelector('tbody .mat-column-due').textContent.trim()).toBe('625.00');
  });

  it('cancels the older request and withholds VAT for a different financial state of the same loan', () => {
    const first = new Subject<LoanScheduleVatBreakdown>();
    const second = new Subject<LoanScheduleVatBreakdown>();
    vatRequest.mockReturnValueOnce(first).mockReturnValueOnce(second);
    loan.next({ loanDetailsData: { id: 10, repaymentSchedule: schedule } });
    fixture.detectChanges();
    expect(first.observed).toBe(true);
    const changed = {
      ...installment,
      interestOriginalDue: 50,
      feeChargesDue: 15,
      penaltyChargesDue: 10,
      totalOriginalDueForPeriod: 700,
      totalDueForPeriod: 700
    };
    loan.next({ loanDetailsData: { id: 20, repaymentSchedule: { ...schedule, periods: [changed] } } });
    expect(first.observed).toBe(false);

    const notApplicable = { status: 'NOT_APPLICABLE' } as const;
    const matchingVat: LoanScheduleVatPeriod = {
      installment: 1,
      dueDate: '2026-12-29',
      completed: false,
      principal: '625.00',
      nativeTotalDue: '700.00',
      ordinaryInterest: { status: 'PROJECTED', amount: '50.00', vat: '8.00' },
      fees: { status: 'RECORDED', amount: '12.00', vat: '3.00' },
      lateInterest: notApplicable,
      otherPenalties: { status: 'RECORDED', amount: '8.00', vat: '2.00' }
    };
    const response: LoanScheduleVatBreakdown = {
      loanId: 20,
      currencyCode: 'MXN',
      dataAvailability: 'COMPLETE',
      periods: [matchingVat],
      totals: { ordinaryInterest: matchingVat.ordinaryInterest, outsideInstallments: notApplicable }
    };
    second.next(response);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('tbody .mat-column-interestVat').textContent).toContain('8.00');
    expect(root.querySelector('tfoot .mat-column-interestVat').textContent).toContain('8.00');

    for (const changedVat of [
      { ...matchingVat, dueDate: '2026-12-28' },
      { ...matchingVat, nativeTotalDue: '710.00', fees: { ...matchingVat.fees, amount: '22.00' } },
      // An increase in fees and a matching decrease in penalties can leave total due unchanged.
      { ...matchingVat, fees: { ...matchingVat.fees, amount: '22.00' }, otherPenalties: notApplicable }
    ]) {
      second.next({ ...response, periods: [changedVat] });
      fixture.detectChanges();
      expect(root.querySelector('tbody .mat-column-due').textContent.trim()).toBe('700.00');
      expect(root.querySelector('tbody .mat-column-interestVat .breakdown-marker').textContent).toBe('…');
      expect(root.querySelector('tfoot .mat-column-interestVat .breakdown-marker').textContent).toBe('…');
    }
  });

  it('keeps the editor columns and the original due-date identity for edit, delete and restore', () => {
    const editable = { ...installment };
    fixture.componentRef.setInput('repaymentScheduleDetails', { ...schedule, periods: [editable] });
    fixture.componentRef.setInput('forEditing', true);
    const component = fixture.componentInstance;
    const edits = jest.fn();
    const removals = jest.fn();
    component.editPeriod.subscribe(edits);
    component.deletePeriod.subscribe(removals);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#repaymentScheduleEdit .mat-column-actions')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.mat-column-interestVat')).toBeNull();
    component.editInstallment(editable);
    expect(edits).toHaveBeenCalledWith({
      dueDate: '2026-12-29',
      installmentAmount: 650,
      modifiedDueDate: '2026-12-30'
    });
    component.toggleDeleteInstallment(editable);
    expect(editable.totalDueForPeriod).toBe(625);
    expect(removals).toHaveBeenLastCalledWith({ dueDate: '2026-12-29', deleted: true });
    component.toggleDeleteInstallment(editable);
    expect(removals).toHaveBeenLastCalledWith({ dueDate: '2026-12-29', deleted: false });
  });
});
