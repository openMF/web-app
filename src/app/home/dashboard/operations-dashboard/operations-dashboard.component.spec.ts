import { readFileSync } from 'fs';
import { join } from 'path';
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  createComponent
} from '@angular/core';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { OperationsDashboardComponent } from './operations-dashboard.component';
import { Loaded, OperationsDataService } from './operations-data.service';
import { pageFixture, summaryFixture, taskFixture, transitionFixture } from './financial-panel.fixtures';
import {
  PanelHistory,
  PanelSection,
  PanelTask,
  PanelTasksPage,
  TasksQuery,
  readHistory,
  readReport,
  readSummary,
  readTasksPage
} from './operations-task.model';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));
const rows: Record<PanelSection, Record<string, unknown>[]> = {
  PROSPECTS: [
    taskFixture(),
    taskFixture({
      taskKey: 'REGISTRATION-8',
      customerName: 'Second Prospect',
      applicationId: 'SOL-8',
      product: { productName: 'Term deposit', productType: 'DEPOSIT' },
      aging: { daysSinceLastAction: 3, trafficLight: 'YELLOW' },
      references: { prospectId: 8, clientId: null }
    })
  ],
  CREDITS: [
    taskFixture({
      taskKey: 'LOAN-1',
      section: 'CREDITS',
      customerName: 'Credit Customer',
      stage: { code: 'APPROVAL', displayName: 'Approval' },
      references: { clientId: 11, loanId: 1, loanAccountNo: '000000001' },
      aging: { daysSinceLastAction: 7, trafficLight: 'ORANGE' }
    })
  ],
  COLLECTIONS: [
    taskFixture({
      taskKey: 'LOAN-300',
      section: 'COLLECTIONS',
      customerName: 'Arrears Customer',
      stage: { code: 'IN_ARREARS', displayName: 'In arrears' },
      references: { clientId: 30, loanId: 300, loanAccountNo: '000000300' },
      aging: { daysSinceLastAction: 8, trafficLight: 'ORANGE' },
      collection: { status: 'IN_ARREARS', overdueAmount: 150, currencyCode: 'USD', overdueSince: '2026-01-15' },
      sync: { source: 'MIFOS_X', status: 'LIVE', observedAt: null }
    })
  ]
};
const pageFor = (query: TasksQuery): PanelTasksPage =>
  readTasksPage(
    pageFixture(
      rows[query.section].slice(query.offset, query.offset + query.limit),
      { section: query.section, offset: query.offset, limit: query.limit },
      rows[query.section].length
    ),
    query
  )!;
const history = (taskKey: string): PanelHistory =>
  readHistory(
    {
      taskKey,
      transitions: [
        transitionFixture({
          taskKey,
          type: 'PROSPECT_REGISTRATION',
          actionDescription: 'Prospect registered',
          responsible: null,
          responsibleType: 'SYSTEM',
          occurredOn: '2026-01-01T09:00:00Z'
        }),
        transitionFixture({
          taskKey,
          type: 'STAGE_EVENT',
          actionDescription: 'Documents uploaded',
          responsible: 'Prospect',
          occurredOn: '2026-01-05T09:00:00Z'
        }),
        transitionFixture({
          taskKey,
          actionDescription: 'Human review requested',
          responsible: 'Officer',
          occurredOn: '2026-01-09T10:00:00Z'
        })
      ],
      complete: false,
      completeness: [{ source: 'm_loan', status: 'PARTIAL' }]
    },
    taskKey
  )!;

