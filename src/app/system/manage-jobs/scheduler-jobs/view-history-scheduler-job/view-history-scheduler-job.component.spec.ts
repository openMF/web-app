/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { SettingsService } from 'app/settings/settings.service';
import { ViewHistorySchedulerJobComponent } from './view-history-scheduler-job.component';

describe('ViewHistorySchedulerJobComponent', () => {
  let component: ViewHistorySchedulerJobComponent;
  let fixture: ComponentFixture<ViewHistorySchedulerJobComponent>;
  let router: Router;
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
            data: of({ jobsSchedulerHistory: { pageItems: sampleHistory } })
          }
        },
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

  it('should attach MatSort and sort rows by version, timestamps, status, and run_type', () => {
    expect(component.dataSource.sort).toBe(component.sort);

    component.sort.active = 'version';
    component.sort.direction = 'desc';
    const sortedByVersionDesc = component.dataSource.sortData([...sampleHistory], component.sort);
    expect(sortedByVersionDesc.map((r) => r.version)).toEqual([
      3,
      2,
      1
    ]);

    component.sort.active = 'run_start_time';
    component.sort.direction = 'desc';
    const sortedByStartDesc = component.dataSource.sortData([...sampleHistory], component.sort);
    expect(sortedByStartDesc.map((r) => r.version)).toEqual([
      3,
      2,
      1
    ]);

    component.sort.active = 'run_end_time';
    component.sort.direction = 'asc';
    const sortedByEndAsc = component.dataSource.sortData([...sampleHistory], component.sort);
    expect(sortedByEndAsc.map((r) => r.version)).toEqual([
      1,
      2,
      3
    ]);

    expect(component.dataSource.sortingDataAccessor(sampleHistory[1], 'run_type')).toBe('manual');
    expect(component.dataSource.sortingDataAccessor(sampleHistory[1], 'status')).toBe('failed');
  });
});
