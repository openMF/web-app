/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Chart } from 'chart.js';
import { EMPTY } from 'rxjs';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { LoanAccountDashboardComponent } from './loan-account-dashboard.component';

jest.mock('chart.js', () => {
  const Chart: any = jest.fn(() => ({ destroy: jest.fn() }));
  Chart.register = jest.fn();
  return { Chart, registerables: [] as any[] };
});

describe('LoanAccountDashboardComponent status chart', () => {
  /** Draws the status chart for a loan with this summary and gives back its slices by label */
  function statusChartFor(summary: any): Record<string, number> {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: {} },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key.replace('labels.inputs.', ''), onLangChange: EMPTY }
        },
        { provide: ThemingService, useValue: { theme: EMPTY } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoanAccountDashboardComponent());
    component.statusChartCanvas = { nativeElement: { getContext: () => ({}) } } as any;
    component.loanData = { principal: 1000, currency: { code: 'USD' }, summary };
    component.calculateMetrics();

    component.createStatusChart();

    const { labels, datasets } = (Chart as unknown as jest.Mock).mock.calls[0][1].data;
    return Object.fromEntries(
      labels.map((label: string, i: number) => [
        label,
        datasets[0].data[i]
      ])
    );
  }

  it('shows a written-off loan as written off, not as outstanding', () => {
    // Closed (written off) with nothing repaid
    const slices = statusChartFor({
      totalExpectedRepayment: 1005.44,
      totalRepayment: 0,
      totalWrittenOff: 1005.44,
      totalWaived: 0,
      totalOutstanding: 0,
      totalOverdue: 0
    });

    expect(slices).toEqual({ 'Total Repaid': 0, 'Over Due': 0, 'Outstanding Balance': 0, 'Written Off': 100 });
  });

  it('does not count a waived amount as outstanding', () => {
    const slices = statusChartFor({
      totalExpectedRepayment: 1000,
      totalRepayment: 900,
      totalWrittenOff: 0,
      totalWaived: 100,
      totalOutstanding: 0,
      totalOverdue: 0
    });

    expect(slices).toEqual({ 'Total Repaid': 90, 'Over Due': 0, 'Outstanding Balance': 0, Waived: 10 });
  });

  it('splits an active loan into repaid, overdue and the rest outstanding, as before', () => {
    const slices = statusChartFor({
      totalExpectedRepayment: 1000,
      totalRepayment: 400,
      totalWrittenOff: 0,
      totalWaived: 0,
      totalOutstanding: 600,
      totalOverdue: 100
    });

    expect(slices).toEqual({ 'Total Repaid': 40, 'Over Due': 10, 'Outstanding Balance': 50 });
  });

  it('keeps the full outstanding ring for a loan with no summary yet, as before', () => {
    const slices = statusChartFor(undefined);

    expect(slices).toEqual({ 'Total Repaid': 0, 'Over Due': 0, 'Outstanding Balance': 100 });
  });
});
