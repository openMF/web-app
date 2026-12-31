/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { ExportTransactionsComponent } from './export-transactions.component';

/** Renders the page below a parent, as the app does, so only a page marked for check is refreshed. */
@Component({
  template: '<mifosx-export-transactions></mifosx-export-transactions>',
  imports: [ExportTransactionsComponent]
})
class HostComponent {}

describe('ExportTransactionsComponent (savings)', () => {
  const createObjectURL = URL.createObjectURL;
  const revokeObjectURL = URL.revokeObjectURL;

  let fixture: ComponentFixture<HostComponent>;
  let reports: Subject<any>[];
  let reportsService: { getPentahoRunReportData: jest.Mock };

  beforeEach(() => {
    reports = [];
    reportsService = {
      getPentahoRunReportData: jest.fn(() => {
        reports.push(new Subject<any>());
        return reports[reports.length - 1];
      })
    };
    let files = 0;
    URL.createObjectURL = jest.fn(() => `blob:report-${++files}`);
    URL.revokeObjectURL = jest.fn();
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: { parent: { parent: { data: of({ savingsAccountData: { accountNo: '000000020' } }) } } }
        },
        { provide: ReportsService, useValue: reportsService },
        { provide: Dates, useValue: { formatDate: (date: Date) => `day ${date.getDate()}` } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 28), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        }
      ]
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    // Closing the page releases its report, so it has to happen before the real functions are back.
    fixture.destroy();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  const iframe = (): HTMLIFrameElement => fixture.nativeElement.querySelector('iframe');

  function generate(fromDay: number) {
    const page = fixture.debugElement.query(By.directive(ExportTransactionsComponent)).componentInstance;
    page.transactionsReportForm.setValue({ fromDate: new Date(2026, 11, fromDay), toDate: new Date(2026, 11, 20) });
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  function answer(report: Subject<any>) {
    report.next({ headers: { get: () => 'application/pdf' }, body: 'report' });
    fixture.detectChanges();
  }

  it('shows the report when it arrives', () => {
    generate(1);
    expect(reportsService.getPentahoRunReportData).toHaveBeenCalledWith(
      'Client Saving Transactions',
      { 'output-type': 'PDF', R_startDate: 'day 1', R_endDate: 'day 20', R_savingsAccountId: '000000020' },
      'default',
      'en',
      'dd MMMM yyyy'
    );
    expect(iframe()).toBeNull();

    answer(reports[0]);

    expect(iframe().getAttribute('src')).toBe('blob:report-1');
  });

  it('keeps the newest report when an older one arrives late', () => {
    generate(1);
    generate(5);

    answer(reports[1]);
    answer(reports[0]);

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(iframe().getAttribute('src')).toBe('blob:report-1');
  });

  it('releases the old report when a new one replaces it', () => {
    generate(1);
    answer(reports[0]);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    generate(5);
    answer(reports[1]);

    expect(iframe().getAttribute('src')).toBe('blob:report-2');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report-1');
  });

  it('releases the report when the page is closed', () => {
    generate(1);
    answer(reports[0]);

    fixture.destroy();

    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report-1');
  });
});
