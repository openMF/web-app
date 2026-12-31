/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, isObservable, of, throwError } from 'rxjs';
import { SavingsService } from 'app/savings/savings.service';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { SavingsAccountDashboardComponent } from './savings-account-dashboard.component';

describe('SavingsAccountDashboardComponent', () => {
  let savingsService: { searchSavingsTransactions: jest.Mock };

  const dashboardFor = (summary: object, routeData: object = {}) => {
    savingsService = { searchSavingsTransactions: jest.fn(() => of({ total: 0, content: [] })) };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { parent: { data: isObservable(routeData) ? routeData : of(routeData) } }
        },
        { provide: TranslateService, useValue: { onLangChange: of() } },
        { provide: SavingsService, useValue: savingsService },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ThemingService, useValue: { theme: of() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new SavingsAccountDashboardComponent());
    component.savingsAccountData = { summary };
    component.calculateMetrics();
    return component;
  };

  it('shows nothing available when the whole balance is on hold', () => {
    const dashboard = dashboardFor({ accountBalance: 125, availableBalance: 0 });

    expect(dashboard.currentBalance).toBe(125);
    expect(dashboard.availableBalance).toBe(0);
  });

  it('shows the account balance as available when Fineract sends no available balance', () => {
    expect(dashboardFor({ accountBalance: 125 }).availableBalance).toBe(125);
  });

  describe('balance trend', () => {
    const account = { id: 7, summary: { accountBalance: 30 }, timeline: { activatedOnDate: [
          2026,
          1,
          1
        ] } };
    const latest = [
      { date: [
          2026,
          1,
          3
        ], runningBalance: 30 },
      { date: [
          2026,
          1,
          2
        ], runningBalance: 10 }
    ];

    it('loads only the latest transactions and draws them oldest first, from zero', () => {
      const dashboard = dashboardFor({}, { savingsAccountData: account });
      savingsService.searchSavingsTransactions.mockReturnValue(of({ total: 2, content: latest }));

      dashboard.ngOnInit();

      expect(savingsService.searchSavingsTransactions).toHaveBeenCalledWith(7, { pageIndex: 0, pageSize: 100 });
      expect(dashboard.balanceDates).toEqual([
        '1/1',
        '2/1',
        '3/1'
      ]);
      expect(dashboard.balanceValues).toEqual([
        0,
        10,
        30
      ]);
    });

    it('does not start at zero when older transactions are left out', () => {
      const dashboard = dashboardFor({}, { savingsAccountData: account });
      savingsService.searchSavingsTransactions.mockReturnValue(of({ total: 300, content: latest }));

      dashboard.ngOnInit();

      expect(dashboard.balanceValues).toEqual([
        10,
        30
      ]);
    });

    it('does not keep the trend of the previous account when the next one fails to load', () => {
      const data$ = new BehaviorSubject<object>({ savingsAccountData: account });
      const dashboard = dashboardFor({}, data$);
      savingsService.searchSavingsTransactions
        .mockReturnValueOnce(of({ total: 2, content: latest }))
        .mockReturnValueOnce(throwError(() => new Error('API error')));
      dashboard.ngOnInit();
      expect(dashboard.balanceValues).toEqual([
        0,
        10,
        30
      ]);

      data$.next({ savingsAccountData: { id: 8, summary: { accountBalance: 5 } } });

      expect(dashboard.currentBalance).toBe(5);
      expect(dashboard.balanceDates).toEqual([]);
      expect(dashboard.balanceValues).toEqual([]);
    });

    it('keeps the metrics when the transactions cannot be loaded, and can load them again', () => {
      const dashboard = dashboardFor({}, { savingsAccountData: account });
      savingsService.searchSavingsTransactions.mockReturnValueOnce(throwError(() => new Error('API error')));

      dashboard.ngOnInit();

      expect(dashboard.currentBalance).toBe(30);
      expect(dashboard.balanceValues).toEqual([]);
      expect(dashboard.trendStatus).toBe('failed');

      savingsService.searchSavingsTransactions.mockReturnValueOnce(of({ total: 2, content: latest }));
      dashboard.retryTrend();

      expect(dashboard.trendStatus).toBe('loaded');
      expect(dashboard.balanceValues).toEqual([
        0,
        10,
        30
      ]);
    });

    it('tells an account without transactions apart from a failed or running request', () => {
      const dashboard = dashboardFor({}, { savingsAccountData: account });
      const page$ = new Subject<object>();
      savingsService.searchSavingsTransactions.mockReturnValue(page$);

      dashboard.ngOnInit();
      expect(dashboard.trendStatus).toBe('loading');

      page$.next({ total: 0, content: [] });
      expect(dashboard.trendStatus).toBe('loaded');
      expect(dashboard.balanceValues).toEqual([]);
    });

    const deposit = { deposit: true };

    /** One transaction row as Fineract sends it, with the date written as yyyy-m-d. */
    const row = (date: string, transactionType: object, runningBalance: number, flags: object = {}) => ({
      date: date.split('-').map(Number),
      transactionType,
      runningBalance,
      reversed: false,
      ...flags
    });

    /** Draws the trend from the given rows, newest first as Fineract sends them. */
    const trendFor = (content: object[]) => {
      const dashboard = dashboardFor({}, { savingsAccountData: account });
      savingsService.searchSavingsTransactions.mockReturnValue(of({ total: content.length, content }));
      dashboard.ngOnInit();
      return dashboard;
    };

    it('leaves out a reversed deposit, which Fineract sends with a running balance of 0', () => {
      const dashboard = trendFor([
        row('2026-1-12', deposit, 0, { reversed: true }),
        row('2026-1-2', deposit, 1000)
      ]);

      expect(dashboard.balanceDates).toEqual([
        '1/1',
        '2/1'
      ]);
      expect(dashboard.balanceValues).toEqual([
        0,
        1000
      ]);
    });

    it('draws no line when every row is reversed', () => {
      const dashboard = trendFor([row('2026-1-2', deposit, 0, { reversed: true })]);

      expect(dashboard.balanceDates).toEqual([]);
      expect(dashboard.balanceValues).toEqual([]);
    });
  });
});
