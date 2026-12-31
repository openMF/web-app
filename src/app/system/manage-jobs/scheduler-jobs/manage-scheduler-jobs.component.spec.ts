/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from '../../system.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { ManageSchedulerJobsComponent, SEARCH_DEBOUNCE_MS } from './manage-scheduler-jobs.component';
import { ErrorLogPopoverComponent } from './error-log-popover/error-log-popover.component';
import { SchedulerJob } from './models/scheduler-job.model';

const run = (status: string, message: string | null = null) => ({
  version: 1,
  jobRunStartTime: '2026-12-16T18:31:00.000Z',
  jobRunEndTime: '2026-12-16T18:31:05.000Z',
  status,
  jobRunErrorMessage: message,
  triggerType: 'cron',
  jobRunErrorLog: message
});

const sampleJobs: SchedulerJob[] = [
  {
    jobId: 7,
    displayName: 'Transfer Fee For Loans From Savings',
    shortName: 'LA_TFFS',
    cronExpression: '0 1 0 1/1 * ? *',
    nextRunTime: '2026-12-17T18:31:00Z',
    active: true,
    currentlyRunning: false,
    lastRunHistory: run(
      'failed',
      'exitCode=FAILED;exitDescription=MultiException with 2 contained causes\n' +
        '1.org.example.InsufficientAccountBalanceException: Insufficient account balance.\n' +
        '2.org.example.InsufficientAccountBalanceException: Insufficient account balance.'
    )
  },
  {
    jobId: 32,
    displayName: 'Increase Business Date by 1 day',
    shortName: 'BDT_INC1',
    cronExpression: '0 0 0 1/1 * ? *',
    active: false,
    currentlyRunning: false
  },
  {
    jobId: 2,
    displayName: 'Update Loan Arrears',
    shortName: 'LA_ARAG',
    cronExpression: '0 1 0 1/1 * ? *',
    nextRunTime: '2026-12-17T18:31:00Z',
    active: true,
    currentlyRunning: false,
    lastRunHistory: run('success')
  },
  {
    jobId: 5,
    displayName: 'Apply Annual Fee For Savings',
    shortName: 'SA_AANF',
    cronExpression: '0 20 0 1/1 * ? *',
    nextRunTime: '2026-12-17T18:50:00Z',
    active: true,
    currentlyRunning: true,
    lastRunHistory: run('success')
  }
];

