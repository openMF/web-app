/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Subject, of, throwError } from 'rxjs';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { OrganizationService } from '../organization.service';
import { RunPage, RunRecord } from './run-history';
import {
  FILTER_DEBOUNCE_MS,
  FIRST_RUNS,
  MAX_RUNS,
  STACKED_LAYOUT_QUERY,
  StandingInstructionsHistoryComponent
} from './standing-instructions-history.component';

function run(id: number, client: string, date: string, status: string, extra: Partial<RunRecord> = {}): RunRecord {
  return {
    standingInstructionId: id,
    name: `To loan L-${id} from savings S-${id}`,
    fromClient: { id, displayName: client },
    fromAccountType: { id: 2 },
    fromAccount: { id: id * 10, accountNo: `S-${id}`, productName: 'Basic Savings' },
    toClient: { id, displayName: client },
    toAccountType: { id: 1 },
    toAccount: { id: id * 100, accountNo: `L-${id}`, productName: 'Home Loan' },
    status,
    executionTime: date,
    ...extra
  };
}

const NO_MONEY = 'InsufficientAccountBalance Exception ';

const RUNS: RunRecord[] = [
  run(1, 'Zara Khan', '2026-12-30', 'failed', { errorLog: NO_MONEY }),
  run(1, 'Zara Khan', '2026-12-29', 'failed', { errorLog: NO_MONEY }),
  run(1, 'Zara Khan', '2026-12-28', 'success', { amount: 40 }),
  run(2, 'Bob Patel', '2026-12-20', 'success', { amount: 60 }),
  run(2, 'Bob Patel', '2026-12-10', 'success', { amount: 65 }),
  run(3, 'Maya Verma', '2026-12-15', 'success', { amount: 30 }),
  run(3, 'Maya Verma', '2026-12-14', 'failed', { errorLog: 'Validation exception' })
];

const pageOf = (records: RunRecord[], total = records.length): RunPage => ({
  totalFilteredRecords: total,
  pageItems: records
});

