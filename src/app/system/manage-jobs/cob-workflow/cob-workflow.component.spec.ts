/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faExclamationCircle, faEye, faPlay, faTimesCircle } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import { TasksService } from 'app/tasks/tasks.service';
import { CobWorkflowComponent } from './cob-workflow.component';

describe('CobWorkflowComponent', () => {
  let fixture: ComponentFixture<CobWorkflowComponent>;
  let lockedLoans: Subject<any>;
  let catchUpStarted: Subject<any>;
  let systemService: { getCOBCatchUpStatus: jest.Mock<any>; runCOBCatchUp: jest.Mock<any> };

  const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  const runButton = () => fixture.nativeElement.querySelector('button.activate');
  const loanIds = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('td.mat-column-loanId')).map((cell) =>
      cell.textContent.trim()
    );

  beforeEach(() => {
    jest.useFakeTimers();
    lockedLoans = new Subject<any>();
    catchUpStarted = new Subject<any>();
    systemService = {
      getCOBCatchUpStatus: jest.fn(() => of({ catchUpRunning: false })),
      runCOBCatchUp: jest.fn(() => catchUpStarted)
    };
    TestBed.configureTestingModule({
      imports: [
        CobWorkflowComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        DatePipe,
        { provide: ActivatedRoute, useValue: {} },
        { provide: SystemService, useValue: systemService },
        { provide: TasksService, useValue: { getAllLoansLocked: () => lockedLoans } },
        { provide: LoansService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: SettingsService, useValue: { language: { code: 'en' }, datetimeFormat: 'dd MMMM yyyy HH:mm' } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faExclamationCircle, faEye, faPlay, faTimesCircle);
    fixture = TestBed.createComponent(CobWorkflowComponent);
    fixture.componentInstance.getCOBCatchUpStatus();
    fixture.detectChanges();
    systemService.getCOBCatchUpStatus.mockClear();
    systemService.getCOBCatchUpStatus.mockReturnValue(of({ catchUpRunning: true }));
  });

  afterEach(() => {
    fixture.destroy();
    jest.useRealTimers();
  });

  it('shows the locked loans once they are loaded', () => {
    expect(text()).not.toContain('No loan locked available');

    lockedLoans.next({
      content: [
        { loanId: 12, lockOwner: 'LOAN_COB_CHUNK_PROCESSING', error: 'Failed' },
        { loanId: 27, lockOwner: 'LOAN_COB_CHUNK_PROCESSING', error: 'Failed' }
      ]
    });
    fixture.detectChanges();

    expect(loanIds()).toEqual([
      '12',
      '27'
    ]);
    expect(text()).not.toContain('No loan locked available');
  });

  it('says that no loan is locked when the list is empty', () => {
    lockedLoans.next({ content: [] });
    fixture.detectChanges();

    expect(text()).toContain('No loan locked available');
  });

  it('shows that the catch-up is running until Fineract says it has ended', () => {
    const waitTime = fixture.componentInstance.waitTime * 1000;
    runButton().click();
    fixture.detectChanges();
    catchUpStarted.next({});
    fixture.detectChanges();
    expect(text()).toContain('labels.catalogs.Running');
    expect(runButton()).toBeNull();

    jest.advanceTimersByTime(waitTime);
    fixture.detectChanges();
    expect(systemService.getCOBCatchUpStatus).toHaveBeenCalledTimes(1);
    expect(text()).toContain('labels.catalogs.Running');

    systemService.getCOBCatchUpStatus.mockReturnValue(of({ catchUpRunning: false }));
    jest.advanceTimersByTime(waitTime);
    fixture.detectChanges();
    expect(text()).toContain('labels.catalogs.Inactive');
    expect(runButton()).not.toBeNull();

    jest.advanceTimersByTime(waitTime * 3);
    expect(systemService.getCOBCatchUpStatus).toHaveBeenCalledTimes(2);
  });

  it('keeps checking when the catch-up was already running', () => {
    fixture.componentInstance.getCOBCatchUpStatus();
    fixture.detectChanges();
    expect(text()).toContain('labels.catalogs.Running');

    systemService.getCOBCatchUpStatus.mockReturnValue(of({ catchUpRunning: false }));
    jest.advanceTimersByTime(fixture.componentInstance.waitTime * 1000);
    fixture.detectChanges();
    expect(text()).toContain('labels.catalogs.Inactive');
  });

  it('checks again after a status check has failed', () => {
    const waitTime = fixture.componentInstance.waitTime * 1000;
    runButton().click();
    catchUpStarted.next({});

    systemService.getCOBCatchUpStatus.mockReturnValue(throwError(() => new Error('API error')));
    jest.advanceTimersByTime(waitTime);
    fixture.detectChanges();
    expect(text()).toContain('labels.catalogs.Running');

    systemService.getCOBCatchUpStatus.mockReturnValue(of({ catchUpRunning: false }));
    jest.advanceTimersByTime(waitTime);
    fixture.detectChanges();
    expect(text()).toContain('labels.catalogs.Inactive');
  });

  describe('before the first status is loaded', () => {
    let status: Subject<any>;

    beforeEach(() => {
      fixture.destroy();
      status = new Subject<any>();
      systemService.getCOBCatchUpStatus.mockReturnValue(status);
      fixture = TestBed.createComponent(CobWorkflowComponent);
      fixture.componentInstance.getCOBCatchUpStatus();
      fixture.detectChanges();
    });

    it.each([
      [
        true,
        'Running'
      ],
      [
        false,
        'Inactive'
      ]
    ])('shows an unknown status until Fineract has answered: %s', (catchUpRunning, label) => {
      expect(text()).toContain('labels.catalogs.Unknown');
      expect(runButton()).toBeNull();

      status.next({ catchUpRunning });
      fixture.detectChanges();

      expect(text()).toContain(`labels.catalogs.${label}`);
      expect(text()).not.toContain('labels.catalogs.Unknown');
    });

    it('keeps the unknown status when the first check has failed, and does not repeat it', () => {
      status.error(new Error('API error'));
      jest.advanceTimersByTime(fixture.componentInstance.waitTime * 3000);
      fixture.detectChanges();

      expect(text()).toContain('labels.catalogs.Unknown');
      expect(runButton()).toBeNull();
      expect(systemService.getCOBCatchUpStatus).toHaveBeenCalledTimes(1);
    });
  });

  it('ignores a late answer of an older status check', () => {
    const older = new Subject<any>();
    const newer = new Subject<any>();
    systemService.getCOBCatchUpStatus.mockReturnValueOnce(older).mockReturnValueOnce(newer);

    fixture.componentInstance.getCOBCatchUpStatus();
    fixture.componentInstance.getCOBCatchUpStatus();
    newer.next({ catchUpRunning: false });
    older.next({ catchUpRunning: true });
    fixture.detectChanges();

    expect(text()).toContain('labels.catalogs.Inactive');
  });

  it('stops checking the status when the page is left', () => {
    runButton().click();
    catchUpStarted.next({});
    fixture.destroy();

    jest.advanceTimersByTime(fixture.componentInstance.waitTime * 3000);

    expect(systemService.getCOBCatchUpStatus).not.toHaveBeenCalled();
  });
});
