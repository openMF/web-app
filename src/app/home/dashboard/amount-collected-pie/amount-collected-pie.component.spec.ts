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
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockUpdate = jest.fn();
const mockDestroy = jest.fn();
const mockChartConstructor = jest.fn().mockImplementation(() => ({
  data: { datasets: [{ data: [] }] },
  options: { plugins: { legend: { labels: { color: '#666' } } } },
  update: mockUpdate,
  destroy: mockDestroy
}));
(mockChartConstructor as any).register = jest.fn();

jest.mock('chart.js', () => ({
  Chart: mockChartConstructor,
  registerables: [] as unknown[]
}));

import { HomeService } from '../../home.service';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { AmountCollectedPieComponent } from './amount-collected-pie.component';

describe('AmountCollectedPieComponent', () => {
  let theme$: BehaviorSubject<string>;
  let getCollectedAmount: jest.Mock;
  let markForCheck: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    theme$ = new BehaviorSubject<string>('light-theme');
    getCollectedAmount = jest.fn();
    markForCheck = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        { provide: HomeService, useValue: { getCollectedAmount } },
        { provide: ActivatedRoute, useValue: { data: of({ offices: [{ id: 1, name: 'Head Office' }] }) } },
        { provide: ThemingService, useValue: { theme: theme$.asObservable() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck } }
      ]
    });
  });

  function createComponent(): AmountCollectedPieComponent {
    return TestBed.runInInjectionContext(() => new AmountCollectedPieComponent());
  }

  it('renders chart and marks for check when valid non-zero amounts are returned', () => {
    getCollectedAmount.mockReturnValue(of([{ Pending: 250, Collected: 750 }]));
    const component = createComponent();

    component.ngOnInit();

    expect(mockChartConstructor).toHaveBeenCalledWith('collection-pie', expect.any(Object));
    expect(component.hideOutput).toBe(false);
    expect(component.showFallback).toBe(false);
    expect(markForCheck).toHaveBeenCalled();
  });

  it.each([
    [
      'empty array',
      []
    ],
    [
      'null response',
      null
    ],
    [
      'undefined response',
      undefined
    ],
    [
      'array containing null',
      [null]
    ],
    [
      'all zero values',
      [{ Pending: 0, Collected: 0 }]
    ]
  ])('shows fallback without throwing on %s', (_label, response) => {
    getCollectedAmount.mockReturnValue(of(response));
    const component = createComponent();

    expect(() => component.ngOnInit()).not.toThrow();
    expect(mockChartConstructor).not.toHaveBeenCalled();
    expect(component.hideOutput).toBe(true);
    expect(component.showFallback).toBe(true);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('shows fallback when the API request errors', () => {
    getCollectedAmount.mockReturnValue(throwError(() => new Error('network error')));
    const component = createComponent();

    component.ngOnInit();

    expect(component.hideOutput).toBe(true);
    expect(component.showFallback).toBe(true);
    expect(markForCheck).toHaveBeenCalled();
  });

  it('ignores stale responses when office selection changes quickly', () => {
    const office1$ = new Subject<any>();
    const office2$ = new Subject<any>();
    getCollectedAmount.mockImplementation((id: number) => (id === 1 ? office1$ : office2$));
    const component = createComponent();

    component.ngOnInit();
    component.officeId.setValue(2);

    office2$.next([{ Pending: 100, Collected: 400 }]);
    office1$.next([{ Pending: 999, Collected: 999 }]);

    expect(mockChartConstructor).toHaveBeenCalledTimes(1);
    expect((mockChartConstructor.mock.calls[0][1] as any).data.datasets[0].data).toEqual([
      100,
      400
    ]);
  });

  it('destroys the Chart.js instance on ngOnDestroy', () => {
    getCollectedAmount.mockReturnValue(of([{ Pending: 10, Collected: 20 }]));
    const component = createComponent();

    component.ngOnInit();
    component.ngOnDestroy();

    expect(mockDestroy).toHaveBeenCalledTimes(1);
    expect(component.chart).toBeNull();
  });
});