@Component({
  standalone: true,
  imports: [OperationsDashboardComponent],
  template: '<mifosx-operations-dashboard></mifosx-operations-dashboard>',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class OnPushHostComponent {}

describe('Financial panel dashboard', () => {
  let fixture: ComponentFixture<OperationsDashboardComponent>;
  let component: OperationsDashboardComponent;
  let element: HTMLElement;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let identity: string;
  let permissions: Set<string>;
  let hidden: jest.SpyInstance;
  let data: Record<string, jest.Mock>;

  const text = () => element.textContent!.replace(/\s+/g, ' ');
  const button = (label: string | RegExp) =>
    Array.from(element.querySelectorAll('button')).find((item) =>
      typeof label === 'string'
        ? item
            .textContent!.replace(/^\s*(download|refresh)\s*/, '')
            .trim()
            .startsWith(label)
        : label.test(item.textContent!)
    ) as HTMLButtonElement;
  const scoreText = () => {
    const term = Array.from(element.querySelectorAll('.detail-card dt')).find(
      (dt) => dt.textContent!.trim() === 'Parametric score'
    );
    return term?.nextElementSibling?.textContent!.replace(/\s+/g, ' ').trim();
  };
  const render = () => {
    fixture = TestBed.createComponent(OperationsDashboardComponent);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  };

  beforeEach(() => {
    identity = 'tenant-a';
    permissions = new Set([
      'READ_FINANCIAL_PANEL',
      'READ_CLIENT',
      'READ_LOAN'
    ]);
    params = new BehaviorSubject(convertToParamMap({}));
    data = {
      canRead: jest.fn(() => permissions.has('READ_FINANCIAL_PANEL')),
      hasPermission: jest.fn((permission: string) => permissions.has(permission)),
      identity: jest.fn(() => identity),
      scope: jest.fn(() => `${identity}|2026-01-20`),
      staffId: jest.fn(() => 7),
      staff: jest.fn(() => of([{ id: 8, name: 'Bruno Staff' }])),
      summary: jest.fn(() => of({ state: 'ready', data: readSummary(summaryFixture)! })),
      list: jest.fn((query: TasksQuery) => of({ state: 'ready', data: pageFor(query) })),
      lookup: jest.fn(() => of({ state: 'ready', data: null })),
      history: jest.fn((taskKey: string) => of({ state: 'ready', data: history(taskKey) })),
      report: jest.fn(),
      fileRoute: jest.fn((task: PanelTask) => (task.clientId && permissions.has('READ_CLIENT') ? [
              '/clients',
              task.clientId,
              'general'
            ] : null))
    };
    TestBed.configureTestingModule({
      imports: [
        OperationsDashboardComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: OperationsDataService, useValue: data },
        { provide: AuthenticationService, useValue: { isAuthenticated$: new Subject<boolean>() } },
        { provide: SettingsService, useValue: { setBusinessDate: jest.fn() } },
        { provide: ActivatedRoute, useValue: { queryParamMap: params } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', english);
    translate.use('en');
    hidden = jest.spyOn(TestBed.inject(DOCUMENT), 'hidden', 'get').mockReturnValue(false);
  });

  afterEach(() => hidden.mockRestore());

  it('renders three lifecycle steps with their sources, authoritative totals and the ten-day rule', () => {
    render();
    const cards = Array.from(element.querySelectorAll('.lifecycle-card')).map((card) => [
        '.step',
        '.source',
        '.card-title',
        '.count'
      ].map((selector) => card.querySelector(selector)!.textContent!.trim()));
    expect(cards).toEqual([
      [
        'Step 1',
        'Twenty CRM',
        'Prospects',
        '9'
      ],
      [
        'Step 2',
        'Twenty CRM + Mifos X',
        'Credits',
        '7'
      ],
      [
        'Step 3',
        'Mifos X',
        'Collections',
        '5'
      ]
    ]);
    expect(
      Array.from(element.querySelectorAll('.lifecycle-card')[0].querySelectorAll('.aging-legend span')).map((item) =>
        item.textContent!.trim()
      )
    ).toEqual([
      '3 overdue',
      '3 at risk',
      '3 attention'
    ]);
    expect(element.querySelectorAll('.lifecycle-card')[0].querySelectorAll('.segment')).toHaveLength(3);
    expect(element.querySelector('.rule-card')!.textContent).toContain('Prospects exceeding 10 days without action');
    expect(element.querySelector('.rule-card .count')!.textContent!.trim()).toBe('3');
    expect(element.querySelector('.rule-card')!.textContent).toContain('Target: 0');
    expect(text()).toContain('Read only');
    expect(text()).toContain('Twenty CRM + Mifos X synchronization · Synchronized');
    expect(text()).toContain('Synchronization SLA · max 1 min');
    // A LocalDate is a calendar day: it must not move to the previous day in time zones ahead of UTC.
    expect(text()).toContain('Business date Jan 20, 2026');
  });

  it('lists prospects sorted by the server, shows the eleven-day prospect in red and selects it', () => {
    render();
    expect(data.list).toHaveBeenCalledWith(
      expect.objectContaining({ section: 'PROSPECTS', sortOrder: 'DESC', offset: 0 })
    );
    const first = element.querySelector('tbody tr')!;
    expect(first.textContent).toContain('Synthetic Prospect');
    expect(first.querySelector('.age-chip.red')!.textContent!.trim()).toBe('11 days');
    expect(first.textContent).toContain('Action required');
    expect(first.textContent).toContain('Assigned Officer');
    expect(element.querySelector('.detail-card')!.textContent).toContain('11 days without action');
    expect(text()).toContain('2 matching tasks');
  });

  it('switches the list and the stage chips when a lifecycle card is selected', () => {
    render();
    (element.querySelectorAll('.lifecycle-card')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ section: 'CREDITS', stage: null, offset: 0 }));
    const chips = Array.from(element.querySelectorAll('.chips:not(.aging-chips) mat-chip-option')).map((chip) =>
      chip.textContent!.replace(/\d+/g, '').trim()
    );
    expect(chips).toEqual([
      'All',
      'Parametric score',
      'File integration',
      'Credit analysis',
      'Approval',
      'Legal instrumentation',
      'Disbursement'
    ]);
    expect(text()).toContain('Pending credits');
    expect(element.querySelector('.detail-card')!.textContent).toContain('Selected credit');
  });

  it('sends stage, aging, responsible and sort filters to the server and resets paging', () => {
    render();
    button('Action required').click();
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ stage: 'ACTION_REQUIRED', offset: 0 }));
    button('Over 10 days').click();
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ aging: 'RED' }));
    component.responsible.setValue(7);
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ responsibleStaffId: 7 }));
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.sort')!.click();
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ sortOrder: 'ASC' }));
  });

  it('opens over-ten-day prospects from the business-rule card', () => {
    render();
    (element.querySelectorAll('.lifecycle-card')[2] as HTMLButtonElement).click();
    element.querySelector<HTMLButtonElement>('.rule-card')!.click();
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ section: 'PROSPECTS', aging: 'RED' }));
  });

  it('searches on the server after a pause and cancels the stale query', fakeAsync(() => {
    render();
    data.list.mockClear();
    component.search.setValue('SOL');
    tick(100);
    component.search.setValue('SOL-26');
    tick(300);
    expect(data.list).toHaveBeenCalledTimes(1);
    expect(data.list).toHaveBeenCalledWith(expect.objectContaining({ q: 'SOL-26' }));
    fixture.destroy();
    discardPeriodicTasks();
  }));

  it('renders the newest-first timeline, human decisions and the encrypted customer file link', () => {
    render();
    const detail = element.querySelector('.detail-card')!;
    const items = Array.from(detail.querySelectorAll('.timeline li')).map((item) =>
      item.textContent!.replace(/\s+/g, ' ')
    );
    expect(items[0]).toContain('Human review requested');
    expect(items[0]).toContain('Human decision');
    expect(items[0]).toContain('Officer (Twenty CRM user)');
    expect(items[2]).toContain('Prospect registered');
    expect(items[2]).toContain('System (System)');
    expect(detail.querySelectorAll('.decision-badge')).toHaveLength(1);
    expect(detail.textContent).toContain('m_loan · partial');
    expect(detail.textContent).toContain('Business-hour SLAs are pending definition');
    expect(scoreText()).toBe('72 Human review');
    const link = detail.querySelector<HTMLAnchorElement>('a.file-link')!;
    expect(link.textContent).toContain('Open encrypted customer file');
    expect(link.getAttribute('href')).toBe('/clients/70/general');
  });

  it('shows a score outcome outside the BE-01 contract as received instead of guessing a label', () => {
    const task = taskFixture({ score: { state: 'FINALIZED', finalScore: 85, outcome: 'COMMITTEE_PENDING' } });
    data.list.mockImplementation((query: TasksQuery) =>
      of({
        state: 'ready',
        data: readTasksPage(pageFixture([task], { section: query.section, offset: 0, limit: query.limit }, 1), query)!
      })
    );
    render();
    expect(scoreText()).toBe('85 COMMITTEE_PENDING');
  });

  it('hides the score for a deposit prospect and explains a missing customer file', () => {
    render();
    element.querySelectorAll<HTMLButtonElement>('.task-name')[1].click();
    fixture.detectChanges();
    const detail = element.querySelector('.detail-card')!;
    expect(detail.textContent).toContain('Second Prospect');
    expect(detail.textContent).not.toContain('Parametric score');
    expect(detail.querySelector('a.file-link')).toBeNull();
    expect(detail.textContent).toContain('No verified Mifos X customer file is linked to this task.');
  });

  it('does not offer the customer file without client read permission', () => {
    permissions.delete('READ_CLIENT');
    render();
    expect(element.querySelector('a.file-link')).toBeNull();
    expect(element.querySelector('.detail-card')!.textContent).toContain(
      'You do not have permission to open this customer file.'
    );
  });

  it('shows collections from Mifos X with arrears details', () => {
    render();
    (element.querySelectorAll('.lifecycle-card')[2] as HTMLButtonElement).click();
    fixture.detectChanges();
    const detail = element.querySelector('.detail-card')!.textContent!.replace(/\s+/g, ' ');
    expect(detail).toContain('Selected collection');
    expect(detail).toContain('Mifos X · Live');
    expect(detail).toContain('150.00 USD');
    expect(detail).toContain('Lifecycle timeline');
  });

  it('keeps the selected task and its timeline while refreshing the same task', () => {
    render();
    element.querySelectorAll<HTMLButtonElement>('.task-name')[1].click();
    fixture.detectChanges();
    const pending = new Subject<Loaded<PanelHistory>>();
    data.history.mockReturnValueOnce(pending);
    component.refresh();
    fixture.detectChanges();
    expect(component.selected()?.taskKey).toBe('REGISTRATION-8');
    expect(data.history).toHaveBeenLastCalledWith('REGISTRATION-8');
    expect(element.querySelectorAll('.detail-card .timeline li')).toHaveLength(3);
    // The data service never errors: it settles with a failure state and completes.
    pending.next({ state: 'error' });
    pending.complete();
    fixture.detectChanges();
    expect(element.querySelectorAll('.detail-card .timeline li')).toHaveLength(3);
    expect(text()).toContain('Refreshing the history failed. Showing the last successful timeline.');
  });

  it('shows an independent outage for each source and keeps the other data', () => {
    data.summary.mockReturnValue(of({ state: 'error' }));
    render();
    expect(text()).toContain('The summary could not be loaded.');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    data.summary.mockReturnValue(of({ state: 'ready', data: readSummary(summaryFixture)! }));
    data.list.mockReturnValue(of({ state: 'error' }));
    component.refresh();
    fixture.detectChanges();
    expect(text()).toContain('Refreshing the task list failed. Showing the last successful results.');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(element.querySelector('.lifecycle-card .count')!.textContent!.trim()).toBe('9');
  });

  it('reports a missing panel service instead of showing zero', () => {
    data.summary.mockReturnValue(of({ state: 'unavailable' }));
    data.list.mockReturnValue(of({ state: 'unavailable' }));
    render();
    expect(text()).toContain('The financial panel service is unavailable on this server.');
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('.lifecycle-card .count')!.textContent!.trim()).toBe('—');
  });

  it('makes no request without the financial panel permission', () => {
    permissions.clear();
    render();
    expect(text()).toContain('You do not have permission to read the financial panel.');
    expect(data.summary).not.toHaveBeenCalled();
    expect(data.list).not.toHaveBeenCalled();
    expect(element.querySelector('a.file-link')).toBeNull();
    expect(button('Time and motion report')).toBeUndefined();
  });

  it('keeps the paginator and sort button mounted, and focused, while the next page loads', () => {
    render();
    const pending = new Subject<Loaded<PanelTasksPage>>();
    data.list.mockReturnValue(pending);
    const sort = element.querySelector<HTMLButtonElement>('button.sort')!;
    sort.focus();
    sort.click();
    fixture.detectChanges();
    expect(component.listState()).toBe('loading');
    expect(element.querySelector('button.sort')).toBe(sort);
    expect(document.activeElement).toBe(sort);
    component.changePage({ pageIndex: 0, pageSize: 25, length: 2 });
    fixture.detectChanges();
    expect(element.querySelector('mat-paginator')).not.toBeNull();
    pending.next({ state: 'ready', data: pageFor({ section: 'PROSPECTS', offset: 0, limit: 25 } as TasksQuery) });
    fixture.detectChanges();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(document.activeElement).toBe(sort);
  });

  it('drops a pending link lookup when the user changes the query, without a stuck spinner', () => {
    const lookup = new Subject<Loaded<PanelTask | null>>();
    data.lookup.mockReturnValue(lookup);
    params.next(convertToParamMap({ operationsTask: 'prospect:8' }));
    render();
    expect(component.requestState()).toBe('loading');
    component.setStage('NEW');
    fixture.detectChanges();
    expect(lookup.observed).toBe(false);
    expect(component.requestState()).toBe('none');
    expect(element.querySelector('.detail-card .inline-status')).toBeNull();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('clears the previous customer while a different linked task is resolved, and after it fails', () => {
    render();
    expect(component.selected()?.taskKey).toBe('REGISTRATION-7');
    data.lookup.mockReturnValue(of({ state: 'error' }));
    params.next(convertToParamMap({ operationsTask: 'loan:1:approval' }));
    fixture.detectChanges();
    expect(component.selected()).toBeNull();
    expect(component.history()).toBeNull();
    expect(text()).toContain('The linked task could not be loaded. Refresh to retry.');
    expect(element.querySelector('.detail-card h2')).toBeNull();
  });

  it('refreshes the selected timeline even when the list refresh fails', () => {
    render();
    const calls = data.history.mock.calls.length;
    data.list.mockReturnValue(of({ state: 'error' }));
    component.refresh();
    fixture.detectChanges();
    expect(text()).toContain('Refreshing the task list failed. Showing the last successful results.');
    expect(data.history).toHaveBeenCalledTimes(calls + 1);
    expect(data.history).toHaveBeenLastCalledWith('REGISTRATION-7');
  });

  it('keeps a CRM row timeline answered with its loan key across a failed refresh', () => {
    const crm = taskFixture({ taskKey: 'CRM-SOL-W', applicationId: 'SOL-W', customerName: 'Written Back' });
    data.list.mockImplementation((query: TasksQuery) =>
      of({
        state: 'ready',
        data: readTasksPage(pageFixture([crm], { section: query.section, offset: 0, limit: query.limit }, 1), query)!
      })
    );
    data.history.mockImplementation((taskKey: string) =>
      of({
        state: 'ready',
        data: readHistory({ taskKey: 'LOAN-110', transitions: [transitionFixture()], complete: true }, taskKey)!
      })
    );
    render();
    expect(component.history()?.taskKey).toBe('LOAN-110');
    expect(element.querySelectorAll('.detail-card .timeline li')).toHaveLength(1);
    const pending = new Subject<Loaded<PanelHistory>>();
    data.history.mockReturnValueOnce(pending);
    component.refresh();
    fixture.detectChanges();
    // Still the same requested task: the timeline stays while the refresh runs, and after it fails.
    expect(element.querySelectorAll('.detail-card .timeline li')).toHaveLength(1);
    pending.next({ state: 'error' });
    pending.complete();
    fixture.detectChanges();
    expect(element.querySelectorAll('.detail-card .timeline li')).toHaveLength(1);
    expect(text()).toContain('Refreshing the history failed. Showing the last successful timeline.');
  });

  it('searches again for a term typed after a silent reset', fakeAsync(() => {
    render();
    component.search.setValue('SOL-26');
    tick(300);
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'SOL-26' }));
    identity = 'tenant-b';
    (component as unknown as { scopeChanged: () => void }).scopeChanged();
    expect(component.search.value).toBe('');
    const calls = data.list.mock.calls.length;
    component.search.setValue('SOL-26');
    tick(300);
    expect(data.list).toHaveBeenCalledTimes(calls + 1);
    expect(data.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'SOL-26' }));
    fixture.destroy();
    discardPeriodicTasks();
  }));

  it('names the endpoint that is unavailable and keeps the other one', () => {
    data.summary.mockReturnValue(of({ state: 'unavailable' }));
    render();
    expect(text()).toContain('The summary could not be loaded.');
    expect(text()).not.toContain('The financial panel service is unavailable on this server.');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    fixture.destroy();
    data.summary.mockReturnValue(of({ state: 'ready', data: readSummary(summaryFixture)! }));
    data.list.mockReturnValue(of({ state: 'unavailable' }));
    render();
    expect(text()).toContain('The task list could not be loaded. Refresh to retry.');
    expect(text()).not.toContain('The financial panel service is unavailable on this server.');
    expect(element.querySelector('.lifecycle-card .count')!.textContent!.trim()).toBe('9');
  });

  it('leaves a malformed summary section unavailable while the healthy cards keep their counts', () => {
    const summary = JSON.parse(JSON.stringify(summaryFixture)) as typeof summaryFixture;
    summary.sections[0].pending = 99;
    data.summary.mockReturnValue(of({ state: 'ready', data: readSummary(summary)! }));
    render();
    const cards = Array.from(element.querySelectorAll('.lifecycle-card'));
    expect(cards[0].querySelector('.count')!.textContent!.trim()).toBe('—');
    expect(cards[0].textContent).toContain('Unavailable');
    expect(cards[0].textContent).not.toContain('Permission required');
    expect(cards[1].querySelector('.count')!.textContent!.trim()).toBe('7');
    expect(component.section()).toBe('PROSPECTS');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('ignores a staff roster that arrives after the user or tenant changed', () => {
    const rosterA = new Subject<{ id: number; name: string }[]>();
    data.staff.mockReturnValueOnce(rosterA);
    render();
    identity = 'tenant-b';
    data.staff.mockReturnValue(of([{ id: 9, name: 'Tenant B Staff' }]));
    (component as unknown as { scopeChanged: () => void }).scopeChanged();
    rosterA.next([{ id: 8, name: 'Tenant A Staff' }]);
    expect(component.staffOptions()).toEqual([{ id: 9, name: 'Tenant B Staff' }]);

    // Also when the next scope cannot read the panel and returns early.
    const rosterB = new Subject<{ id: number; name: string }[]>();
    data.staff.mockReturnValueOnce(rosterB);
    identity = 'tenant-c';
    (component as unknown as { scopeChanged: () => void }).scopeChanged();
    identity = 'tenant-d';
    permissions.clear();
    (component as unknown as { scopeChanged: () => void }).scopeChanged();
    rosterB.next([{ id: 10, name: 'Tenant C Staff' }]);
    expect(component.staffOptions()).toEqual([]);
  });

  it('shows a resolved linked task and its history even when its section list fails', () => {
    const linked = pageFor({ section: 'CREDITS', offset: 0, limit: 10 } as TasksQuery).items[0];
    data.lookup.mockReturnValue(of({ state: 'ready', data: linked }));
    data.list.mockReturnValue(of({ state: 'error' }));
    params.next(convertToParamMap({ operationsTask: 'loan:1:approval' }));
    render();
    expect(component.section()).toBe('CREDITS');
    expect(text()).toContain('The task list could not be loaded. Refresh to retry.');
    expect(component.selected()?.taskKey).toBe('LOAN-1');
    expect(data.history).toHaveBeenLastCalledWith('LOAN-1');
    expect(element.querySelector('.detail-card h2')!.textContent).toContain('Credit Customer');
    expect(element.querySelectorAll('.detail-card .timeline li')).toHaveLength(3);
  });

  it('opens the first readable section when prospects are not authorized', () => {
    const summary = JSON.parse(JSON.stringify(summaryFixture)) as typeof summaryFixture;
    Object.assign(summary.sections[0], {
      authorized: false,
      pending: null,
      aging: null,
      coverage: ['CREDIT_PROSPECTS_REQUIRE_READ_LOAN']
    });
    data.summary.mockReturnValue(of({ state: 'ready', data: readSummary(summary)! }));
    render();
    expect(component.section()).toBe('CREDITS');
    expect(element.querySelectorAll('.lifecycle-card')[0].getAttribute('aria-disabled')).toBe('true');
    expect(element.querySelectorAll('.lifecycle-card')[0].getAttribute('tabindex')).toBe('-1');
    expect(text()).toContain('Credit prospects require loan read permission');
  });

  it('opens a WEB-1481 loan link as its panel task in that task section', () => {
    const linked = pageFor({ section: 'CREDITS', offset: 0, limit: 10 } as TasksQuery).items[0];
    data.lookup.mockReturnValue(of({ state: 'ready', data: linked }));
    params.next(convertToParamMap({ operationsTask: 'loan:1:approval' }));
    render();
    expect(data.lookup).toHaveBeenCalledWith('LOAN-1');
    expect(component.section()).toBe('CREDITS');
    expect(component.selected()?.taskKey).toBe('LOAN-1');
    expect(data.history).toHaveBeenLastCalledWith('LOAN-1');
  });

  it('reports a missing linked task without selecting another customer', () => {
    params.next(convertToParamMap({ operationsTask: 'prospect:99' }));
    render();
    expect(data.lookup).toHaveBeenCalledWith('REGISTRATION-99');
    expect(text()).toContain('The linked task is not on the financial panel');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(component.selected()).toBeNull();
    expect(element.querySelector('.detail-card h2')).toBeNull();
    element.querySelectorAll<HTMLButtonElement>('.task-name')[1].click();
    fixture.detectChanges();
    expect(element.querySelector('.detail-card h2')!.textContent).toContain('Second Prospect');
    expect(text()).not.toContain('The linked task is not on the financial panel');
  });

  it('explains client activation links, which the panel does not list', () => {
    permissions.add('READ_ENROLLMENT_STATUS');
    params.next(convertToParamMap({ operationsTask: 'enrollment:12:ACTIVATION' }));
    render();
    expect(data.lookup).not.toHaveBeenCalled();
    expect(text()).toContain('Client activation is handled in the client file.');
    expect(component.selected()).toBeNull();
    expect(element.querySelector<HTMLAnchorElement>('.detail-card a')!.getAttribute('href')).toBe(
      '/clients/12/general'
    );
  });

  it('offers the existing activation route independently of the financial panel grant', () => {
    permissions.delete('READ_FINANCIAL_PANEL');
    permissions.add('READ_ENROLLMENT_STATUS');
    params.next(convertToParamMap({ operationsTask: 'enrollment:12:ACTIVATION' }));
    render();
    expect(data.lookup).not.toHaveBeenCalled();
    expect(data.summary).not.toHaveBeenCalled();
    expect(data.list).not.toHaveBeenCalled();
    expect(element.querySelector<HTMLAnchorElement>('a')?.getAttribute('href')).toBe('/clients/12/general');
  });

  it('withholds the activation route without enrollment read permission', () => {
    params.next(convertToParamMap({ operationsTask: 'enrollment:12:ACTIVATION' }));
    render();
    expect(data.lookup).not.toHaveBeenCalled();
    expect(element.querySelector('.detail-card a')).toBeNull();
  });

  it('handles invalid task links without looking up the key or selecting another customer', () => {
    params.next(convertToParamMap({ operationsTask: 'loan:invalid:approval' }));
    render();
    expect(data.lookup).not.toHaveBeenCalled();
    expect(component.selected()).toBeNull();
    expect(text()).toContain('The linked task is not on the financial panel');
  });

  describe('time-and-motion report', () => {
    let click: jest.SpyInstance;
    beforeEach(() => {
      (URL as unknown as { createObjectURL: unknown }).createObjectURL = jest.fn(() => 'blob:report');
      (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = jest.fn();
      click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    });
    afterEach(() => click.mockRestore());

    const report = (count: number) =>
      readReport(
        {
          generatedAt: '2026-01-20T12:00:00Z',
          scope: { from: '2026-01-01', to: '2026-01-20', section: 'PROSPECTS' },
          timeZone: 'UTC',
          totalTransitions: count,
          transitions: Array.from({ length: count }, () => transitionFixture()),
          complete: true,
          completeness: []
        },
        { fromDate: '2026-01-01', toDate: '2026-01-20', section: 'PROSPECTS' }
      )!;

    const open = () => {
      render();
      button('Time and motion report').click();
      fixture.detectChanges();
      component.reportForm.setValue({ fromDate: '2026-01-01', toDate: '2026-01-20', scope: 'section' });
    };

    it('downloads the complete report for the selected scope', () => {
      open();
      data.report.mockReturnValue(of({ state: 'ready', data: report(3) }));
      button('Download CSV').click();
      fixture.detectChanges();
      expect(data.report).toHaveBeenCalledWith({ fromDate: '2026-01-01', toDate: '2026-01-20', section: 'PROSPECTS' });
      expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      expect(click).toHaveBeenCalledTimes(1);
      expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe(
        'time-and-motion-2026-01-01-2026-01-20-prospects.csv'
      );
      expect(text()).toContain('Report downloaded with 3 transitions.');
    });

    it('shows loading, then a refusal for a scope that is too large, without downloading', () => {
      open();
      const pending = new Subject<Loaded<unknown>>();
      data.report.mockReturnValue(pending);
      button('Download CSV').click();
      fixture.detectChanges();
      expect(text()).toContain('Preparing the report');
      expect(button('Download CSV').disabled).toBe(true);
      pending.next({ state: 'tooLarge' });
      fixture.detectChanges();
      expect(text()).toContain('The scope has too many transitions.');
      expect(click).not.toHaveBeenCalled();
    });

    it('validates the date range before requesting', () => {
      open();
      component.reportForm.patchValue({ fromDate: '2026-01-20', toDate: '2026-01-01' });
      button('Download CSV').click();
      fixture.detectChanges();
      expect(data.report).not.toHaveBeenCalled();
      expect(text()).toContain('Choose a start date on or before the end date');
      component.reportForm.patchValue({ fromDate: '2026-01-01', toDate: '2026-06-01' });
      button('Download CSV').click();
      expect(data.report).not.toHaveBeenCalled();
    });

    it('refuses a section the summary marks unauthorized instead of exporting every section', () => {
      const summary = JSON.parse(JSON.stringify(summaryFixture)) as typeof summaryFixture;
      Object.assign(summary.sections[0], { authorized: false, pending: null, aging: null });
      data.summary.mockReturnValue(of({ state: 'ready', data: readSummary(summary)! }));
      data.lookup.mockReturnValue(
        of({ state: 'ready', data: pageFor({ section: 'PROSPECTS', offset: 0, limit: 10 } as TasksQuery).items[0] })
      );
      // A pinned deep link keeps the refused section open.
      params.next(convertToParamMap({ operationsTask: 'prospect:7' }));
      open();
      expect(component.section()).toBe('PROSPECTS');
      button('Download CSV').click();
      fixture.detectChanges();
      expect(data.report).not.toHaveBeenCalled();
      expect(text()).toContain('You do not have permission for this report scope.');
    });

    it('cancels the request when the form closes, so it neither downloads nor allows a second submission', () => {
      open();
      const pending = new Subject<Loaded<unknown>>();
      data.report.mockReturnValue(pending);
      button('Download CSV').click();
      fixture.detectChanges();
      expect(pending.observed).toBe(true);
      component.toggleReport();
      expect(pending.observed).toBe(false);
      expect(component.reportState()).toBe('idle');
      pending.next({ state: 'ready', data: report(3) });
      expect(click).not.toHaveBeenCalled();
    });

    it('drops a report requested under another user or tenant', () => {
      open();
      const pending = new Subject<Loaded<unknown>>();
      data.report.mockReturnValue(pending);
      button('Download CSV').click();
      identity = 'tenant-b';
      data.list.mockReturnValue(new Observable());
      (component as unknown as { scopeChanged: () => void }).scopeChanged();
      expect(pending.observed).toBe(false);
      pending.next({ state: 'ready', data: report(3) });
      expect(click).not.toHaveBeenCalled();
      expect(component.reportResult()).toBeNull();
    });

    it('reports a failed download', () => {
      open();
      data.report.mockReturnValue(of({ state: 'error' }));
      button('Download CSV').click();
      fixture.detectChanges();
      expect(text()).toContain('The report could not be downloaded. Try again.');
    });
  });

  it('refreshes once a visible minute, skips hidden tabs and overlapping requests, and stops when destroyed', fakeAsync(() => {
    render();
    expect(data.summary).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(true);
    tick(60000);
    expect(data.summary).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    const pending = new Subject<Loaded<PanelTasksPage>>();
    data.list.mockReturnValueOnce(pending);
    tick(60000);
    expect(data.summary).toHaveBeenCalledTimes(2);
    expect(data.list).toHaveBeenCalledTimes(2);
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
    tick(60000);
    // A busy list waits for its own request, but never holds back the idle summary.
    expect(data.list).toHaveBeenCalledTimes(2);
    expect(data.summary).toHaveBeenCalledTimes(4);
    pending.next({ state: 'ready', data: pageFor({ section: 'PROSPECTS', offset: 0, limit: 10 } as TasksQuery) });
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
    expect(data.list).toHaveBeenCalledTimes(3);
    fixture.destroy();
    tick(180000);
    expect(data.list).toHaveBeenCalledTimes(3);
    discardPeriodicTasks();
  }));

  it('renders results that arrive after the request under an OnPush host', () => {
    const list = new Subject<Loaded<PanelTasksPage>>();
    data.list.mockReturnValue(list);
    const appRef = TestBed.inject(ApplicationRef);
    const host = createComponent(OnPushHostComponent, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
      hostElement: document.createElement('div')
    });
    appRef.attachView(host.hostView);
    appRef.tick();
    expect(host.location.nativeElement.querySelectorAll('tbody tr')).toHaveLength(0);
    // The response arrives outside any DOM event; signals must schedule the OnPush view themselves.
    list.next({ state: 'ready', data: pageFor({ section: 'PROSPECTS', offset: 0, limit: 10 } as TasksQuery) });
    appRef.tick();
    expect(host.location.nativeElement.querySelectorAll('tbody tr')).toHaveLength(2);
    host.destroy();
  });

  it('cancels in-flight summary and list reads when the new scope cannot read the panel', () => {
    const summary = new Subject();
    const list = new Subject();
    data.summary.mockReturnValue(summary);
    data.list.mockReturnValue(list);
    render();
    expect(summary.observed).toBe(true);
    expect(list.observed).toBe(true);
    identity = 'restricted-user';
    permissions.delete('READ_FINANCIAL_PANEL');
    (component as unknown as { scopeChanged: () => void }).scopeChanged();
    fixture.detectChanges();
    expect(summary.observed).toBe(false);
    expect(list.observed).toBe(false);
    expect(component.summary()).toBeNull();
    expect(component.page()).toBeNull();
    expect(component.selected()).toBeNull();
    expect(text()).toContain('You do not have permission to read the financial panel.');
  });

  it('clears selection and data when the user or tenant changes', () => {
    render();
    expect(component.selected()).not.toBeNull();
    identity = 'tenant-b';
    data.list.mockReturnValue(new Observable());
    (component as unknown as { scopeChanged: () => void }).scopeChanged();
    fixture.detectChanges();
    expect(component.selected()).toBeNull();
    expect(component.page()).toBeNull();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(0);
  });
});
