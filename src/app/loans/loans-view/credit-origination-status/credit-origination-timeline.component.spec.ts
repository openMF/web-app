/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, jest } from '@jest/globals';
import { Observable, Subject, of, throwError } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';
import { CREDIT_ORIGINATION_STAGE_CODES, CreditOriginationBoard } from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import { CreditOriginationTimelineComponent } from './credit-origination-timeline.component';

describe('CreditOriginationTimelineComponent', () => {
  let fixture: ComponentFixture<CreditOriginationTimelineComponent>;
  let loan: jest.Mock<(id: number) => Observable<unknown>>;
  let prospect: jest.Mock<(id: string) => Observable<unknown>>;
  const text = () => fixture.nativeElement.textContent as string;
  const rows = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.timeline li'));
  const filters = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('mat-button-toggle button'));
  const choose = (position: number) => {
    filters()[position].click();
    fixture.detectChanges();
  };

  const board: CreditOriginationBoard = {
    creditApplicationId: 87,
    clientId: 90,
    loanId: 87,
    applicationId: 'SOL-0044',
    currentStage: 'PARAMETRIC_SCORE',
    stages: CREDIT_ORIGINATION_STAGE_CODES.map((code) => ({ code, displayName: code, status: 'PENDING' }))
  };
  const history = {
    creditApplicationId: 87,
    applicationId: 'SOL-0044',
    truncated: false,
    events: [
      {
        occurredOn: '2026-12-11T12:48:00Z',
        type: 'CRM_SCORE_COMPONENT',
        stage: 'PARAMETRIC_SCORE',
        subject: 'SYNTAGE',
        status: 'COMPLETED',
        source: 'TWENTY_CRM'
      },
      {
        occurredOn: '2026-12-10T17:40:00Z',
        type: 'CRM_HUMAN_DECISION',
        stage: 'PARAMETRIC_SCORE',
        subject: 'CREDIT_BUREAU_AUTHORIZATION',
        status: 'Authorized',
        actorName: 'Synthetic originator',
        reason: 'Renewal needs a new consultation'
      },
      {
        occurredOn: '2026-12-10T09:20:00Z',
        type: 'PROSPECT_REGISTERED',
        stage: 'ONBOARDING',
        source: 'TWENTY_CRM_TIMELINE',
        reason: 'COMMITMENTS_AT_OR_ABOVE_30_PERCENT_OF_INCOME'
      },
      { occurredOn: '2026-12-09T09:20:00Z', type: 'FUTURE_EVENT' }
    ],
    humanDecisions: [] as unknown[]
  };

  function show(response: Observable<unknown> = of(history), shown = board): void {
    loan = jest.fn(() => response);
    prospect = jest.fn(() => response);
    TestBed.configureTestingModule({
      imports: [
        CreditOriginationTimelineComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: LoansService,
          useValue: { getCreditApplicationHistory: loan, getCreditProspectHistory: prospect }
        },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm', language: { code: 'en' } }
        }
      ]
    });
    fixture = TestBed.createComponent(CreditOriginationTimelineComponent);
    fixture.componentRef.setInput('board', shown);
    fixture.componentRef.setInput('boardEntries', [
      { on: '2026-12-10T09:20:00Z', kind: 'creditOrigination.timeline.entered', stage: 'ONBOARDING' }
    ]);
    fixture.componentRef.setInput('selectedStage', 'PARAMETRIC_SCORE');
    fixture.detectChanges();
    fixture.detectChanges();
  }

  it('lists the recorded history with its actors, reasons and human decisions', () => {
    show();

    expect(loan.mock.calls[0][0]).toBe(87);
    expect(text()).toContain('creditOrigination.timeline.historyTitle');
    expect(rows()).toHaveLength(4);
    expect(rows()[0].textContent).toContain('creditOrigination.scoring.components.SYNTAGE');
    expect(rows()[1].querySelector('.pill')).not.toBeNull();
    for (const value of [
      'creditOrigination.timeline.bureauAuthorization',
      'Authorized',
      'Synthetic originator',
      'Renewal needs a new consultation'
    ]) {
      expect(rows()[1].textContent).toContain(value);
    }
    expect(rows()[2].textContent).toContain('operations.sources.TWENTY_CRM');
    expect(rows()[2].textContent).toContain('creditOrigination.scoring.capacityPause');
    expect(text()).not.toContain('COMMITMENTS_AT');
    expect(rows()[3].textContent).toContain('creditOrigination.timeline.recordedEvent');
    expect(text()).not.toContain('FUTURE_EVENT');
  });

  it('filters by the selected stage and by human decisions, with the count of each', () => {
    show();
    expect(filters().map((button) => button.textContent?.trim().replace(/\s+/g, ' '))).toEqual([
      'creditOrigination.timeline.filters.all (4)',
      'creditOrigination.timeline.filters.stage (2)',
      'creditOrigination.timeline.filters.human (1)'
    ]);

    choose(1);
    expect(rows()).toHaveLength(2);
    choose(2);
    expect(rows()).toHaveLength(1);

    fixture.componentRef.setInput('selectedStage', 'RECOVERY');
    choose(1);
    expect(rows()).toHaveLength(0);
    expect(text()).toContain('creditOrigination.timeline.emptyFilter');
  });

  it('counts a decision whose type it does not know as a human decision, as an event and on its own', () => {
    const [
      score,
      decision
    ] = history.events;
    show(
      of({
        ...history,
        events: [
          score,
          { ...decision, subject: 'BUREAU', status: 'Consulted' }
        ],
        humanDecisions: [{ type: 'BUREAU', decision: 'Consulted again', decidedAt: '2026-12-01T10:00:00Z' }]
      })
    );

    choose(2);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('Consulted');
    expect(rows()[1].textContent).toContain('Consulted again');
    for (const row of rows()) {
      expect(row.querySelector('strong')?.textContent).toBe('creditOrigination.timeline.humanDecision');
      expect(row.querySelector('.pill')).not.toBeNull();
    }
  });

  it('shows a loan date without a time and an event recorded at the same moment with its time', () => {
    const occurredOn = '2026-12-09T00:00:00Z';
    show(
      of({
        ...history,
        events: [
          { occurredOn, type: 'LOAN_APPROVED', stage: 'APPROVAL' },
          { occurredOn, type: 'CRM_HUMAN_DECISION', stage: 'APPROVAL', subject: 'COMMITTEE_DECISION' }
        ]
      })
    );

    expect(rows()[0].textContent).toContain('09 December 2026');
    expect(rows()[0].textContent).not.toMatch(/\d{2}:\d{2}/);
    expect(rows()[1].textContent).toMatch(/December 2026 \d{2}:\d{2}/);
  });

  it('says when older events were left out and shows long histories in parts', () => {
    const events = Array.from({ length: 45 }, (_item, day) => ({
      occurredOn: new Date(Date.UTC(2026, 0, day + 1)).toISOString(),
      type: 'STAGE_EVENT',
      stage: 'ONBOARDING'
    }));
    show(of({ ...history, events, truncated: true }));

    expect(text()).toContain('commercialPortfolio.historyTruncated');
    expect(rows()).toHaveLength(20);
    const more = () => fixture.nativeElement.querySelector('button[mat-button]') as HTMLButtonElement | null;
    more()?.click();
    fixture.detectChanges();
    more()?.click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(45);
    expect(more()).toBeNull();
  });

  it.each([
    [
      'an older plugin',
      throwError(() => new HttpErrorResponse({ status: 404 }))
    ],
    [
      'the history of another application',
      of({ ...history, creditApplicationId: 88 })
    ]
  ])('falls back to the timestamps of the board for %s', (_case, response) => {
    show(response);

    expect(rows()).toHaveLength(1);
    expect(text()).toContain('creditOrigination.timeline.note');
    expect(text()).not.toContain('operations.historyStale');
    expect(text()).toContain('creditOrigination.timeline.title');
  });

  it('follows the refresh of the board, drops a stale answer and keeps the last history on a failure', () => {
    const first = new Subject<unknown>();
    show(first);
    loan.mockReturnValueOnce(of(history));
    fixture.componentRef.setInput('board', { ...board });
    fixture.detectChanges();
    expect(first.observed).toBe(false);
    expect(loan).toHaveBeenCalledTimes(2);

    loan.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    fixture.componentRef.setInput('board', { ...board });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
    expect(text()).toContain('operations.historyStale');
    expect(text()).not.toContain('creditOrigination.timeline.note');

    loan.mockReturnValueOnce(of(history));
    fixture.componentRef.setInput('board', { ...board });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
    expect(text()).not.toContain('operations.historyStale');
  });

  it('reads the history of a CRM application by its Application ID', () => {
    show(of({ ...history, creditApplicationId: undefined, applicationId: 'CRM-0003' }), {
      ...board,
      creditApplicationId: null,
      loanId: null,
      clientId: null,
      applicationId: 'CRM-0003'
    });

    expect(prospect.mock.calls[0][0]).toBe('CRM-0003');
    expect(loan).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(4);
  });
});
