/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpRequest } from '@angular/common/http';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { By } from '@angular/platform-browser';

import * as files from 'app/core/utils/file-download.utils';
import { TreasuryHarness, readable } from '../testing/treasury-harness';
import { REPORT_OPTIONS, REPORT_ROW, REPORT_SUMMARY } from '../testing/treasury-report.fixtures';
import { refusal } from '../testing/treasury.fixtures';
import { TreasuryReportsComponent } from './treasury-reports.component';

const FILTERS = '/reports/filters';
const SUMMARY = '/reports/summary';
const LIST = '/reports/transactions';
const EXPORT = '/reports/export';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PERIOD = `fromDate=${REPORT_SUMMARY.fromDate}&toDate=${REPORT_SUMMARY.toDate}`;
const FIRST_PAGE = 'offset=0&limit=25&orderBy=recordedAt&sortOrder=DESC';
const page = (...pageItems: object[]) => ({ totalFilteredRecords: pageItems.length, pageItems });

describe('TreasuryReportsComponent', () => {
  let screen: TreasuryHarness;
  let download: jest.SpyInstance;

  async function start(query = '', options: object = {}) {
    screen = await TreasuryHarness.open('/reports' + query, ['READ_TREASURY']);
    screen.answer(FILTERS, { ...REPORT_OPTIONS, ...options });
  }
  const totals = (body: object = {}) => screen.answer(SUMMARY, { ...REPORT_SUMMARY, ...body }).params.toString();
  const list = (body: object = page(REPORT_ROW)) => screen.answer(LIST, body).params.toString();
  async function open(query = '', options: object = {}, summary: object = {}) {
    await start(query, options);
    totals(summary);
    list();
  }
  const component = () =>
    screen.router.fixture.debugElement.query(By.directive(TreasuryReportsComponent))
      .componentInstance as TreasuryReportsComponent;
  const heads = () =>
    Array.from(screen.element.querySelectorAll('[aria-label="Transactions"] th')).map((head) => readable(head));

  beforeEach(() => (download = jest.spyOn(files, 'downloadBlob').mockImplementation(() => undefined)));
  afterEach(() => {
    screen.http.verify();
    download.mockRestore();
  });

  it('asks for the summary and the list with the same filters', async () => {
    await start(
      '?fromDate=2026-12-01&toDate=2026-12-28&report=CREDIT_ACCESSORIES&folio=ACC-1&officeId=2&sort=amount&order=asc&page=2'
    );

    const filters = 'fromDate=2026-12-01&toDate=2026-12-28&report=CREDIT_ACCESSORIES&officeId=2&folio=ACC-1';
    expect(totals()).toBe(filters);
    expect(list()).toBe(`${filters}&offset=50&limit=25&orderBy=amount&sortOrder=ASC`);
    expect(screen.text()).toContain('Credit accessories 01 December 2026 – 28 December 2026');
    expect(screen.text()).not.toContain('treasury.');
  });

  it('asks with no date of a link that does not exist, because the form cannot show it', async () => {
    await start('?fromDate=2026-02-30&toDate=2026-12-28');

    expect(totals()).toBe('toDate=2026-12-28');
    expect(list()).toBe(`toDate=2026-12-28&${FIRST_PAGE}`);
    expect((screen.field('From') as HTMLInputElement).value).toBe('');
  });

  it('shows the totals of the backend as they are, by currency, owner and direction', async () => {
    await open();

    const table = readable(screen.element.querySelector('[aria-label="Totals"] table')!);
    expect(table).toBe(
      'Currency Classification Direction Transactions Amount ' +
        'MXN Customer funds Incoming 1 50.25 MXN ' +
        'MXN Entity funds Outgoing 2 60.00 MXN ' +
        'USD Customer funds Outgoing 1 7.25 USD'
    );
    expect(screen.text()).toContain('Different currencies and different owners of the funds are never added up.');
    expect(screen.text()).toContain('These figures overlap');
    // Neither the owners, nor the currencies, nor the overlapping figures were added up here.
    for (const sum of [
      '110.25',
      '57.50',
      '100.50',
      '117.50'
    ]) {
      expect(screen.text()).not.toContain(sum);
    }
  });

  it('keeps every digit of an amount', async () => {
    await start();
    screen
      .request(SUMMARY)
      .flush(JSON.stringify(REPORT_SUMMARY).replace('"amount":50.25', '"amount":9007199254740993.123456'));
    screen.request(LIST).flush(JSON.stringify(page(REPORT_ROW)).replace('"amount":90', '"amount":9007199254740993.01'));

    expect(screen.text().replace(/,/g, '')).toContain('9007199254740993.123456 MXN');
    expect(screen.text().replace(/,/g, '')).toContain('9007199254740993.01 MXN');
  });

  it('says what the totals leave out and why a number is missing', async () => {
    await open();

    expect(screen.text()).toContain('Cancelled drafts left out: 2');
    expect(screen.text()).toContain('Bank records without a matching transaction 3 · 12.50 MXN');
    expect(screen.text()).toContain('whatever the period and the filters above');
    expect(screen.text()).toContain('Statement lines without a matching transaction Not available');
    expect(screen.text()).toContain('Statement lines: the reports do not count them yet.');
  });

  it('does not present unknown bank records as none', async () => {
    await open('', {}, { unmatchedBankRecords: null, unavailable: ['NO_BANK_FILES'] });

    expect(screen.text()).toContain('Bank records without a matching transaction Not available');
    expect(screen.text()).toContain('no bank file has been received yet');
  });

  it('shows every column of a transaction and leads to its records', async () => {
    await open('?currencyCode=MXN');

    expect(heads()).toHaveLength(19);
    expect(screen.field('Accessory folio')).toBeDefined();
    const row = screen.element.querySelector('[aria-label="Transactions"] tbody tr')!;
    expect(readable(row)).toContain(
      'TRX-20261228-000012 BNK-77 TRACK-9 28 December 2026 Supplier payment Entity funds'
    );
    expect(readable(row)).toContain('Outgoing MXN 90.00 MXN Authorized Settled Reconciled LOT-20261228-000100 41 42');
    expect(Array.from(row.querySelectorAll('a')).map((link) => link.getAttribute('href'))).toEqual([
      '/organization/treasury/reconciliation/transactions/12',
      '/organization/treasury/authorizations?reference=LOT-20261228-000100&status=ALL'
    ]);
  });

  it('sorts and pages on the server, without asking for the same totals again', async () => {
    await open('?channel=STP');
    const sort = screen.router.fixture.debugElement
      .queryAll(By.directive(MatSort))
      .map((found) => found.injector.get(MatSort))
      .pop()!;

    sort.sortChange.emit({ active: 'amount', direction: 'asc' });
    await screen.settle();
    expect(list()).toBe('channel=STP&offset=0&limit=25&orderBy=amount&sortOrder=ASC');

    const paginator: MatPaginator = screen.router.fixture.debugElement.query(
      By.directive(MatPaginator)
    ).componentInstance;
    paginator.page.emit({ pageIndex: 1, pageSize: 50, length: 60 });
    await screen.settle();
    expect(list()).toBe('channel=STP&offset=50&limit=50&orderBy=amount&sortOrder=ASC');
  });

  it('waits until the user stops typing and drops the answers to earlier filters', async () => {
    await start();
    const [
      earlierTotals,
      earlierList
    ] = [
      screen.request(SUMMARY),
      screen.request(LIST)
    ];

    component().form.controls['reference'].setValue('TRX');
    await screen.settle(100);
    component().form.controls['reference'].setValue('TRX-9');
    await screen.settle(350);

    expect(earlierTotals.cancelled && earlierList.cancelled).toBe(true);
    expect(totals()).toBe('reference=TRX-9');
    expect(list()).toBe(`reference=TRX-9&${FIRST_PAGE}`);
    expect(screen.url).toContain('reference=TRX-9');
  });

  it('never leaves totals or rows of other filters on the screen', async () => {
    await open();
    component().form.controls['channel'].setValue('STP');
    await screen.settle(350);

    expect(screen.text()).not.toContain('50.25 MXN');
    expect(screen.text()).not.toContain('TRX-20261228-000012');
    screen.fail(SUMMARY, 500);
    screen.fail(LIST, 500);

    expect(screen.text()).toContain('The information could not be loaded.');
    expect(screen.text()).not.toContain('The last information received is still shown.');
    expect(screen.button('Export to Excel')!.disabled).toBe(false);
  });

  it('keeps what it shows during a refresh that fails, and says so', async () => {
    await open();
    screen.button('Refresh')!.click();
    screen.answer(FILTERS, REPORT_OPTIONS);
    screen.fail(SUMMARY, 500);
    screen.fail(LIST, 500);

    expect(screen.text().match(/The last information received is still shown\./g)).toHaveLength(2);
    expect(screen.text()).toContain('50.25 MXN');
  });

  it.each([
    [
      '?fromDate=2025-12-01&toDate=2026-12-28',
      'Choose a period of at most 366 days.'
    ],
    [
      '?fromDate=2025-12-01',
      'Choose a period of at most 366 days.'
    ],
    [
      '?fromDate=2026-12-28&toDate=2026-12-27',
      'The first date cannot be after the last one.'
    ]
  ])('asks for nothing with the period %s', async (query, expected) => {
    await start(query);

    expect(screen.text()).toContain(expected);
    expect(screen.button('Export to Excel')!.disabled).toBe(true);
  });

  describe('for users who may not see clients', () => {
    const masked = { ...REPORT_ROW, clientId: null as null, loanId: null as null, accessoryFolio: null as null };

    it('offers no search by folio, also not from a link, and no empty columns', async () => {
      await start('?folio=ACC-1&channel=STP', { canReadClients: false });

      expect(totals()).toBe('channel=STP');
      expect(list(page({ ...masked, masked: true }))).toBe(`channel=STP&${FIRST_PAGE}`);
      expect(screen.field('Accessory folio')).toBeUndefined();
      expect(screen.field('Reference')).toBeDefined();
      expect(heads()).toHaveLength(16);
      expect(heads()).not.toContain('Accessory folio');
      expect(screen.text()).toContain('Customers, loans and folios are hidden');
    });
  });

  it('works for a branch user, with only the branches of that user', async () => {
    await open(
      '',
      { canReadInstitution: false, offices: [{ id: 2, name: 'North' }] },
      { unmatchedBankRecords: null, unavailable: ['HEAD_OFFICE_ONLY'] }
    );

    expect(
      component()
        .filters()
        .find(({ key }) => key === 'officeId')!.choices
    ).toEqual([
      { value: '2', label: 'North' }
    ]);
    expect(screen.text()).toContain('Bank records: only head office users can see them.');
  });

  it('says what is wrong when the filters cannot be loaded, and tries again', async () => {
    screen = await TreasuryHarness.open('/reports', ['READ_TREASURY']);
    screen.fail(FILTERS, 404);
    expect(screen.text()).toContain('Treasury operations are not available on this server.');
    expect(screen.button('Export to Excel')).toBeUndefined();

    screen.button('Refresh')!.click();
    screen.answer(FILTERS, REPORT_OPTIONS);
    totals();
    list();
  });

  it('does not show the failure of the last filters while others load', async () => {
    await start();
    screen.fail(SUMMARY, 500);
    screen.fail(LIST, 500);
    expect(screen.text()).toContain('The information could not be loaded.');

    await screen.router.navigateByUrl('/organization/treasury/reports?currencyCode=USD');
    expect(screen.text()).not.toContain('The information could not be loaded.');
    totals();
    list();
  });

  it('shows no transactions of another page when that page cannot be loaded', async () => {
    await open();
    await screen.router.navigateByUrl('/organization/treasury/reports?page=1');
    expect(screen.text()).toContain(REPORT_ROW.reference);
    screen.fail(LIST, 500);

    expect(screen.text()).not.toContain(REPORT_ROW.reference);
    expect(screen.text()).not.toContain('The last information received is still shown.');
  });

  it('accepts a period of the next business date once a refresh finds it', async () => {
    await start('?fromDate=2026-12-29');
    expect(component().problem()).not.toBeNull();

    screen.button('Refresh')!.click();
    screen.answer(FILTERS, { ...REPORT_OPTIONS, businessDate: '2026-12-29' });
    expect(totals()).toBe('fromDate=2026-12-29');
    list();
  });

  it('keeps the totals during a refresh', async () => {
    await open();
    screen.button('Refresh')!.click();
    screen.answer(FILTERS, REPORT_OPTIONS);

    expect(screen.text()).toContain('60.00 MXN');
    totals();
    list();
  });

  describe('export', () => {
    const spreadsheet = () => new Blob(['PK'], { type: XLSX });
    const headers = {
      'Content-Type': XLSX,
      'Content-Disposition': 'attachment; filename="treasury-report-2026-12-01-to-2026-12-28.xlsx"'
    };
    const any = (request: HttpRequest<unknown>) => request.method === 'GET';
    const settle = () => screen.settle(20);

    it('downloads the file of the backend with the filters of the list, once', async () => {
      await open('?report=STP_INCOMING&currencyCode=MXN&sort=amount&page=1');
      screen.button('Export to Excel')!.click();
      const sent = screen.request(EXPORT, any);
      expect(sent.request.params.toString()).toBe(`report=STP_INCOMING&currencyCode=MXN&${PERIOD}`);

      expect(screen.text()).toContain('Preparing the Excel file…');
      expect(screen.button('Export to Excel')!.disabled).toBe(true);
      component().export();
      component().export();
      screen.http.expectNone(({ url }) => url.endsWith(EXPORT));

      const file = spreadsheet();
      sent.flush(file, { headers });
      expect(download.mock.calls).toEqual([
        [
          file,
          'treasury-report-2026-12-01-to-2026-12-28.xlsx'
        ]
      ]);
      expect(screen.text()).toContain('treasury-report-2026-12-01-to-2026-12-28.xlsx was downloaded.');
      expect(screen.button('Export to Excel')!.disabled).toBe(false);
    });

    it('waits until the list has the filters of the form', async () => {
      await open('?currencyCode=MXN');
      component().form.controls['currencyCode'].setValue('USD');
      expect(screen.button('Export to Excel')!.disabled).toBe(true);
      component().export();
      screen.http.expectNone(({ url }) => url.endsWith(EXPORT));

      await screen.settle(350);
      expect(screen.button('Export to Excel')!.disabled).toBe(true);
      totals();
      list();
      screen.button('Export to Excel')!.click();
      expect(screen.request(EXPORT).request.params.toString()).toBe(`currencyCode=USD&${PERIOD}`);
    });

    it('covers the period on screen, also when the business date has moved on since', async () => {
      await open('?fromDate=2026-12-10', {}, { fromDate: '2026-12-10', toDate: '2026-12-28' });
      screen.button('Export to Excel')!.click();

      expect(screen.request(EXPORT).request.params.toString()).toBe('fromDate=2026-12-10&toDate=2026-12-28');
    });

    it('takes the filters alone when there are no totals to go by', async () => {
      await start('?fromDate=2026-12-10');
      screen.fail(SUMMARY, 500);
      list();
      screen.button('Export to Excel')!.click();

      expect(screen.request(EXPORT).request.params.toString()).toBe('fromDate=2026-12-10');
    });

    it('is offered again when an edit is taken back', async () => {
      await open('?currencyCode=MXN&fromDate=2026-12-01&reference=REF');
      expect(screen.button('Export to Excel')!.disabled).toBe(false);
      component().form.controls['reference'].setValue('REF-1');
      expect(screen.button('Export to Excel')!.disabled).toBe(true);
      component().form.controls['reference'].setValue(' REF ');
      expect(screen.button('Export to Excel')!.disabled).toBe(false);
    });

    it('is not offered while a date is not valid, and says which one', async () => {
      await open('?fromDate=2026-12-01');
      const from = screen.field('From') as HTMLInputElement;
      from.value = 'someday';
      from.dispatchEvent(new Event('input'));
      from.dispatchEvent(new Event('blur'));
      await screen.settle(350);

      expect(screen.button('Export to Excel')!.disabled).toBe(true);
      expect(readable(from.closest('mat-form-field')!)).toContain('Enter a valid date.');
      component().export();
      screen.http.expectNone(() => true);
    });

    it('is not held up by a folio that the user may not search for', async () => {
      await open('?folio=ACC-1&currencyCode=MXN', { canReadClients: false });
      screen.button('Export to Excel')!.click();

      expect(screen.request(EXPORT).request.params.toString()).toBe(`currencyCode=MXN&${PERIOD}`);
    });

    it('names a file by its period when the backend does not', async () => {
      await open();
      screen.button('Export to Excel')!.click();
      screen.request(EXPORT).flush(spreadsheet());

      expect(download).toHaveBeenCalledWith(expect.any(Blob), 'treasury-report-2026-12-01-to-2026-12-28.xlsx');
    });

    it.each([
      [
        'a refusal because of its size',
        403,
        refusal('export.too.large'),
        'A file takes at most 50000 transactions'
      ],
      [
        'a missing permission',
        403,
        { defaultUserMessage: 'No permission' },
        'You do not have permission to export treasury reports.'
      ],
      [
        'a failure',
        500,
        {},
        'so nothing was downloaded'
      ]
    ])('explains %s and saves nothing', async (_, status, body, expected) => {
      await open();
      screen.button('Export to Excel')!.click();
      screen
        .request(EXPORT)
        .flush(new Blob([JSON.stringify(body)], { type: 'application/json' }), { status, statusText: 'Error' });
      await settle();

      expect(download).not.toHaveBeenCalled();
      expect(screen.text()).toContain(expected);
      expect(screen.button('Export to Excel')!.disabled).toBe(false);
    });

    it('does not save an answer that is no spreadsheet', async () => {
      await open();
      screen.button('Export to Excel')!.click();
      screen.request(EXPORT).flush(new Blob(['<html>'], { type: 'text/html' }));
      await settle();

      expect(download).not.toHaveBeenCalled();
      expect(screen.text()).toContain('so nothing was downloaded');
    });

    it('is not offered for a report that is too large', async () => {
      await open('', { maximumExportedTransactions: 3 });

      expect(screen.text()).toContain('A file takes at most 3 transactions');
      expect(screen.button('Export to Excel')!.disabled).toBe(true);
    });

    it('is not offered without the permission, and says why', async () => {
      await open('', { canExport: false });

      const button = screen.button('Export to Excel')!;
      expect(button.disabled).toBe(true);
      expect(document.getElementById(button.getAttribute('aria-describedby')!)!.textContent).toContain(
        'You do not have permission to export treasury reports.'
      );
      component().export();
      screen.http.expectNone(({ url }) => url.endsWith(EXPORT));
    });

    it('is dropped with the screen', async () => {
      await open();
      screen.button('Export to Excel')!.click();
      const sent = screen.request(EXPORT);
      screen.router.fixture.destroy();

      expect(sent.cancelled).toBe(true);
      expect(download).not.toHaveBeenCalled();
    });
  });
});
