/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RepaymentScheduleTabComponent } from '../repayment-schedule-tab.component';
import { LoanDisbursements, LoanStatusFlags } from './schedule';
import { ScheduleOverviewComponent } from './schedule-overview.component';

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

describe('ScheduleOverviewComponent', () => {
  let fixture: ComponentFixture<ScheduleOverviewComponent>;
  let data: BehaviorSubject<unknown>;

  function period(number: number, dueDate: number[], isPaid = false) {
    return {
      period: number,
      dueDate,
      complete: isPaid,
      obligationsMetOnDate: isPaid ? dueDate : undefined,
      principalLoanBalanceOutstanding: 0,
      totalDueForPeriod: 100,
      totalPaidForPeriod: isPaid ? 100 : 0,
      totalOutstandingForPeriod: isPaid ? 0 : 100
    };
  }

  function loan(periods: unknown[], status: LoanStatusFlags = { active: true }, disbursements: LoanDisbursements = {}) {
    return { loanDetailsData: { repaymentSchedule: { periods }, currency: { code: 'USD' }, status, ...disbursements } };
  }

  const disbursement = { dueDate: [
      2026,
      9,
      5
    ], principalDisbursed: 400, totalDueForPeriod: 0, totalPaidForPeriod: 0 };
  const periods = [
    disbursement,
    period(
      1,
      [
        2026,
        10,
        5
      ],
      true
    ),
    period(
      2,
      [
        2026,
        11,
        5
      ]
    ),
    period(
      3,
      [
        2026,
        12,
        5
      ]
    ),
    period(
      4,
      [
        2027,
        1,
        5
      ]
    )
  ];

  function render(routeData: unknown): void {
    data = new BehaviorSubject(routeData);
    TestBed.configureTestingModule({
      imports: [
        ScheduleOverviewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { parent: { data } } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 30),
            dateFormat: 'dd MMMM yyyy',
            decimals: '2',
            language: { code: 'en' }
          }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: ([
              year,
              month,
              day
            ]: number[]) => new Date(year, month - 1, day),
            angularToMomentFormat: () => 'YYYY-MM-DD',
            getMomentLocale: () => 'en'
          }
        },
        { provide: MatDialog, useValue: {} }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ScheduleOverviewComponent);
    fixture.detectChanges();
  }

  const all = (selector: string) => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(selector));
  const numbers = () => all('tr[data-row]').map((row) => row.getAttribute('data-row'));
  const panel = () => fixture.nativeElement.querySelector('mifosx-installment-panel');

  function click(element: HTMLElement): void {
    element.click();
    fixture.detectChanges();
  }

  it('shows what is overdue and offers only filters that match something', () => {
    render(loan(periods));
    expect(all('.figure-overdue')[0].textContent).toContain('200.00');
    expect(
      fixture.componentInstance.filters().map(({ value, count }) => [
        value,
        count
      ])
    ).toEqual([
      [
        'ALL',
        4
      ],
      [
        'OVERDUE',
        2
      ],
      [
        'UPCOMING',
        1
      ],
      [
        'PAID',
        1
      ]
    ]);
    expect(numbers()).toEqual([
      '1',
      '2',
      '3',
      '4'
    ]);
  });

  it('has no overdue amount on a closed loan', () => {
    render(loan(periods, { active: false, closed: true }));
    expect(all('.figure-overdue')).toEqual([]);
    expect(fixture.componentInstance.today()).toBeNull();
  });

  it('still shows what is overdue while the client is transferred to another office', () => {
    render(loan(periods, { id: 303, active: false, closed: false }));
    expect(all('.figure-overdue')[0].textContent).toContain('200.00');
    expect(fixture.componentInstance.summary().next?.number).toBe(4);
    expect(fixture.componentInstance.today()).not.toBeNull();
  });

  it('calls a disbursement expected until the loan is disbursed', () => {
    render(loan(periods, { waitingForDisbursal: true }));
    const text = () => all('.table-card')[0].textContent;
    expect(text()).toContain('creditReview.expectedDisbursement');
    data.next(loan(periods, { active: true }, { timeline: { actualDisbursementDate: disbursement.dueDate } }));
    fixture.detectChanges();
    expect(text()).toContain('labels.inputs.Disbursed Amount');
    expect(text()).not.toContain('creditReview.expectedDisbursement');
  });

  it('opens and closes an installment from its row', () => {
    render(loan(periods));
    click(all('tr[data-row="2"]')[0]);
    expect(panel()).not.toBeNull();
    expect(fixture.componentInstance.selected()?.number).toBe(2);
    click(all('tr[data-row="2"]')[0]);
    expect(panel()).toBeNull();
  });

  it('lists the overdue installments and opens the oldest from the overdue figure', () => {
    render(loan(periods));
    click(all('.figure-overdue')[0]);
    expect(numbers()).toEqual([
      '2',
      '3'
    ]);
    expect(fixture.componentInstance.selected()?.number).toBe(2);
  });

  it('leaves a filter that hides the installment picked in the chart', () => {
    render(loan(periods));
    click(all('.figure-overdue')[0]);
    click(all('[data-installment="4"]')[0]);
    expect(fixture.componentInstance.activeFilter()).toBe('ALL');
    expect(numbers()).toContain('4');
    expect(fixture.componentInstance.selected()?.number).toBe(4);
  });

  it('steps through the installments', () => {
    render(loan(periods));
    fixture.componentInstance.showInstallment(1);
    fixture.componentInstance.step(-1);
    expect(fixture.componentInstance.selected()?.number).toBe(1);
    fixture.componentInstance.step(1);
    expect(fixture.componentInstance.selected()?.number).toBe(2);
  });

  it('falls back to all installments when a repayment settles the filtered ones', () => {
    render(loan(periods));
    fixture.componentInstance.filter.set('OVERDUE');
    data.next(
      loan([
        period(
          1,
          [
            2026,
            10,
            5
          ],
          true
        ),
        period(
          2,
          [
            2027,
            1,
            5
          ]
        )
      ])
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.activeFilter()).toBe('ALL');
    expect(numbers()).toEqual([
      '1',
      '2'
    ]);
  });

  it('makes the PDF from the full table, also while the summary is shown', () => {
    render(loan(periods));
    const exportToPDF = jest.spyOn(RepaymentScheduleTabComponent.prototype, 'exportToPDF').mockImplementation();
    expect(all('table#repaymentSchedule').length).toBe(1);
    fixture.componentInstance.exportToPDF();
    expect(exportToPDF).toHaveBeenCalled();
  });

  it('says so when there is no schedule', () => {
    render({ loanDetailsData: { currency: { code: 'USD' } } });
    expect(all('.empty').length).toBe(1);
    expect(all('table')).toEqual([]);
  });
});
