/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import * as fileDownloadUtils from 'app/core/utils/file-download.utils';
import { AnalyticsWidgetState } from '../models/analytics-dashboard.model';
import { DashboardExportService } from './dashboard-export.service';

describe('DashboardExportService', () => {
  let service: DashboardExportService;
  let translateSpy: { instant: jest.Mock; currentLang: string };

  beforeEach(() => {
    translateSpy = {
      instant: jest.fn((key: string) => key),
      currentLang: 'en'
    };

    TestBed.configureTestingModule({
      providers: [
        DashboardExportService,
        { provide: TranslateService, useValue: translateSpy }
      ]
    });

    service = TestBed.inject(DashboardExportService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  async function readExportedBlobText(blob: Blob): Promise<string> {
    if (typeof blob.text === 'function') {
      return blob.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }

  it('sanitizes formula-injection payloads and quotes embedded quotes in exportAsCSV', async () => {
    const downloadSpy = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});
    jest.spyOn(Date, 'now').mockReturnValue(1700000000000);

    service.exportAsCSV(
      [
        {
          id: 'formula-metric',
          title: '=cmd|"/C calc"!A0',
          state: { loading: false, empty: false, metricValue: 0 }
        },
        {
          id: 'formula-chart',
          title: 'Portfolio "Growth"',
          state: {
            loading: false,
            empty: false,
            labels: [
              '+Jan',
              '-Feb',
              '@Mar'
            ],
            datasets: [{ labelKey: '=HYPERLINK("https://evil.example")', data: [
                  10,
                  25
                ], backgroundColor: '#000' }]
          }
        }
      ],
      'mifos-dashboard'
    );

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [
      blob,
      filename
    ] = downloadSpy.mock.calls[0];
    expect(filename).toBe('mifos-dashboard_1700000000000.csv');

    const csv = await readExportedBlobText(blob);
    expect(csv).toContain('"\'=cmd|""/C calc""!A0"');
    expect(csv).toContain('"Value","0"');
    expect(csv).toContain('"Portfolio ""Growth"""');
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.example"")"');
    expect(csv).toContain('"\'+Jan","10"');
    expect(csv).toContain('"\'-Feb","25"');
    expect(csv).toContain('"\'@Mar","0"');
  });

  it('preserves negative numeric metric and chart values while still sanitizing dash-prefixed strings in exportAsCSV', async () => {
    const downloadSpy = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});

    service.exportAsCSV([
      {
        id: 'collection-total',
        title: 'Collection Total',
        state: { loading: false, empty: false, metricValue: -50000 }
      },
      {
        id: 'variance-chart',
        title: 'Variance Chart',
        state: {
          loading: false,
          empty: false,
          labels: [
            '-NegLabel',
            'Feb'
          ],
          datasets: [{ labelKey: 'Variance', data: [
                150,
                -120.5
              ], backgroundColor: '#000' }]
        }
      }
    ]);

    const [blob] = downloadSpy.mock.calls[0];
    const csv = await readExportedBlobText(blob);

    expect(csv).toContain('"Value","-50000"');
    expect(csv).toContain('"\'-NegLabel","150"');
    expect(csv).toContain('"Feb","-120.5"');
  });

  it('skips loading, empty, and null-state widgets and guards null metricValue or missing dataset data in exportAsCSV', async () => {
    const downloadSpy = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});

    service.exportAsCSV(
      [
        { id: 'loading', title: 'Loading Widget', state: { loading: true, empty: false, metricValue: 5 } },
        { id: 'empty', title: 'Empty Widget', state: { loading: false, empty: true, metricValue: 9 } },
        { id: 'missing-state', title: 'Missing State', state: undefined as unknown as AnalyticsWidgetState },
        {
          id: 'null-metric',
          title: 'Null Metric',
          state: { loading: false, empty: false, metricValue: null as unknown as number }
        },
        {
          id: 'missing-data',
          title: 'Missing Dataset Array',
          state: {
            loading: false,
            empty: false,
            labels: ['Q1'],
            translateLabels: true,
            datasets: [{ labelKey: 'labels.Amount', data: undefined as unknown as number[], backgroundColor: '#fff' }]
          }
        }
      ],
      ''
    );

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [
      blob,
      filename
    ] = downloadSpy.mock.calls[0];
    expect(filename).toMatch(/^dashboard_\d+\.csv$/);

    const csv = await readExportedBlobText(blob);
    expect(csv).not.toContain('Loading Widget');
    expect(csv).not.toContain('Empty Widget');
    expect(csv).not.toContain('Missing State');
    expect(csv).toContain('"Null Metric"');
    expect(csv).toContain('"Missing Dataset Array"');
    expect(csv).toContain('"Q1","0"');
  });

  it('handles null widgets list safely without throwing in exportAsCSV', () => {
    const downloadSpy = jest.spyOn(fileDownloadUtils, 'downloadBlob').mockImplementation(() => {});

    expect(() =>
      service.exportAsCSV(null as unknown as { id: string; title: string; state: AnalyticsWidgetState }[])
    ).not.toThrow();
    expect(downloadSpy).toHaveBeenCalledTimes(1);
  });

  it('escapes HTML and XSS payloads in generated PDF HTML and prints via iframe', () => {
    jest.useFakeTimers();

    const mockDoc = { open: jest.fn(), write: jest.fn(), close: jest.fn() };
    const mockContentWindow = {
      document: mockDoc,
      focus: jest.fn(),
      print: jest.fn(),
      onafterprint: null as (() => void) | null
    };

    const originalCreateElement = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName.toLowerCase() === 'iframe') {
        Object.defineProperty(el, 'contentWindow', { value: mockContentWindow });
      }
      return el;
    });

    translateSpy.instant.mockImplementation((key: string) => {
      if (key === 'labels.text.Dashboard Export') {
        return '<svg onload="alert(1)">Dashboard';
      }
      return key;
    });

    service.exportAsPDF([
      {
        id: 'xss-metric',
        title: '<script>alert("xss")</script>',
        state: { loading: false, empty: false, metricValue: 42 }
      },
      {
        id: 'xss-chart',
        title: "Branch & 'Clients'",
        state: {
          loading: false,
          empty: false,
          labels: ['<img src=x onerror=alert(1)>'],
          datasets: [{ labelKey: '<b>Series</b>', data: [7], backgroundColor: '#000' }]
        }
      },
      {
        id: 'null-state',
        title: 'Ignored',
        state: undefined as unknown as AnalyticsWidgetState
      }
    ]);

    expect(mockDoc.open).toHaveBeenCalledTimes(1);
    expect(mockDoc.write).toHaveBeenCalledTimes(1);
    expect(mockDoc.close).toHaveBeenCalledTimes(1);

    const writtenHtml = mockDoc.write.mock.calls[0][0] as string;
    expect(writtenHtml).not.toContain('<script>');
    expect(writtenHtml).not.toContain('<svg onload');
    expect(writtenHtml).not.toContain('<img src=x');
    expect(writtenHtml).not.toContain('<b>Series</b>');
    expect(writtenHtml).not.toContain('Ignored');
    expect(writtenHtml).toContain('&lt;svg onload=&quot;alert(1)&quot;&gt;Dashboard');
    expect(writtenHtml).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(writtenHtml).toContain('Branch &amp; &#39;Clients&#39;');
    expect(writtenHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(writtenHtml).toContain('&lt;b&gt;Series&lt;/b&gt;');

    jest.advanceTimersByTime(150);
    expect(mockContentWindow.focus).toHaveBeenCalledTimes(1);
    expect(mockContentWindow.print).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1100);
    expect(document.querySelectorAll('iframe').length).toBe(0);
  });

  it('removes the temporary iframe immediately if contentWindow document is unavailable', () => {
    const originalCreateElement = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName.toLowerCase() === 'iframe') {
        Object.defineProperty(el, 'contentWindow', { value: null });
      }
      return el;
    });

    service.exportAsPDF([]);
    expect(document.querySelectorAll('iframe').length).toBe(0);
  });
});