describe('ManageSchedulerJobsComponent', () => {
  let fixture: ComponentFixture<ManageSchedulerJobsComponent>;
  let component: ManageSchedulerJobsComponent;
  let element: HTMLElement;
  let systemService: {
    getJobs: jest.Mock<any>;
    getScheduler: jest.Mock<any>;
    runCommandOnScheduler: jest.Mock<any>;
  };
  const dialogOpen = jest.fn(() => ({ afterClosed: () => of(undefined) }));

  async function setup(jobs$ = of(sampleJobs), schedulerActive = false) {
    systemService = {
      getJobs: jest.fn(() => jobs$),
      getScheduler: jest.fn(() => of({ active: schedulerActive })),
      runCommandOnScheduler: jest.fn(() => of({}))
    };
    dialogOpen.mockClear();

    await TestBed.configureTestingModule({
      imports: [
        ManageSchedulerJobsComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([]),
        {
          provide: SettingsService,
          useValue: { datetimeFormat: 'dd MMMM yyyy HH:mm:ss', language: { name: 'English', code: 'en-US' } }
        },
        { provide: SystemService, useValue: systemService },
        { provide: MatDialog, useValue: { open: dialogOpen } },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        {
          provide: ConfigurationWizardService,
          useValue: { showSchedulerJobsPage: false, showSchedulerJobsList: false }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ManageSchedulerJobsComponent);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  }

  const rows = () => Array.from(element.querySelectorAll<HTMLElement>('tr.jobs-row'));
  const rowNames = () => rows().map((row) => row.querySelector('.jobs-name')?.textContent?.trim());

  it('lists active jobs first, then by name, with the counts for each quick filter', async () => {
    await setup();
    expect(rowNames()).toEqual([
      'Apply Annual Fee For Savings',
      'Transfer Fee For Loans From Savings',
      'Update Loan Arrears',
      'Increase Business Date by 1 day'
    ]);
    expect(component.statusCounts()).toEqual({
      ALL: 4,
      ACTIVE: 3,
      INACTIVE: 1,
      FAILED: 1,
      NEVER_RUN: 1,
      RUNNING: 1
    });
  });

  it('highlights a failed run and says when a job is not scheduled', async () => {
    await setup();
    const failedRow = rows().find((row) => row.textContent.includes('Transfer Fee'));
    expect(failedRow.classList).toContain('jobs-row-failed');
    const inactiveRow = rows().find((row) => row.textContent.includes('Increase Business Date'));
    expect(inactiveRow.textContent).toContain('labels.text.Not scheduled');
    expect(inactiveRow.textContent).toContain('labels.catalogs.Never run');
  });

  it('filters by quick filter and by search text together', async () => {
    await setup();
    component.filterByStatus('ACTIVE');
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);

    component.searchControl.setValue('LA_');
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 50));
    fixture.detectChanges();
    expect(rowNames()).toEqual([
      'Transfer Fee For Loans From Savings',
      'Update Loan Arrears'
    ]);

    component.filterByStatus('FAILED');
    fixture.detectChanges();
    expect(rowNames()).toEqual(['Transfer Fee For Loans From Savings']);
  });

  it('selects All again when the selected quick filter is clicked', async () => {
    await setup();
    const chip = (index: number) => element.querySelectorAll<HTMLElement>('mat-chip-option')[index];
    const click = (index: number) => {
      chip(index).querySelector<HTMLElement>('button').click();
      fixture.detectChanges();
    };
    const failed = component.statusFilters.indexOf('FAILED');
    const all = component.statusFilters.indexOf('ALL');

    click(failed);
    expect(component.statusControl.value).toBe('FAILED');
    expect(rows()).toHaveLength(1);

    // The click on All checks that it cannot be deselected either.
    for (const index of [
      failed,
      all
    ]) {
      click(index);
      expect(component.statusControl.value).toBe('ALL');
      expect(component.hasFilters).toBe(false);
      expect(chip(all).classList).toContain('mat-mdc-chip-selected');
      expect(chip(failed).classList).not.toContain('mat-mdc-chip-selected');
      expect(rows()).toHaveLength(4);
    }
  });

  it('explains an empty result and clears the filters', async () => {
    await setup();
    component.searchControl.setValue('arrears', { emitEvent: false });
    component.filterByStatus('RUNNING');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
    expect(element.textContent).toContain('labels.text.No jobs match the filters');

    component.clearFilters();
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
  });

  it('filters again by a search entered before the filters were cleared', async () => {
    await setup();
    component.searchControl.setValue('arrears');
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 50));
    fixture.detectChanges();
    expect(rowNames()).toEqual(['Update Loan Arrears']);

    component.clearFilters();
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);

    component.searchControl.setValue('arrears');
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS + 50));
    fixture.detectChanges();
    expect(rowNames()).toEqual(['Update Loan Arrears']);
  });

  it('selects only visible jobs that are not running', async () => {
    await setup();
    component.masterToggle();
    fixture.detectChanges();
    expect(component.selection.selected.map((job) => job.jobId).sort((a, b) => a - b)).toEqual([
      2,
      7,
      32
    ]);
    expect(component.allVisibleSelected()).toBe(true);
    expect(element.textContent).toContain('labels.text.Jobs selected');

    component.masterToggle();
    expect(component.selectedCount()).toBe(0);

    component.filterByStatus('INACTIVE');
    component.masterToggle();
    expect(component.selection.selected.map((job) => job.jobId)).toEqual([32]);
  });

  it('opens the details panel with a summary of why the last run failed', async () => {
    await setup();
    rows()
      .find((row) => row.textContent.includes('Transfer Fee'))
      .click();
    fixture.detectChanges();

    const panel = element.querySelector('.jobs-detail');
    expect(panel.querySelector('.jobs-detail-title').textContent).toContain('Transfer Fee For Loans From Savings');
    expect(panel.querySelector('.jobs-error-headline').textContent).toContain('MultiException with 2 contained causes');
    expect(panel.querySelector('.jobs-error-causes').textContent).toContain('Insufficient account balance.');
    expect(panel.querySelector('.jobs-error-count').textContent).toContain('×2');

    component.showErrorLog(component.selectedJob());
    expect(dialogOpen).toHaveBeenCalledWith(ErrorLogPopoverComponent, expect.anything());

    rows()
      .find((row) => row.textContent.includes('Transfer Fee'))
      .click();
    fixture.detectChanges();
    expect(element.querySelector('.jobs-detail')).toBeNull();
  });

  it('says when a job has not run yet', async () => {
    await setup();
    component.toggleDetails(sampleJobs[1]);
    fixture.detectChanges();
    const panel = element.querySelector('.jobs-detail');
    expect(panel.textContent).toContain('labels.text.This job has not run yet');
    expect(panel.querySelector('.jobs-error')).toBeNull();
  });

  it('shows the scheduler status and activates or suspends it', async () => {
    await setup(of(sampleJobs), false);
    const scheduler = element.querySelector('.jobs-scheduler');
    expect(scheduler.classList).toContain('jobs-scheduler-suspended');
    expect(scheduler.textContent).toContain('labels.catalogs.Suspended');

    component.activateScheduler();
    expect(systemService.runCommandOnScheduler).toHaveBeenCalledWith('start');
    expect(systemService.getScheduler).toHaveBeenCalledTimes(2);

    component.suspendScheduler();
    expect(systemService.runCommandOnScheduler).toHaveBeenCalledWith('stop');
  });

  it('keeps the scheduler action disabled until its status is read again', async () => {
    await setup(of(sampleJobs), false);
    const status = new Subject<{ active: boolean }>();
    systemService.getScheduler.mockReturnValue(status);

    component.activateScheduler();
    fixture.detectChanges();
    expect(component.schedulerUpdating()).toBe(true);
    expect(element.querySelector<HTMLButtonElement>('.jobs-scheduler button').disabled).toBe(true);

    status.next({ active: true });
    fixture.detectChanges();
    expect(component.schedulerUpdating()).toBe(false);
    expect(element.querySelector('.jobs-scheduler').textContent).toContain('labels.buttons.Suspend');
  });

  it('reads the status again even when a scheduler command fails', async () => {
    await setup(of(sampleJobs), false);
    systemService.runCommandOnScheduler.mockReturnValue(throwError(() => new Error('rejected')));

    component.activateScheduler();
    expect(systemService.getScheduler).toHaveBeenCalledTimes(2);
    expect(component.schedulerUpdating()).toBe(false);
  });

  it('ignores a status read that a scheduler command superseded', async () => {
    await setup(of(sampleJobs), false);
    const before = new Subject<{ active: boolean }>();
    systemService.getScheduler.mockReturnValueOnce(before).mockReturnValueOnce(of({ active: true }));

    component.getScheduler();
    component.activateScheduler();
    before.next({ active: false });
    expect(component.schedulerActive()).toBe(true);
  });

  it('leaves the status to a pending scheduler command when refreshed', async () => {
    await setup(of(sampleJobs), false);
    const command = new Subject<unknown>();
    systemService.runCommandOnScheduler.mockReturnValue(command);

    component.activateScheduler();
    component.refresh();
    expect(systemService.getScheduler).toHaveBeenCalledTimes(1);

    command.next({});
    expect(systemService.getScheduler).toHaveBeenCalledTimes(2);
  });

  it('explains a scheduler status that cannot be read and offers a retry', async () => {
    await setup(of(sampleJobs), true);
    systemService.getScheduler.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.refresh();
    fixture.detectChanges();
    const scheduler = element.querySelector('.jobs-scheduler');
    expect(component.schedulerActive()).toBeNull();
    expect(scheduler.textContent).toContain('labels.text.Scheduler status could not be loaded');
    expect(scheduler.textContent).not.toContain('labels.buttons.Suspend');

    scheduler.querySelector<HTMLButtonElement>('button').click();
    fixture.detectChanges();
    expect(scheduler.textContent).not.toContain('labels.text.Scheduler status could not be loaded');
    expect(scheduler.textContent).toContain('labels.buttons.Suspend');
  });

  it('keeps the details panel on the same job after a refresh and clears the selection', async () => {
    await setup();
    component.toggleDetails(sampleJobs[2]);
    component.selection.select(sampleJobs[0]);
    component.refresh();
    expect(component.selectedJob()?.jobId).toBe(2);
    expect(component.selectedCount()).toBe(0);
  });

  it('shows an error with a retry when the jobs cannot be loaded', async () => {
    await setup(throwError(() => new Error('offline')));
    fixture.detectChanges();
    expect(element.querySelector('.jobs-message-error').textContent).toContain(
      'labels.text.Scheduler jobs could not be loaded'
    );

    systemService.getJobs.mockReturnValue(of(sampleJobs));
    (element.querySelector('.jobs-message-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(element.querySelector('.jobs-message-error')).toBeNull();
    expect(rows()).toHaveLength(4);
  });

  it('keeps the jobs of a failed reload hidden until a retry succeeds', async () => {
    await setup();
    systemService.getJobs.mockReturnValue(throwError(() => new Error('offline')));
    component.refresh();
    fixture.detectChanges();

    const retry = new Subject<SchedulerJob[]>();
    systemService.getJobs.mockReturnValue(retry);
    const retryButton = element.querySelector<HTMLButtonElement>('.jobs-message-error button');
    retryButton.click();
    fixture.detectChanges();
    expect(retryButton.disabled).toBe(true);
    expect(element.querySelector('.jobs-table-wrapper').classList).toContain('jobs-hidden');

    retry.next(sampleJobs);
    retry.complete();
    fixture.detectChanges();
    expect(element.querySelector('.jobs-message-error')).toBeNull();
    expect(element.querySelector('.jobs-table-wrapper').classList).not.toContain('jobs-hidden');
  });

  it('drops the selection when a reload fails, so hidden jobs cannot be run', async () => {
    await setup();
    component.selection.select(sampleJobs[0]);
    systemService.getJobs.mockReturnValue(throwError(() => new Error('offline')));
    component.refresh();
    fixture.detectChanges();
    expect(component.selectedCount()).toBe(0);
    expect(component.isAnyJobSelected()).toBe(false);
  });
});
