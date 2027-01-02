/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, map, of } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { FilesView, Loaded, OperationsDataService } from '../operations-dashboard/operations-data.service';
import { FilesRetentionComponent } from './files-retention.component';
import {
  RegulatoryFilesPage,
  RegulatoryFilesQuery,
  RegulatorySummary,
  readRegulatoryFiles,
  readRegulatorySummary
} from './regulatory-file.model';
import {
  applicationFixture,
  c0441Fixture,
  fileFixture,
  filesFixture,
  regulatorySummaryFixture
} from './regulatory.fixtures';

type SummaryQuery = { officeId: number | null; quarter: string };

describe('FilesRetentionComponent', () => {
  let fixture: ComponentFixture<FilesRetentionComponent>;
  let component: FilesRetentionComponent;
  let summary: jest.Mock<Observable<Loaded<RegulatorySummary>>, [SummaryQuery]>;
  let files: jest.Mock<Observable<Loaded<RegulatoryFilesPage>>, [RegulatoryFilesQuery]>;
  let saved: jest.Mock<void, [
      FilesView,
      string
    ]>;
  let view: FilesView | null;
  let total: number;
  let hidden: jest.SpyInstance;

  const element = (): HTMLElement => fixture.nativeElement;
  const text = (selector?: string) =>
    (selector ? element().querySelector(selector) : element())!.textContent!.replace(/\s+/g, ' ');
  const lastQuery = () => files.mock.calls.at(-1)![0];

  const ready = (overrides: Record<string, unknown> = {}) =>
    ({
      state: 'ready',
      data: readRegulatorySummary(regulatorySummaryFixture(overrides), { officeId: null, quarter: '' })!
    }) as const;

  beforeEach(() => {
    view = null;
    total = 2;
    hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    summary = jest.fn(({ quarter }: SummaryQuery) => of(ready(quarter ? { c0441: c0441Fixture({ quarter }) } : {})));
    files = jest.fn((query: RegulatoryFilesQuery) => {
      const { q, ...filters } = query;
      const rows = [
        fileFixture(),
        applicationFixture()
      ];
      const size = Math.min(query.limit, Math.max(0, total - query.offset));
      const items = Array.from({ length: size }, (_, index) =>
        index < rows.length ? rows[index] : fileFixture({ fileKey: `LOAN-${1000 + index}`, loanId: 1000 + index })
      );
      const applied = Object.fromEntries(
        Object.entries(filters).filter(
          ([
            ,
            value
          ]) => value !== ''
        )
      );
      return of({
        state: 'ready',
        data: readRegulatoryFiles(filesFixture(items, applied, total), query)!
      } as const);
    });
    saved = jest.fn();
    TestBed.configureTestingModule({
      imports: [
        FilesRetentionComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideRouter([]),
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: OperationsDataService,
          useValue: {
            regulatorySummary: summary,
            regulatoryFiles: files,
            filesView: () => view,
            saveFilesView: saved,
            identity: () => 'user-a'
          }
        }
      ]
    });
  });

  afterEach(() => hidden.mockRestore());

  function show(): void {
    fixture = TestBed.createComponent(FilesRetentionComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('offices', [
      { id: 1, name: 'Head Office' },
      { id: 2, name: 'South' }
    ]);
    fixture.detectChanges();
  }

  it('shows the totals of the server, not of the page', () => {
    show();
    expect(text('[data-tile="completeness"] .figure')).toContain('18');
    expect(text('[data-tile="completeness"] .figure')).toContain('85%');
    // 142 of the 150 documents that need a certificate, without the nine that do not.
    expect(text('[data-tile="certification"] .figure')).toContain('142');
    expect(text('[data-tile="certification"] .figure')).toContain('94%');
    expect(text('[data-tile="cnbv"] .figure')).toContain('50%');
    expect(text('[data-tile="retention"] .figure')).toContain('64');
    expect(text('[data-tile="c0441"] .figure')).toContain('3');
    expect(element().querySelectorAll('tr.mat-mdc-row')).toHaveLength(2);
  });

  it('says that a figure was not reported instead of showing zero', () => {
    summary.mockReturnValue(
      of(
        ready({
          completeness: { total: 21, unknown: 21 },
          certification: { filesWithoutIndex: 21 },
          cnbv: { authorized: true, status: 'UNAVAILABLE', loggedConsultations: 7 },
          c0441: c0441Fixture({ complete: undefined, incomplete: undefined, dataUnknown: 4 })
        })
      )
    );
    show();
    for (const tile of [
      'completeness',
      'certification',
      'cnbv',
      'c0441'
    ]) {
      expect(text(`[data-tile="${tile}"] .figure`)).toContain('filesRetention.notReported');
      expect(element().querySelector(`[data-tile="${tile}"] .meter`)).toBeNull();
    }
    expect(text('[data-tile="cnbv"]')).toContain('filesRetention.cnbv.unavailable');
    expect(text('[data-tile="cnbv"]')).toContain('7');
  });

  it('hides the requests of the CNBV from a user without audit permission', () => {
    summary.mockReturnValue(of(ready({ cnbv: { authorized: false, status: 'UNAVAILABLE' } })));
    show();
    expect(text('[data-tile="cnbv"]')).toContain('filesRetention.cnbv.forbidden');
    expect(element().querySelectorAll('[data-tile="cnbv"] dl div')).toHaveLength(0);
  });

  it('marks R1 to R6 as still to be defined and shows a defined one with its evidence', () => {
    show();
    expect(element().querySelectorAll('.deadlines .undefined')).toHaveLength(6);
    expect(text('.files-card')).toContain('filesRetention.deadlinesNote');

    summary.mockReturnValue(
      of(
        ready({
          deadlines: [
            {
              code: 'R1',
              status: 'OVERDUE',
              description: 'Synthetic report',
              obligation: 'Send it',
              responsibleRole: 'Compliance',
              dueOn: '2026-12-01',
              evidenceAvailable: false
            }
          ]
        })
      )
    );
    component.refresh();
    fixture.detectChanges();
    const deadline = text('.deadline');
    for (const part of [
      'R1',
      'filesRetention.deadlineStatuses.OVERDUE',
      'Synthetic report',
      'Send it',
      'Compliance',
      'filesRetention.withoutEvidence'
    ]) expect(deadline).toContain(part);
    expect(text('.files-card')).not.toContain('filesRetention.deadlinesNote');
  });

  it('reads another quarter without reloading the list and never shows one under the name of the other', () => {
    show();
    expect(component.quarter.value).toBe('2028-Q1');
    files.mockClear();

    component.quarter.setValue('2027-Q4');
    fixture.detectChanges();
    expect(summary).toHaveBeenLastCalledWith({ officeId: null, quarter: '2027-Q4' });
    expect(files).not.toHaveBeenCalled();
    expect(element().querySelector('[data-tile="c0441"]')).toBeTruthy();

    summary.mockReturnValue(of({ state: 'error' }));
    component.quarter.setValue('2027-Q3');
    fixture.detectChanges();
    expect(element().querySelector('[data-tile="c0441"]')).toBeNull();
    expect(text('.c0441-card')).toContain('operations.summaryError');
    // The other figures do not depend on the quarter, so they stay and are marked as stale.
    expect(element().querySelector('[data-tile="completeness"]')).toBeTruthy();
    expect(text()).toContain('operations.summaryStale');
  });

  it('filters on the server and never repeats the summary for it', fakeAsync(() => {
    show();
    summary.mockClear();
    files.mockClear();

    component.filters.controls.legalHold.setValue('YES');
    expect(lastQuery()).toMatchObject({ legalHold: 'YES', offset: 0, limit: 10, orderBy: 'retainUntil' });
    component.filters.controls.q.setValue('SOL');
    component.filters.controls.q.setValue('SOL-26');
    tick(299);
    expect(files).toHaveBeenCalledTimes(1);
    tick(1);
    expect(files).toHaveBeenCalledTimes(2);
    expect(lastQuery()).toMatchObject({ q: 'SOL-26', legalHold: 'YES' });
    expect(summary).not.toHaveBeenCalled();
    discardPeriodicTasks();
  }));

  it('applies the branch to the totals and to the list', () => {
    show();
    component.office.setValue(2);
    expect(summary).toHaveBeenLastCalledWith(expect.objectContaining({ officeId: 2 }));
    expect(lastQuery().officeId).toBe(2);
  });

  it('lists the credits behind the quarter with their credit event', () => {
    show();
    expect(text('table')).not.toContain('creditOrigination.regulatory.c0441.title');
    Array.from(element().querySelectorAll<HTMLButtonElement>('.c0441-card button'))
      .find((button) => button.textContent!.includes('filesRetention.c0441.show'))!
      .click();
    fixture.detectChanges();
    expect(lastQuery()).toMatchObject({ quarter: '2028-Q1', c0441: 'APPLICABLE' });
    expect(text('table')).toContain('creditOrigination.regulatory.c0441.title');
  });

  it('sorts and pages on the server and stops where the server stops', () => {
    total = 30_000;
    show();
    element().querySelector<HTMLElement>('th.mat-column-retainUntil .mat-sort-header-container')!.click();
    expect(lastQuery()).toMatchObject({ orderBy: 'retainUntil', sortOrder: 'DESC', offset: 0 });
    fixture.detectChanges();
    element().querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')!.click();
    expect(lastQuery().offset).toBe(10);
    fixture.detectChanges();
    expect(text('.list-card .card-header')).toContain('filesRetention.fileCount');
    expect(text('.list-card')).toContain('filesRetention.pageLimit');
  });

  it('opens a file by its key, from the link and from the row', () => {
    show();
    const link = element().querySelector<HTMLAnchorElement>('tr.mat-mdc-row a')!;
    expect(link.getAttribute('href')).toBe('/dashboard/files/LOAN-877');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    element().querySelectorAll<HTMLElement>('tr.mat-mdc-row')[1].click();
    expect(navigate).toHaveBeenCalledWith([
      '/dashboard/files',
      'CRM-SOL-26-00900'
    ]);
  });

  it('never shows raw codes or an unmasked identity', () => {
    show();
    for (const code of [
      'CLOSED_OBLIGATIONS_MET',
      'PERIOD_ENDED',
      'MISSING_ITEMS',
      'IN_ORIGINATION'
    ]) expect(text()).not.toContain(` ${code} `);
  });

  it('warns when the population is incomplete', () => {
    summary.mockReturnValue(of(ready({ populationComplete: false })));
    show();
    expect(text()).toContain('filesRetention.populationIncomplete');
  });

  it('warns about an incomplete list on its own, and only once', () => {
    const answer = files.getMockImplementation()!;
    files.mockImplementation((query) =>
      answer(query).pipe(
        map((result) =>
          result.state === 'ready' ? { ...result, data: { ...result.data, populationComplete: false } } : result
        )
      )
    );
    const warnings = () => text().split('filesRetention.populationIncomplete').length - 1;
    show();
    expect(warnings()).toBe(1);

    summary.mockReturnValue(of(ready({ populationComplete: false })));
    component.refresh();
    fixture.detectChanges();
    expect(warnings()).toBe(1);

    summary.mockReturnValue(of({ state: 'forbidden' }));
    component.refresh();
    fixture.detectChanges();
    expect(warnings()).toBe(1);
  });

  it('keeps the page number and the order of the rows on screen when another page or order fails', () => {
    total = 30;
    show();
    const next = () => element().querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')!;
    const range = () => text('.mat-mdc-paginator-range-label').trim();
    const fail = (request: () => void) => {
      const answer = new Subject<Loaded<RegulatoryFilesPage>>();
      files.mockReturnValueOnce(answer);
      request();
      fixture.detectChanges();
      answer.next({ state: 'error' });
      fixture.detectChanges();
    };
    expect(range()).toContain('1 – 10');
    fail(() => next().click());
    expect(lastQuery().offset).toBe(10);
    expect(range()).toContain('1 – 10');
    expect(text()).toContain('filesRetention.listStale');

    next().click();
    fixture.detectChanges();
    expect(range()).toContain('11 – 20');
    const sorted = () => element().querySelector('th[aria-sort="ascending"], th[aria-sort="descending"]')!;
    const before = sorted().getAttribute('aria-sort');
    fail(() => element().querySelector<HTMLElement>('th.mat-column-retainUntil .mat-sort-header-container')!.click());
    expect(lastQuery()).toMatchObject({ sortOrder: 'DESC', offset: 0 });
    expect(range()).toContain('11 – 20');
    expect(sorted().getAttribute('aria-sort')).toBe(before);

    // The next refresh asks for the rows on screen, not for the ones that failed.
    component.refresh();
    expect(lastQuery()).toMatchObject({ sortOrder: 'ASC', offset: 10 });
  });

  it('tells no submission due yet from a number that was not reported', () => {
    const tile = () => text('[data-tile="submissions"] .figure');
    show();
    expect(tile()).toContain('filesRetention.c0441.noneDue');
    for (const submissions of [
      undefined,
      { onTime: 0, nextQuarter: '2028-Q1' }
    ]) {
      summary.mockReturnValue(of(ready({ c0441: c0441Fixture({ submissions }) })));
      component.refresh();
      fixture.detectChanges();
      expect(tile()).toContain('filesRetention.notReported');
      expect(tile()).not.toContain('noneDue');
    }
  });

  it('masks the names of customers where the deployment hides client data', () => {
    const hide = environment.complianceHideClientData;
    environment.complianceHideClientData = true;
    try {
      show();
      expect(text('tbody')).toContain('S******** S******');
      expect(text()).not.toContain('Synthetic Settled');
    } finally {
      environment.complianceHideClientData = hide;
    }
  });

  it('clears everything when the server refuses, and keeps the last figures when a refresh fails', () => {
    show();
    summary.mockReturnValue(of({ state: 'error' }));
    files.mockReturnValue(of({ state: 'error' }));
    component.refresh();
    fixture.detectChanges();
    expect(text()).toContain('operations.summaryStale');
    expect(text()).toContain('filesRetention.listStale');
    expect(element().querySelectorAll('tr.mat-mdc-row')).toHaveLength(2);

    summary.mockReturnValue(of({ state: 'forbidden' }));
    files.mockReturnValue(of({ state: 'forbidden' }));
    component.refresh();
    fixture.detectChanges();
    expect(text()).toContain('filesRetention.forbidden');
    expect(element().querySelector('.tile')).toBeNull();
    expect(element().querySelector('table')).toBeNull();
  });

  it('refreshes once a minute, only while the page is visible', fakeAsync(() => {
    show();
    expect(summary).toHaveBeenCalledTimes(1);
    tick(60_000);
    expect(summary).toHaveBeenCalledTimes(2);
    expect(files).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue(true);
    tick(120_000);
    expect(summary).toHaveBeenCalledTimes(2);
    fixture.destroy();
  }));

  it('goes back to the last page when a refresh leaves the current one empty', () => {
    total = 30;
    show();
    element().querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')!.click();
    fixture.detectChanges();
    element().querySelector<HTMLButtonElement>('.mat-mdc-paginator-navigation-next')!.click();
    expect(lastQuery().offset).toBe(20);
    total = 12;
    component.refresh();
    expect(lastQuery().offset).toBe(10);
  });

  it('returns from a file to the same search, saved for the user who made it', () => {
    show();
    component.filters.controls.creditStatus.setValue('SETTLED');
    fixture.destroy();
    expect(saved).toHaveBeenCalledWith(
      { query: expect.objectContaining({ creditStatus: 'SETTLED' }), quarter: '2028-Q1' },
      'user-a'
    );

    view = {
      query: { ...saved.mock.calls[0][0].query, officeId: 2, offset: 10, limit: 10, sortOrder: 'DESC' },
      quarter: '2028-Q1'
    };
    total = 12;
    files.mockClear();
    show();
    expect(files).toHaveBeenCalledTimes(1);
    expect(lastQuery()).toMatchObject({ creditStatus: 'SETTLED', officeId: 2, offset: 10, sortOrder: 'DESC' });
  });
});
