/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { By } from '@angular/platform-browser';

import { TreasuryHarness, readable } from '../testing/treasury-harness';
import { REPORT_SUMMARY } from '../testing/treasury-report.fixtures';
import { BATCH, DAY, RUNS, STATUS, refusal } from '../testing/treasury.fixtures';
import { DASHBOARD_REFRESH_MS, TreasuryDashboardComponent } from './treasury-dashboard.component';

const P = '/processing';
const TODAY = '/reports/summary';
const MOVEMENTS = { ...REPORT_SUMMARY, fromDate: '2026-12-28' };
const page = (...pageItems: object[]) => ({ totalFilteredRecords: pageItems.length, pageItems });

describe('TreasuryDashboardComponent', () => {
  let screen: TreasuryHarness;
  let hidden: jest.SpyInstance;

  async function open(status: object = STATUS, query = '', day: object = page(DAY)) {
    screen = await TreasuryHarness.open(query, ['READ_TREASURY']);
    screen.answer('/currencies', { selectedCurrencyOptions: [{ code: 'MXN' }] });
    screen.answer(TODAY, MOVEMENTS);
    screen.answer(`${P}/status`, status);
    screen.answer(`${P}/days`, day);
    screen.answer(`${P}/runs`, RUNS);
  }
  const batches = (body: object = page(BATCH)) => screen.answer(`${P}/batches`, body).params.toString();
  const component = () =>
    screen.router.fixture.debugElement.query(By.directive(TreasuryDashboardComponent))
      .componentInstance as TreasuryDashboardComponent;
  const card = (title: string) =>
    Array.from(screen.element.querySelectorAll('.cards li'))
      .map(readable)
      .find((text) => text.includes(title));
  const panelElement = (title: string) =>
    Array.from(screen.element.querySelectorAll('mat-card')).find((element) => readable(element).startsWith(title));
  const panel = (title: string) => {
    const element = panelElement(title);
    return element && readable(element);
  };
  const links = (element?: Element) =>
    Array.from(element?.querySelectorAll('a') ?? []).map((link) => link.getAttribute('href'));
  const integration = (changes: object) => ({ ...STATUS, integration: { ...STATUS.integration, ...changes } });

  beforeEach(() => (hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false)));
  afterEach(() => {
    screen.http.verify();
    hidden.mockRestore();
  });

  it('shows the figures of the backend with what they cover', async () => {
    await open();
    batches();

    expect(card('Pending authorization')).toMatch(/35 Batches of today, .* Not sent on earlier dates: 4/);
    expect(card('Authorized, awaiting transmission')).toContain(' 2 ');
    expect(card('Rejected or failed batches')).toContain('6 Rejected 7 Failed');
    expect(card('Requiring reconciliation')).toContain(' 0 ');
    expect(card('Open processing issues')).toContain(' 9 ');
  });

  it('does not present an unknown figure as zero', async () => {
    await open();
    batches();

    expect(card('Pending bank responses')).toContain('Not available Sent batches');
    expect(card('Pending bank responses')).toContain('Unknown outcome: Not available');
  });

  it('leads from every figure to its records', async () => {
    await open();
    batches();

    expect(Array.from(screen.element.querySelectorAll('.cards li')).map((element) => links(element))).toEqual([
      ['/organization/treasury/authorizations'],
      ['/organization/treasury/processing/batches'],
      ['/organization/treasury/processing/batches'],
      ['/organization/treasury/processing/batches'],
      ['/organization/treasury/reconciliation'],
      ['/organization/treasury/processing/issues']
    ]);
  });

  it('shows open discrepancies, also when the backend does not count them', async () => {
    await open({ ...STATUS, operations: { connections: [], openDiscrepancies: 11 } });
    batches();
    expect(card('Requiring reconciliation')).toContain('Open discrepancies: 11');

    component().refresh();
    screen.answer(TODAY, MOVEMENTS);
    screen.answer(`${P}/status`, { ...STATUS, operations: { connections: [], openDiscrepancies: null } });
    screen.answer(`${P}/days`, page(DAY));
    screen.answer(`${P}/runs`, RUNS);
    batches();
    expect(card('Requiring reconciliation')).toContain('Open discrepancies: Not available');
  });

  describe('transactions of today', () => {
    it('shows the totals of the report service by currency and owner', async () => {
      await open();
      batches();

      const today = panel('Transactions of today');
      expect(today).toContain('28 December 2026');
      expect(today).toContain('Transactions: 4');
      expect(today).toMatch(/MXN Customer funds Incoming 1 50\.25 MXN/);
      expect(today).toMatch(/USD Customer funds Outgoing 1 7\.25 USD/);
      expect(links(panelElement('Transactions of today'))).toEqual([
        '/organization/treasury/daily',
        '/organization/treasury/reports'
      ]);
    });

    it('keeps the last totals when they cannot be read again', async () => {
      await open();
      batches();
      component().refresh();
      screen.fail(TODAY, 500);
      screen.answer(`${P}/status`, STATUS);
      screen.answer(`${P}/days`, page(DAY));
      screen.answer(`${P}/runs`, RUNS);
      batches();

      expect(panel('Transactions of today')).toContain('The information could not be loaded.');
      expect(panel('Transactions of today')).toContain('50.25 MXN');
    });
  });

  describe('integrations', () => {
    it.each([
      [
        'without a configuration',
        { environment: null, problems: ['NOT_CONFIGURED'] },
        'Not configured'
      ],
      [
        'switched off',
        { environment: 'PRODUCTION', problems: ['TRANSMISSION_DISABLED'] },
        'Switched off'
      ],
      [
        'with a problem',
        { environment: 'PRODUCTION', problems: ['EXCHANGE_NOT_INSTALLED'] },
        'Unavailable'
      ],
      [
        'for tests',
        { problems: [] },
        'Test environment'
      ],
      [
        'for production',
        { environment: 'PRODUCTION', problems: [] },
        'Set up for production Set up for production. This does not confirm that the bank is answering.'
      ]
    ])('describes Host-to-Host %s', async (_, changes, expected) => {
      await open(integration(changes));
      batches();

      expect(panel('Banorte Host-to-Host')).toContain(expected);
    });

    it('names what keeps the bank from being reached', async () => {
      await open();
      batches();

      expect(panel('Banorte Host-to-Host')).toContain('The file exchange is not installed on the server.');
      expect(panel('STP (SPEI)')).toContain('Switched off');
    });

    it('does not call an agent working because it is scheduled', async () => {
      await open();
      batches();

      expect(panel('Treasury agent')).toContain('No executions yet Configured to run every 15 minutes');
      expect(panel('Treasury agent')).toContain('Last successful execution None yet');
      expect(panel('Daily processing')).toContain('Not scheduled');
      expect(panel('Daily processing')).toContain('27 December 2026 · Completed with exceptions');
    });

    it('shows the last execution of the agent', async () => {
      const run = { ...RUNS.pageItems[0], job: 'AGENT_CYCLE', status: 'FAILED' };
      await open({ ...STATUS, jobs: [{ ...STATUS.jobs[0], lastAttempt: run }] });
      batches();

      expect(panel('Treasury agent')).toContain('Failed');
      expect(panel('Daily processing')).toContain('Unavailable');
    });
  });

  it('separates the money of a day by kind and by currency, without adding it up', async () => {
    await open();
    batches();

    expect(panel('Customer funds')).toMatch(/Referenced deposit 510\.10 MXN .* Referenced deposit 41\.00 USD/);
    expect(panel('Entity funds')).toContain('SUPPLIER_PAYMENTS 20.25 MXN Transactions: 1 · Authorized · Draft');
    expect(panel('Credit accessories')).toContain('No transactions');
    expect(panel('STP STP incoming')).toContain('320.00 MXN');
    expect(panel('Administrative')).toBeUndefined();
    expect(screen.text()).not.toContain('551.10');
  });

  it('says that no day was closed yet', async () => {
    await open(STATUS, '', page());
    batches();

    expect(screen.text()).toContain('No business date has been closed yet.');
  });

  it('lists the daily batches, filtered, sorted and paged by the server', async () => {
    await open(STATUS, '?classification=ENTITY&processingStatus=FAILED&businessDate=2026-12-28&sort=amount&page=1');

    expect(Object.fromEntries(new URLSearchParams(batches()))).toEqual({
      daily: 'true',
      classification: 'ENTITY',
      processingStatus: 'FAILED',
      businessDate: '2026-12-28',
      offset: '25',
      limit: '25',
      orderBy: 'amount',
      sortOrder: 'DESC'
    });
    expect(screen.text()).toContain('LOT-20261228-000100');
    expect(screen.text()).toContain('77.70 USD');
    expect(screen.element.querySelector('a[href*="/batches/16"]')).not.toBeNull();
  });

  it('goes back to the last page with batches when the current one is empty', async () => {
    await open(STATUS, '?page=3&currencyCode=MXN');
    batches({ totalFilteredRecords: 26, pageItems: [] });
    await screen.settle();
    expect(batches({ totalFilteredRecords: 26, pageItems: [BATCH] })).toContain('offset=25');

    component().refresh();
    screen.answer(TODAY, MOVEMENTS);
    screen.answer(`${P}/status`, STATUS);
    screen.answer(`${P}/days`, page(DAY));
    screen.answer(`${P}/runs`, RUNS);
    batches({ totalFilteredRecords: 0, pageItems: [] });
    await screen.settle();
    expect(batches({ totalFilteredRecords: 0, pageItems: [] })).toContain('currencyCode=MXN&daily=true&offset=0');
    expect(screen.url).not.toContain('page=');
  });

  it('can list the batches outside the daily process too', async () => {
    await open();
    batches();

    component().filters.controls.scope.setValue('ALL');
    await screen.settle(350);

    expect(batches()).toBe('offset=0&limit=25&orderBy=createdAt&sortOrder=DESC');
  });

  it('keeps the other parts when one of them fails', async () => {
    await open();
    screen.fail(`${P}/batches`, 500);

    expect(card('Pending authorization')).toContain('35');
    expect(screen.text()).toContain('The information could not be loaded.');

    screen.button('Retry')!.click();
    batches();
    expect(screen.text()).not.toContain('could not be loaded');
  });

  describe('for users of a branch', () => {
    const count = (status: string, totalFilteredRecords: number) =>
      screen.answer(
        '/authorizations',
        { totalFilteredRecords, pageItems: [] },
        (request) => request.params.get('status') === status
      );

    beforeEach(async () => {
      screen = await TreasuryHarness.open('', ['READ_TREASURY']);
      screen.fail('/currencies', 403);
      screen.answer(TODAY, MOVEMENTS);
      screen.fail(`${P}/status`, 403, refusal('head.office.required'));
      expect(count('PENDING_CHECKER', 12).params.get('limit')).toBe('1');
      count('PENDING_EXCEPTION', 3);
    });

    it('shows the requests of their branch instead', () => {
      expect(screen.text()).toContain('for head office users only');
      expect(card('Pending authorization')).toContain('12');
      expect(card('Pending executive approval')).toContain('3');
      expect(screen.text()).not.toContain('Integration status');
    });

    it('shows the transactions of their branch, without the summary of the whole entity', () => {
      expect(panel('Transactions of today')).toContain('50.25 MXN');
      expect(links(panelElement('Transactions of today'))).toEqual(['/organization/treasury/reports']);
    });

    it('asks for the counts again once, whatever becomes of the status', () => {
      component().refresh();
      screen.answer(TODAY, MOVEMENTS);
      screen.fail(`${P}/status`, 500);
      count('PENDING_CHECKER', 13);
      count('PENDING_EXCEPTION', 4);
      expect(card('Pending authorization')).toContain('13');
      expect(card('Pending executive approval')).toContain('4');

      component().refresh();
      screen.answer(TODAY, MOVEMENTS);
      count('PENDING_CHECKER', 14);
      count('PENDING_EXCEPTION', 5);
      screen.fail(`${P}/status`, 403, refusal('head.office.required'));
      screen.router.detectChanges();
      screen.http.expectNone(() => true);
      expect(card('Pending authorization')).toContain('14');
    });

    it('says that the counts could not be loaded and keeps the last ones', () => {
      component().refresh();
      screen.answer(TODAY, MOVEMENTS);
      screen.fail(`${P}/status`, 500);
      const [
        checker,
        exception
      ] = [
        'PENDING_CHECKER',
        'PENDING_EXCEPTION'
      ].map((status) => screen.request('/authorizations', (request) => request.params.get('status') === status));
      checker.flush('{}', { status: 500, statusText: 'Error' });
      expect(exception.cancelled).toBe(true);

      expect(screen.text()).toContain('The information could not be loaded.');
      expect(card('Pending authorization')).toContain('12');
    });
  });

  describe('refresh', () => {
    beforeEach(() =>
      jest.useFakeTimers({ doNotFake: [
          'nextTick',
          'queueMicrotask',
          'setImmediate'
        ] })
    );
    afterEach(() => jest.useRealTimers());

    it('asks again after a while, but not while an answer is on its way', async () => {
      await open();
      batches();
      jest.advanceTimersByTime(DASHBOARD_REFRESH_MS);
      const waiting = [
        `${P}/status`,
        `${P}/days`,
        `${P}/runs`,
        `${P}/batches`,
        TODAY
      ].map((path) => screen.request(path));

      jest.advanceTimersByTime(DASHBOARD_REFRESH_MS / 4);
      component().refresh();
      screen.http.expectNone(() => true);

      waiting[0].flush(JSON.stringify({ ...STATUS, figures: { ...STATUS.figures, pendingAuthorizationBatches: 36 } }));
      waiting.slice(1, 4).forEach((request) => request.flush(JSON.stringify(page())));
      waiting[4].flush(JSON.stringify(MOVEMENTS));
      screen.router.detectChanges();
      expect(card('Pending authorization')).toContain('36');
    });

    it('rests while the page is hidden and catches up when it returns', async () => {
      await open();
      batches();
      hidden.mockReturnValue(true);
      jest.advanceTimersByTime(DASHBOARD_REFRESH_MS * 3);
      screen.http.expectNone(() => true);

      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));

      screen.answer(TODAY, MOVEMENTS);
      screen.answer(`${P}/status`, STATUS);
      screen.answer(`${P}/days`, page(DAY));
      screen.answer(`${P}/runs`, RUNS);
      batches();
    });

    it('stops with the screen', async () => {
      await open();
      const last = screen.request(`${P}/batches`);
      screen.router.fixture.destroy();
      expect(last.cancelled).toBe(true);

      jest.advanceTimersByTime(DASHBOARD_REFRESH_MS * 2);
      screen.http.expectNone(() => true);
    });

    it('keeps the last figures when a refresh fails', async () => {
      await open();
      batches();
      component().refresh();
      screen.answer(TODAY, MOVEMENTS);
      screen.fail(`${P}/status`, 500);
      screen.answer(`${P}/days`, page(DAY));
      screen.answer(`${P}/runs`, RUNS);
      batches();

      expect(card('Pending authorization')).toContain('35');
      expect(screen.text()).toContain('The last information received is still shown.');
    });
  });
});
