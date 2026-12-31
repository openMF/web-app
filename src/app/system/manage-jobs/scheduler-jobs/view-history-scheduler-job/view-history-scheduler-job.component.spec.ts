/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { ViewHistorySchedulerJobComponent } from './view-history-scheduler-job.component';

describe('ViewHistorySchedulerJobComponent', () => {
  let component: ViewHistorySchedulerJobComponent;
  let fixture: ComponentFixture<ViewHistorySchedulerJobComponent>;
  let router: Router;
  let routeData: BehaviorSubject<any>;
  const getHistoryScheduler =
    jest.fn<(id: string, orderBy?: string, sortOrder?: string, offset?: number, limit?: number) => Observable<any>>();
  const afterClosed = jest.fn(() => of(undefined));
  const dialogOpen = jest.fn(() => ({ afterClosed }));
  const sampleHistory = [
    {
      version: 1,
      jobRunStartTime: '2026-06-20T20:27:00.000Z',
      jobRunEndTime: '2026-06-20T20:27:03.000Z',
      status: 'success',
      triggerType: 'cron'
    },
    {
      version: 3,
      jobRunStartTime: '2026-06-20T20:29:00.000Z',
      jobRunEndTime: '2026-06-20T20:29:05.000Z',
      status: 'failed',
      triggerType: 'manual',
      jobRunErrorLog: 'Job failed'
    },
    {
      version: 2,
      jobRunStartTime: '2026-06-20T20:28:00.000Z',
      jobRunEndTime: '2026-06-20T20:28:01.000Z',
      status: 'success',
      triggerType: 'cron'
    }
  ];

  beforeEach(async () => {
    routeData = new BehaviorSubject({ jobsSchedulerHistory: { pageItems: sampleHistory } });
    await TestBed.configureTestingModule({
      imports: [
        ViewHistorySchedulerJobComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: {
            datetimeFormat: 'dd MMMM yyyy HH:mm:ss',
            language: { name: 'English', code: 'en-US' }
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            data: routeData,
            snapshot: { paramMap: convertToParamMap({ id: '7' }) }
          }
        },
        { provide: SystemService, useValue: { getHistoryScheduler } },
        { provide: MatDialog, useValue: { open: dialogOpen } }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        inputs: {
          Version: 'Version',
          'Start Time': 'Start Time',
          'End Time': 'End Time',
          Status: 'Status',
          'Run Type': 'Run Type',
          'Error Log': 'Error Log'
        },
        buttons: { Back: 'Back' }
      }
    });
    translate.use('en');

    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ViewHistorySchedulerJobComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should open the error log and stay on the history page after it closes', () => {
    component.openError(3);

    expect(dialogOpen).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: 'Job failed' }));
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('should render "End Time" header without duplicate trailing text', () => {
    const headerCells = Array.from(fixture.nativeElement.querySelectorAll('th[mat-header-cell]')).map((el: any) =>
      el.textContent.trim()
    );
    expect(headerCells).toContain('End Time');
    expect(headerCells).not.toContain('End TimeEnd time');
  });

  describe('pages', () => {
    /** Runs 151 to 1, the newest first, as Fineract sends them. */
    const allRuns = Array.from({ length: 151 }, (_, index) => ({ version: 151 - index, status: 'success' }));
    const versions = () => component.runs().map((run) => run.version);
    const click = (selector: string) => {
      fixture.nativeElement.querySelector(selector).click();
      fixture.detectChanges();
    };
    const nextPage = () => click('.mat-mdc-paginator-navigation-next');
    const range = () => fixture.nativeElement.querySelector('.mat-mdc-paginator-range-label').textContent.trim();
    const search = (version: string) => {
      component.applyFilter(version);
      jest.advanceTimersByTime(500);
    };

    beforeEach(() => {
      getHistoryScheduler.mockImplementation((_id, _orderBy, _sortOrder, offset = 0, limit = 10) =>
        of({ totalFilteredRecords: 151, pageItems: allRuns.slice(offset, offset + limit) })
      );
      routeData.next({ jobsSchedulerHistory: { totalFilteredRecords: 151, pageItems: allRuns.slice(0, 10) } });
      fixture.detectChanges();
    });

    afterEach(() => jest.useRealTimers());

    it('should load the next runs from Fineract', () => {
      expect(range()).toBe('1 – 10 of 151');

      nextPage();

      expect(getHistoryScheduler).toHaveBeenCalledWith('7', undefined, undefined, 10, 10);
      expect(versions()[0]).toBe(141);
      expect(range()).toBe('11 – 20 of 151');
    });

    it('should sort all runs in Fineract and go back to the first page', () => {
      nextPage();

      click('th.mat-column-run_start_time');

      expect(getHistoryScheduler).toHaveBeenLastCalledWith('7', 'start_time', 'ASC', 0, 10);
      expect(range()).toBe('1 – 10 of 151');
    });

    it('should find an old run by its version and show all runs again without a filter', () => {
      jest.useFakeTimers();

      search('3');
      expect(getHistoryScheduler).toHaveBeenLastCalledWith('7', 'version', 'DESC', 98, 100);
      expect(versions()).toEqual([3]);
      expect(component.totalRuns()).toBe(1);

      search('999');
      expect(versions()).toEqual([]);

      search('');
      expect(versions()[0]).toBe(151);
      expect(component.totalRuns()).toBe(151);
    });

    it('should show no runs and send no request for a text that is not a version', () => {
      jest.useFakeTimers();
      getHistoryScheduler.mockClear();

      search('abc');

      expect(versions()).toEqual([]);
      expect(getHistoryScheduler).not.toHaveBeenCalled();
    });

    it('should keep working after a request fails', () => {
      getHistoryScheduler.mockReturnValueOnce(throwError(() => new Error('failed')));
      nextPage();
      nextPage();

      expect(versions()[0]).toBe(131);
    });
  });
});
