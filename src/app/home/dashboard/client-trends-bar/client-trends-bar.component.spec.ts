/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockUpdate = jest.fn();
const mockDestroy = jest.fn();
const mockChartConstructor = jest.fn().mockImplementation((_id: unknown, config: any) => ({
  data: config.data,
  options: config.options,
  update: mockUpdate,
  destroy: mockDestroy
}));
(mockChartConstructor as any).register = jest.fn();

jest.mock('chart.js', () => ({
  Chart: mockChartConstructor,
  registerables: [] as unknown[]
}));

import { Dates } from 'app/core/utils/dates';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { HomeService } from '../../home.service';
import { ClientTrendsBarComponent } from './client-trends-bar.component';

describe('ClientTrendsBarComponent', () => {
  let theme$: BehaviorSubject<string>;
  let homeService: {
    getClientTrendsByDay: jest.Mock;
    getLoanTrendsByDay: jest.Mock;
    getClientTrendsByWeek: jest.Mock;
    getLoanTrendsByWeek: jest.Mock;
    getClientTrendsByMonth: jest.Mock;
    getLoanTrendsByMonth: jest.Mock;
  };
  let markForCheck: jest.Mock;
  let formatDate: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    theme$ = new BehaviorSubject<string>('light-theme');
    markForCheck = jest.fn();
    formatDate = jest.fn((value: Date | string, format: string) => {
      const d = new Date(value);
      return format === 'd/M' ? `${d.getDate()}/${d.getMonth() + 1}` : d.toLocaleString('en-US', { month: 'long' });
    });
    homeService = {
      getClientTrendsByDay: jest.fn(() => of([])),
      getLoanTrendsByDay: jest.fn(() => of([])),
      getClientTrendsByWeek: jest.fn(() => of([])),
      getLoanTrendsByWeek: jest.fn(() => of([])),
      getClientTrendsByMonth: jest.fn(() => of([])),
      getLoanTrendsByMonth: jest.fn(() => of([]))
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: HomeService, useValue: homeService },
        { provide: ActivatedRoute, useValue: { data: of({ offices: [{ id: 1, name: 'Head Office' }] }) } },
        { provide: Dates, useValue: { formatDate } },
        { provide: ThemingService, useValue: { theme: theme$.asObservable() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck } }
      ]
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function createComponent(): ClientTrendsBarComponent {
    return TestBed.runInInjectionContext(() => new ClientTrendsBarComponent());
  }

  it.each([
    [
      'Friday, Jan 1, 2027 at noon',
      new Date(2027, 0, 1, 12, 0, 0)
    ],
    [
      'Saturday, Jan 2, 2027 at noon',
      new Date(2027, 0, 2, 12, 0, 0)
    ]
  ])('computes exact week numbers across a year boundary on %s', (_label, now) => {
    jest.useFakeTimers();
    jest.setSystemTime(now);
    const component = createComponent();

    const labels = component.getLabels('Week');

    expect(labels).toEqual([
      41,
      42,
      43,
      44,
      45,
      46,
      47,
      48,
      49,
      50,
      51,
      52
    ]);
  });

  it('renders chart and marks for check when initial day trends load', () => {
    const component = createComponent();

    component.ngOnInit();

    expect(mockChartConstructor).toHaveBeenCalledWith('client-trends-bar', expect.any(Object));
    expect(component.hideOutput).toBe(false);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('handles null, undefined, and non-array responses in getCounts without throwing', () => {
    const component = createComponent();
    const labels = [
      '1/1',
      '2/1'
    ];

    expect(component.getCounts(null as any, labels, 'Day', 'client')).toEqual([
      0,
      0
    ]);
    expect(component.getCounts(undefined as any, labels, 'Week', 'loan')).toEqual([
      0,
      0
    ]);
    expect(component.getCounts({} as any, labels, 'Month', 'client')).toEqual([
      0,
      0
    ]);
  });

  it('falls back to empty counts for a failing endpoint while still rendering the other series', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 0, 1, 12, 0, 0));
    homeService.getClientTrendsByWeek.mockReturnValue(throwError(() => new Error('network error')));
    homeService.getLoanTrendsByWeek.mockReturnValue(of([{ Weeks: 52, lcount: 7 }]));
    const component = createComponent();

    component.ngOnInit();
    component.timescale.setValue('Week');

    expect(component.chart.data.datasets[0].data.every((value: number) => value === 0)).toBe(true);
    expect(component.chart.data.datasets[1].data[component.chart.data.datasets[1].data.length - 1]).toBe(7);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('ignores stale responses when timescale or office changes quickly', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 0, 1, 12, 0, 0));
    const dayClients$ = new Subject<any>();
    const dayLoans$ = new Subject<any>();
    const weekClients$ = new Subject<any>();
    const weekLoans$ = new Subject<any>();
    homeService.getClientTrendsByDay.mockReturnValue(dayClients$);
    homeService.getLoanTrendsByDay.mockReturnValue(dayLoans$);
    homeService.getClientTrendsByWeek.mockReturnValue(weekClients$);
    homeService.getLoanTrendsByWeek.mockReturnValue(weekLoans$);

    const component = createComponent();
    component.ngOnInit();
    component.timescale.setValue('Week');

    weekClients$.next([{ Weeks: 52, count: 12 }]);
    weekLoans$.next([{ Weeks: 52, lcount: 4 }]);
    weekClients$.complete();
    weekLoans$.complete();

    const expectedClients = [...component.chart.data.datasets[0].data];
    const expectedLoans = [...component.chart.data.datasets[1].data];

    // Stale Day response arrives later and must not overwrite Week chart data.
    dayClients$.next([{ days: '2026-12-31', count: 999 }]);
    dayLoans$.next([{ days: '2026-12-31', lcount: 999 }]);
    dayClients$.complete();
    dayLoans$.complete();

    expect(component.chart.data.datasets[0].data).toEqual(expectedClients);
    expect(component.chart.data.datasets[1].data).toEqual(expectedLoans);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('destroys the Chart.js instance on ngOnDestroy', () => {
    const component = createComponent();

    component.ngOnInit();
    component.ngOnDestroy();

    expect(mockDestroy).toHaveBeenCalledTimes(1);
    expect(component.chart).toBeNull();
  });
});