describe('StandingInstructionsHistoryComponent', () => {
  let component: StandingInstructionsHistoryComponent;
  let fixture: ComponentFixture<StandingInstructionsHistoryComponent>;
  const getRuns = jest.fn<(request: Record<string, unknown>) => unknown>();
  const getSetup = jest.fn<(id: number) => unknown>();
  let stacked = false;

  const element = () => fixture.nativeElement as HTMLElement;
  const textOf = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.runs-instruction'));
  const clients = () => rows().map((row) => textOf(row.querySelector('.runs-client')));
  const panel = () => element().querySelector<HTMLElement>('mifosx-instruction-panel');
  const lastRequest = () => getRuns.mock.calls[getRuns.mock.calls.length - 1][0];

  const click = (target: Element) => {
    (target as HTMLElement).click();
    fixture.detectChanges();
  };
  const buttonWith = (root: Element, text: string) =>
    Array.from(root.querySelectorAll('button')).find((button) => textOf(button).includes(text));
  const wait = () => {
    jest.advanceTimersByTime(FILTER_DEBOUNCE_MS);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 30, 10) });
    stacked = false;
    getRuns.mockReset().mockReturnValue(of(pageOf(RUNS)));
    getSetup.mockReset().mockReturnValue(
      of({
        id: 1,
        status: { id: 1, code: 'standingInstructionStatus.active' },
        recurrenceType: { id: 2, code: 'accountTransferRecurrenceType.as.per.dues' },
        instructionType: { id: 1, code: 'standingInstructionType.fixed' },
        amount: 250
      })
    );

    await TestBed.configureTestingModule({
      imports: [
        StandingInstructionsHistoryComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        provideRouter([]),
        DecimalPipe,
        {
          provide: BreakpointObserver,
          useValue: {
            isMatched: (query: string) => stacked && query === STACKED_LAYOUT_QUERY,
            observe: () => of({ matches: false, breakpoints: {} })
          }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              standingInstructionsTemplate: {
                transferTypeOptions: [{ id: 2, code: 'accountTransferType.loan.repayment' }],
                fromAccountTypeOptions: [{ id: 2, code: 'accountType.savings' }]
              }
            })
          }
        },
        { provide: OrganizationService, useValue: { getStandingInstructions: getRuns } },
        { provide: AccountTransfersService, useValue: { getStandingInstructionsData: getSetup } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 30),
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: 2
          }
        },
        {
          provide: Dates,
          useValue: {
            formatDate: (date: Date) =>
              [
                date.getFullYear(),
                date.getMonth() + 1,
                date.getDate()
              ]
                .map((part) => String(part).padStart(2, '0'))
                .join('-'),
            angularToMomentFormat: (format: string) => format.replace(/y/g, 'Y').replace(/d/g, 'D'),
            getMomentLocale: () => 'en'
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();
  });

  afterEach(() => jest.useRealTimers());

  function create(): void {
    fixture = TestBed.createComponent(StandingInstructionsHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('loads the last 90 days on opening, and asks for more than the 10 runs Fineract sends by default', () => {
    create();

    expect(getRuns).toHaveBeenCalledTimes(1);
    expect(lastRequest()).toMatchObject({
      fromDate: '2026-10-02',
      toDate: '2026-12-31',
      dateFormat: 'yyyy-MM-dd',
      orderBy: 'atsih.id',
      sortOrder: 'DESC',
      offset: 0,
      limit: FIRST_RUNS
    });
  });

  it('keeps the runs of the last day, and drops those of the day after that Fineract may add', () => {
    getRuns.mockReturnValue(
      of(
        pageOf([
          run(1, 'Zara Khan', '2026-12-31', 'success', { amount: 1 }),
          run(1, 'Zara Khan', '2026-12-30', 'failed')
        ])
      )
    );
    create();

    expect(textOf(rows()[0])).toContain('30 December 2026');
    expect(rows()[0].querySelector('.strip-slot:last-child .strip-failed')).not.toBeNull();
    expect(element().querySelector('.runs-notice')).toBeNull();
  });

  it('ends the period today when the business date is behind, and at the business date when it is ahead', () => {
    jest.setSystemTime(new Date(2027, 0, 20, 10));
    getRuns.mockReturnValue(of(pageOf([run(1, 'Zara Khan', '2027-01-20', 'failed')])));
    create();

    expect(lastRequest()).toMatchObject({ fromDate: '2026-10-23', toDate: '2027-01-21' });
    expect(clients()).toEqual(['Zara Khan']);
    expect(component.maxDate).toEqual(new Date(2027, 0, 20));
    component.periodControl.setValue('CUSTOM');
    expect(component.rangeForm.value.toDate).toEqual(new Date(2027, 0, 20));

    jest.setSystemTime(new Date(2026, 11, 1, 10));
    create();
    expect(lastRequest()).toMatchObject({ toDate: '2026-12-31' });
    expect(component.maxDate).toEqual(new Date(2026, 11, 30));
  });

  it('shows one row for each standing instruction, failing ones first', () => {
    create();

    expect(clients()).toEqual([
      'Zara Khan',
      'Maya Verma',
      'Bob Patel'
    ]);
    expect(textOf(rows()[0])).toContain('standingInstructionRuns.lastFailedInARow');
    expect(textOf(rows()[0])).toContain('standingInstructionRuns.reason.NOT_ENOUGH_MONEY');
    expect(textOf(rows()[2])).toContain('125.00');
    expect(rows()[0].querySelectorAll('.strip-slot')).toHaveLength(90);
    expect(rows()[0].querySelectorAll('.strip-failed')).toHaveLength(2);
    expect(rows()[0].querySelector('.strip-slot:last-child').getAttribute('title')).toContain('30 December 2026');
  });

  it('counts the instructions of each state and filters by it', () => {
    create();
    const tiles = Array.from(element().querySelectorAll('.runs-tile'));
    expect(tiles.map((tile) => textOf(tile.querySelector('.runs-tile-count')))).toEqual([
      '3',
      '1',
      '1',
      '1'
    ]);

    click(tiles[1]);

    expect(clients()).toEqual(['Zara Khan']);
    expect(tiles[1].getAttribute('aria-pressed')).toBe('true');
    expect(getRuns).toHaveBeenCalledTimes(1);
  });

  it('searches by client and account without asking Fineract again', () => {
    create();

    component.searchControl.setValue('l-2');
    wait();
    expect(clients()).toEqual(['Bob Patel']);

    component.searchControl.setValue('nobody');
    wait();
    expect(clients()).toEqual([]);
    click(buttonWith(element().querySelector('.runs-message'), 'labels.buttons.Clear filters'));
    wait();
    expect(clients()).toHaveLength(3);
    expect(lastRequest()).toMatchObject({ clientId: '', transferType: '' });
  });

  it('sends the other filters to Fineract, and the account ID only with an account type', () => {
    create();
    const { clientId, fromAccountType, fromAccountId } = component.requestForm.controls;
    expect(fromAccountId.disabled).toBe(true);

    clientId.setValue('35');
    fromAccountType.setValue(2);
    fromAccountId.setValue('20');
    wait();
    expect(getRuns).toHaveBeenCalledTimes(2);
    expect(lastRequest()).toMatchObject({ clientId: '35', fromAccountType: 2, fromAccountId: '20' });

    fromAccountType.setValue('');
    wait();
    expect(lastRequest()).not.toHaveProperty('fromAccountId');
  });

  it('loads another period, and custom dates once both are valid', () => {
    create();
    component.periodControl.setValue(30);
    expect(lastRequest()).toMatchObject({ fromDate: '2026-12-01', toDate: '2026-12-31' });

    component.periodControl.setValue('CUSTOM');
    fixture.detectChanges();
    expect(getRuns).toHaveBeenCalledTimes(2);
    expect(component.rangeForm.value).toEqual({ fromDate: new Date(2026, 11, 1), toDate: new Date(2026, 11, 30) });

    component.rangeForm.controls.fromDate.setValue(null);
    expect(getRuns).toHaveBeenCalledTimes(2);
    component.rangeForm.controls.fromDate.setValue(new Date(2026, 10, 1));
    expect(lastRequest()).toMatchObject({ fromDate: '2026-11-01', toDate: '2026-12-31' });
  });

  it('starts custom dates with the period that is still loading', () => {
    const first = new Subject<RunPage>();
    getRuns.mockReturnValueOnce(first);
    create();
    component.periodControl.setValue('CUSTOM');
    expect(component.rangeForm.value).toEqual({ fromDate: new Date(2026, 9, 2), toDate: new Date(2026, 11, 30) });
    first.next(pageOf(RUNS));
    first.complete();
    fixture.detectChanges();
    expect(clients()).toHaveLength(3);

    const second = new Subject<RunPage>();
    getRuns.mockReturnValueOnce(second);
    component.periodControl.setValue(30);
    component.periodControl.setValue('CUSTOM');
    expect(component.rangeForm.value).toEqual({ fromDate: new Date(2026, 11, 1), toDate: new Date(2026, 11, 30) });
    expect(second.observed).toBe(true);
    expect(getRuns).toHaveBeenCalledTimes(2);
  });

  /** Answers like a Fineract that has `total` runs, each of its own instruction, and sends at most `cap` at a time. */
  const serveRuns = (total: number, cap: number) =>
    getRuns.mockImplementation(({ offset, limit }) => {
      const start = offset as number;
      const count = Math.max(0, Math.min(limit as number, cap, total - start));
      const records = Array.from({ length: count }, (_, index) =>
        run(start + index + 1, `Client ${start + index + 1}`, '2026-12-01', 'success')
      );
      return of(pageOf(records, total));
    });
  const requestedPages = () =>
    getRuns.mock.calls.map(([{ offset, limit }]) => [
      offset,
      limit
    ]);

  it('loads every page when Fineract sends fewer runs than asked for', () => {
    serveRuns(250, 100);
    create();

    expect(requestedPages()).toEqual([
      [
        0,
        FIRST_RUNS
      ],
      [
        100,
        100
      ],
      [
        200,
        50
      ]
    ]);
    expect(component.healthCounts().ALL).toBe(250);
    expect(element().querySelector('.runs-notice')).toBeNull();
  });

  it('joins the pages in order, whichever arrives first', () => {
    const second = new Subject<RunPage>();
    const third = new Subject<RunPage>();
    const success = run(1, 'Zara Khan', '2026-12-30', 'success');
    const failure = run(1, 'Zara Khan', '2026-12-30', 'failed');
    getRuns
      .mockReturnValueOnce(of(pageOf([run(2, 'Bob Patel', '2026-12-30', 'success')], 3)))
      .mockReturnValueOnce(second)
      .mockReturnValueOnce(third);
    create();

    third.next(pageOf([success], 3));
    third.complete();
    second.next(pageOf([failure], 3));
    second.complete();

    expect(component.healthCounts()).toMatchObject({ ALL: 2, FAILING: 1, RECOVERED: 0 });
  });

  it('loads every page with the filters of the first one', () => {
    const first = new Subject<RunPage>();
    getRuns.mockReturnValueOnce(first);
    create();

    component.requestForm.controls.clientId.setValue('35');
    first.next(pageOf(RUNS, RUNS.length + 1));
    expect(getRuns).toHaveBeenCalledTimes(2);
    expect(lastRequest()).toMatchObject({ clientId: '', offset: RUNS.length });

    wait();
    expect(lastRequest()).toMatchObject({ clientId: '35', offset: 0 });
  });

  it('says so when a period has more runs than it loads', () => {
    serveRuns(MAX_RUNS + 1, FIRST_RUNS);
    create();

    expect(getRuns).toHaveBeenCalledTimes(MAX_RUNS / FIRST_RUNS);
    expect(component.healthCounts().ALL).toBe(MAX_RUNS);
    expect(textOf(element().querySelector('.runs-notice'))).toContain('standingInstructionRuns.truncated');
  });

  it('fails as a whole when a later page fails', () => {
    getRuns
      .mockReturnValueOnce(of(pageOf(RUNS, RUNS.length + 1)))
      .mockReturnValueOnce(throwError(() => new Error('down')));
    create();

    expect(clients()).toEqual([]);
    expect(element().querySelector('.runs-message[role="alert"]')).not.toBeNull();
  });

  it('ignores the answer to a period that was changed meanwhile', () => {
    const slow = new Subject<RunPage>();
    getRuns.mockReturnValueOnce(slow);
    create();
    expect(element().querySelector('mat-progress-bar')).not.toBeNull();

    component.periodControl.setValue(30);
    slow.next(pageOf([run(9, 'Late Answer', '2026-12-01', 'failed')]));
    fixture.detectChanges();

    expect(clients()).not.toContain('Late Answer');
    expect(element().querySelector('mat-progress-bar')).toBeNull();
  });

  it('offers to try again when loading fails', () => {
    getRuns.mockReturnValueOnce(throwError(() => new Error('down')));
    create();
    expect(clients()).toEqual([]);

    click(buttonWith(element().querySelector('[role="alert"]'), 'labels.buttons.Retry'));

    expect(clients()).toHaveLength(3);
  });

  it('says when nothing ran in the period', () => {
    getRuns.mockReturnValue(of(pageOf([])));
    create();

    expect(textOf(element().querySelector('.runs-message'))).toBe('standingInstructionRuns.empty');
  });

  it('pages the instructions', () => {
    getRuns.mockReturnValue(
      of(pageOf(Array.from({ length: 30 }, (_, index) => run(index + 1, `Client ${index}`, '2026-12-01', 'success'))))
    );
    create();
    expect(rows()).toHaveLength(25);

    click(element().querySelector('.mat-mdc-paginator-navigation-next'));
    expect(rows()).toHaveLength(5);

    component.filterByHealth('WORKING');
    fixture.detectChanges();
    expect(rows()).toHaveLength(25);
  });

  describe('bringing the details panel into view', () => {
    const scrollIntoView = jest.fn();

    beforeEach(() => {
      scrollIntoView.mockClear();
      Element.prototype.scrollIntoView = scrollIntoView;
    });

    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('scrolls to the panel where it is below the list, but not when it closes', () => {
      stacked = true;
      create();

      click(rows()[0]);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(panel());

      click(rows()[0]);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('leaves the page where it is when the panel is beside the list', () => {
      create();
      click(rows()[0]);

      expect(panel()).not.toBeNull();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  describe('details panel', () => {
    beforeEach(() => {
      create();
      click(rows()[0]);
    });

    it('opens and closes with a click on the row', () => {
      expect(textOf(panel().querySelector('h3'))).toBe('Zara Khan');
      expect(rows()[0].getAttribute('aria-pressed')).toBe('true');

      click(rows()[0]);
      expect(panel()).toBeNull();
    });

    it('tells why the instruction fails, since when, and what to do', () => {
      const problem = textOf(panel().querySelector('.panel-problem'));

      expect(problem).toContain('standingInstructionRuns.reason.NOT_ENOUGH_MONEY');
      expect(problem).toContain('standingInstructionRuns.failingSince: 29 December 2026');
      expect(problem).toContain('standingInstructionRuns.advice.NOT_ENOUGH_MONEY');
      expect(problem).toContain('InsufficientAccountBalance Exception');
    });

    it('has no problem to tell when the last run succeeded', () => {
      click(rows()[2]);
      expect(panel().querySelector('.panel-problem')).toBeNull();
    });

    it('links both accounts and the instruction', () => {
      expect(Array.from(panel().querySelectorAll('a')).map((link) => link.getAttribute('href'))).toEqual([
        '/clients/1/savings-accounts/10/general',
        '/clients/1/loans-accounts/100/general',
        '/clients/1/standing-instructions/1/view'
      ]);
    });

    it('joins equal runs in a row until every run is asked for', () => {
      expect(panel().querySelectorAll('.panel-run')).toHaveLength(2);
      click(buttonWith(panel(), 'standingInstructionRuns.showEveryRun'));
      expect(panel().querySelectorAll('.panel-run')).toHaveLength(3);
    });

    it('shows the setup, and loads it again for another instruction', () => {
      expect(textOf(panel().querySelector('dl'))).toContain('250.00');
      expect(getSetup).toHaveBeenLastCalledWith(1);

      click(rows()[1]);
      expect(getSetup).toHaveBeenLastCalledWith(3);
    });

    it('offers to load the setup again when that fails', () => {
      getSetup.mockReturnValueOnce(throwError(() => new Error('down')));
      click(rows()[2]);
      expect(panel().querySelector('dl')).toBeNull();

      click(buttonWith(panel(), 'labels.buttons.Retry'));
      expect(panel().querySelector('dl')).not.toBeNull();
    });
  });

  it('shows a partial run as partial, not as failed, and counts the amount it moved', () => {
    getRuns.mockReturnValue(
      of(
        pageOf([
          run(1, 'Zara Khan', '2026-12-30', 'partial', { amount: 150 }),
          run(1, 'Zara Khan', '2026-12-29', 'success', { amount: 256.28 }),
          run(1, 'Zara Khan', '2026-12-28', 'failed', { errorLog: NO_MONEY })
        ])
      )
    );
    create();

    expect(component.healthCounts()).toEqual({ ALL: 1, FAILING: 0, RECOVERED: 1, WORKING: 0 });
    expect(component.runCounts()).toEqual({ total: 3, failed: 1, partial: 1, succeeded: 1 });
    expect(textOf(element().querySelector('.runs-summary-text'))).toContain('labels.catalogs.Partial: 1');
    expect(textOf(rows()[0].querySelector('.runs-outcome-partial'))).toBe('labels.catalogs.Partial');
    expect(textOf(rows()[0])).toContain('406.28');
    expect(rows()[0].querySelector('.strip-slot:last-child .strip-partial')).not.toBeNull();
    expect(rows()[0].querySelector('.strip-slot:last-child').getAttribute('title')).toContain(
      'labels.catalogs.Partial'
    );

    click(rows()[0]);
    expect(panel().querySelector('.panel-problem')).toBeNull();
    const partialRuns = panel().querySelectorAll('.panel-run-partial');
    expect(partialRuns).toHaveLength(1);
    expect(textOf(partialRuns[0])).toContain('labels.catalogs.Partial');
    expect(textOf(partialRuns[0])).toContain('150.00');
  });

  it('leaves the partial count out of the summary when no run was partial', () => {
    create();

    expect(textOf(element().querySelector('.runs-summary-text'))).not.toContain('labels.catalogs.Partial');
  });
});
