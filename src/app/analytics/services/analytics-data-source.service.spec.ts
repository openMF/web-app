/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';

import { GLOBAL_ANALYTICS_DASHBOARD } from '../global-dashboard.config';
import { AnalyticsFilters, AnalyticsWidgetState } from '../models/analytics-dashboard.model';
import { AnalyticsDataSourceService } from './analytics-data-source.service';

describe('AnalyticsDataSourceService', () => {
  const filters: AnalyticsFilters = { officeId: 1, timescale: 'Month' };
  const serverWidgets = GLOBAL_ANALYTICS_DASHBOARD.widgets.filter(
    (widget) => widget.adapter !== 'loan-portfolio-distribution'
  );
  const reportWidgets = serverWidgets.filter((widget) => widget.adapter !== 'georeference-map');

  let service: AnalyticsDataSourceService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TranslateService, useValue: { currentLang: 'en-US' } }
      ]
    });
    service = TestBed.inject(AnalyticsDataSourceService);
    http = TestBed.inject(HttpTestingController);
  });

  function load(
    adapter: string,
    answer: (url: string) => object[],
    timescale: AnalyticsFilters['timescale'] = 'Month'
  ): AnalyticsWidgetState {
    let state: AnalyticsWidgetState;
    const widget = GLOBAL_ANALYTICS_DASHBOARD.widgets.find((item) => item.adapter === adapter);
    service.loadWidget(widget, { ...filters, timescale }).subscribe((result) => (state = result));
    http.match(() => true).forEach((request) => request.flush(answer(request.request.url)));
    return state;
  }

  it.each(serverWidgets.map((widget) => widget.adapter))(
    'reports no figures for %s when the request fails',
    (adapter) => {
      const widget = serverWidgets.find((item) => item.adapter === adapter);
      const next = jest.fn();
      const error = jest.fn();
      service.loadWidget(widget, filters).subscribe({ next, error });

      http.match(() => true)[0].flush('missing', { status: 404, statusText: 'Not Found' });

      expect(next).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledTimes(1);
    }
  );

  it.each(reportWidgets.map((widget) => widget.adapter))(
    'shows no data for %s when the report has no rows',
    (adapter) => {
      expect(load(adapter, () => []).empty).toBe(true);
    }
  );

  it('shows no data for the loan portfolio distribution, which has no report behind it', () => {
    expect(load('loan-portfolio-distribution', () => []).empty).toBe(true);
  });

  it('charts a real zero for the pending amount', () => {
    const state = load('disbursement-breakdown', () => [{ 'Amount Pending': 0, 'Amount Disbursed': 1000 }]);

    expect(state.empty).toBe(false);
    expect(state.datasets[0].data).toEqual([
      0,
      1000
    ]);
  });

  it('places only offices with a recognised place name on the map, without figures', () => {
    const state = load('georeference-map', () => [
      { id: 1, name: 'Head Office' },
      { id: 2, name: 'Nairobi Branch' },
      { id: 3, name: 'Loan Office' }
    ]);

    expect(state.mapData).toEqual([
      { officeId: 2, officeName: 'Nairobi Branch', latitude: -1.2833, longitude: 36.8167, country: 'Kenya' }
    ]);
  });

  it.each([
    'Head Office',
    'Kilimanjaro',
    'Indiana Branch'
  ])('shows no map when the only office is %s', (name) => {
    expect(load('georeference-map', () => [{ id: 1, name }]).empty).toBe(true);
  });

  it('keeps the reported total and leaves out a trend it cannot work out', () => {
    const state = load('savings-total', () => [{ 'Total Savings': 2500 }]);

    expect(state.metricValue).toBe(2500);
    expect(state.empty).toBe(false);
    expect(state.trendPercent).toBeUndefined();
  });

  it('works out the trend from the last two periods', () => {
    const month = (offset: number) => {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth() + offset, 1).toLocaleString('en-US', { month: 'long' });
    };
    jest.useFakeTimers({ now: new Date(2026, 5, 15) });

    const state = load('client-total', () => [
      { Months: month(-1), count: 10 },
      { Months: month(0), count: 15 }
    ]);
    jest.useRealTimers();

    expect(state.metricValue).toBe(25);
    expect(state.trendPercent).toBe(50);
    expect(state.trendPositive).toBe(true);
  });

  describe('monthly reports', () => {
    const rows = [
      { Months: 'January', count: 3, lcount: 1 },
      { Months: 'November', count: 10, lcount: 4 },
      { Months: 'December', count: 15, lcount: 6 }
    ];

    beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 31) }));

    afterEach(() => jest.useRealTimers());

    it.each([
      'Month',
      'Year'
    ] as const)('adds up the last 12 months for %s, even on the 31st', (timescale) => {
      expect(load('client-total', () => rows, timescale).metricValue).toBe(28);
      expect(load('loan-total', () => rows, timescale).metricValue).toBe(11);
    });

    it('charts the last 12 months for Year', () => {
      const state = load('client-loan-trends', () => rows, 'Year');

      expect(state.empty).toBe(false);
      expect(state.labels).toHaveLength(12);
      expect(new Set(state.labels).size).toBe(12);
      expect(state.datasets[0].data.slice(-2)).toEqual([
        10,
        15
      ]);
    });

    it('does not show a month-on-month trend for Year', () => {
      expect(load('client-total', () => rows, 'Year').trendPercent).toBeUndefined();
    });

    it('matches the English month names of the report when another language is active', () => {
      TestBed.inject(TranslateService).currentLang = 'es-MX';

      const state = load('client-loan-trends', () => rows, 'Year');

      expect(state.labels[11]).toBe('diciembre');
      expect(state.datasets[0].data[11]).toBe(15);
    });

    it('keeps the figures when the language changes while the report loads', () => {
      const answer = () => {
        TestBed.inject(TranslateService).currentLang = 'es-MX';
        return rows;
      };

      expect(load('client-total', answer, 'Year').metricValue).toBe(28);
    });
  });
});
