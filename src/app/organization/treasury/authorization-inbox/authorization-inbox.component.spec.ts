/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { By } from '@angular/platform-browser';
import { MatPaginator } from '@angular/material/paginator';

import { TreasuryHarness } from '../testing/treasury-harness';
import { RED, rawRequest } from '../testing/treasury.fixtures';
import { AuthorizationInboxComponent } from './authorization-inbox.component';

const PATH = '/authorizations';
const page = (...pageItems: object[]) => ({ totalFilteredRecords: pageItems.length, pageItems });

describe('AuthorizationInboxComponent', () => {
  let screen: TreasuryHarness;

  async function open(query = '', permissions = [
      'READ_TREASURY',
      'APPROVE_TREASURY_BATCH'
    ], userId = 5) {
    screen = await TreasuryHarness.open(PATH + query, permissions, userId);
    screen.answer('/currencies', { selectedCurrencyOptions: [
        { code: 'MXN' },
        { code: 'USD' }
      ] });
    screen.answer('/offices', [{ id: 1, name: 'Head Office' }]);
  }
  const component = () =>
    screen.router.fixture.debugElement.query(By.directive(AuthorizationInboxComponent))
      .componentInstance as AuthorizationInboxComponent;
  const params = (body: object = page()) => screen.answer(PATH, body).params.toString();
  const rows = () => Array.from(screen.element.querySelectorAll('tr.mat-mdc-row')) as HTMLElement[];

  afterEach(() => screen.http.verify());

  it('opens on what waits for a checker, newest first', async () => {
    await open();

    expect(params()).toBe('status=PENDING_CHECKER&offset=0&limit=25&orderBy=submittedAt&sortOrder=DESC');
    expect(screen.text()).toContain('Nothing is waiting for a checker.');
  });

  it('shows a request with everything a checker needs to choose it', async () => {
    await open();
    params(page(rawRequest(), rawRequest({ ...RED, id: 5, reference: 'LOT-20261228-000017', currencyCode: 'USD' })));
    const [
      green,
      red
    ] = rows().map((row) => row.textContent!.replace(/\s+/g, ' '));

    for (const text of [
      'LOT-20261228-000011',
      'Request no. 3',
      '28 December 2026',
      'Head Office',
      'CUSTOMER_PAYMENTS',
      'Banorte',
      'Customer funds',
      '300.30 MXN',
      'Ana Maker',
      'Low (green)',
      'Pending checker',
      'Review',
      'Approve · Reject'
    ]) {
      expect(green).toContain(text);
    }
    expect(red).toContain('300.30 USD');
    expect(red).toContain('High (red)');
    expect(red).toContain('Refer · Reject');
  });

  it('does not offer a decision on an own request or without permission', async () => {
    await open('', ['ALL_FUNCTIONS'], 4);
    params(page(rawRequest()));

    expect(rows()[0].textContent).toContain('Your request');
    expect(rows()[0].textContent).not.toContain('Review');
  });

  it('is a list to look at for a user who only reads', async () => {
    await open('', ['READ_TREASURY']);
    params(page(rawRequest()));

    expect(rows()[0].textContent).toContain('View only');
  });

  it('sends every filter of the URL to the backend', async () => {
    await open(
      '?reference=LOT-1&status=REJECTED&businessDate=2026-12-28&transactionType=PAYROLL&classification=ENTITY' +
        '&channel=STP&currencyCode=USD&officeId=1&sort=amount&order=asc&page=2&size=10'
    );

    expect(Object.fromEntries(new URLSearchParams(params()))).toEqual({
      reference: 'LOT-1',
      status: 'REJECTED',
      businessDate: '2026-12-28',
      transactionType: 'PAYROLL',
      classification: 'ENTITY',
      channel: 'STP',
      currencyCode: 'USD',
      officeId: '1',
      orderBy: 'amount',
      sortOrder: 'ASC',
      offset: '20',
      limit: '10'
    });
    expect(component().filters.value).toMatchObject({ reference: 'LOT-1', officeId: '1' });
    expect(component().filters.value.businessDate).toEqual(new Date(2026, 11, 28));
  });

  it('ignores an order or a page size it does not offer', async () => {
    await open('?sort=risk&size=5000&page=-1');

    expect(params()).toBe('status=PENDING_CHECKER&offset=0&limit=25&orderBy=submittedAt&sortOrder=DESC');
  });

  it('waits until the user stops typing and starts again at the first page', async () => {
    await open('?page=1');
    params({ totalFilteredRecords: 30, pageItems: [rawRequest()] });
    const { reference } = component().filters.controls;

    reference.setValue('LOT');
    await screen.settle();
    reference.setValue(' LOT-7 ');
    await screen.settle();
    screen.http.expectNone(() => true);
    await screen.settle(350);

    expect(params()).toContain('reference=LOT-7&status=PENDING_CHECKER&offset=0');
    expect(screen.url).toContain('reference=LOT-7');
    expect(reference.value).toBe(' LOT-7 ');
    expect(screen.text()).toContain('No requests match the filters.');
  });

  it('does not search for a reference the backend refuses', async () => {
    await open();
    params();

    component().filters.controls.reference.setValue('LOT%');
    await screen.settle(350);

    screen.http.expectNone(() => true);
  });

  it('cancels an answer that a newer filter made useless', async () => {
    await open();
    const first = screen.request(PATH);

    component().filters.controls.channel.setValue('STP');
    await screen.settle(350);

    expect(first.cancelled).toBe(true);
    expect(params(page(rawRequest({ reference: 'LOT-STP' })))).toContain('channel=STP');
    expect(rows()[0].textContent).toContain('LOT-STP');
  });

  it('sorts and pages on the server', async () => {
    await open();
    params({ totalFilteredRecords: 60, pageItems: [rawRequest()] });

    (screen.element.querySelector('.mat-column-amount .mat-sort-header-container') as HTMLElement).click();
    await screen.settle();
    expect(params({ totalFilteredRecords: 60, pageItems: [rawRequest()] })).toContain('orderBy=amount&sortOrder=ASC');

    screen.router.fixture.debugElement.query(By.directive(MatPaginator)).componentInstance.nextPage();
    await screen.settle();
    expect(params({ totalFilteredRecords: 60, pageItems: [rawRequest()] })).toContain(
      'offset=25&limit=25&orderBy=amount&sortOrder=ASC'
    );
  });

  it('sorts without the headers, which a narrow screen does not show', async () => {
    await open('?page=1');
    params({ totalFilteredRecords: 60, pageItems: [rawRequest()] });
    const choose = async (index: number, name: string) => {
      screen.element.querySelectorAll<HTMLElement>('.sort mat-select')[index].click();
      await screen.settle();
      const options = Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
      options.find((option) => option.textContent!.trim() === name)!.click();
      await screen.settle();
    };

    await choose(0, 'Amount');
    expect(params({ totalFilteredRecords: 60, pageItems: [rawRequest()] })).toContain(
      'offset=0&limit=25&orderBy=amount&sortOrder=DESC'
    );
    await choose(1, 'Ascending');
    expect(params({ totalFilteredRecords: 60, pageItems: [rawRequest()] })).toContain('orderBy=amount&sortOrder=ASC');
    expect(screen.element.querySelector('.mat-column-amount')!.getAttribute('aria-sort')).toBe('ascending');
  });

  it('goes back to the last page when the current one is empty', async () => {
    await open('?page=3');
    params({ totalFilteredRecords: 26, pageItems: [] });
    await screen.settle();

    expect(params({ totalFilteredRecords: 26, pageItems: [rawRequest()] })).toContain('offset=25');
  });

  it('goes back to the first page when nothing is left', async () => {
    await open('?page=3&channel=STP');
    params();
    await screen.settle();

    expect(params()).toContain('channel=STP&status=PENDING_CHECKER&offset=0');
    expect(screen.url).not.toContain('page=');
    screen.http.expectNone(() => true);
  });

  it('shows the requests of the user in every status', async () => {
    await open('?status=REJECTED');
    params();

    component().filters.controls.view.setValue('mine');
    await screen.settle(350);

    expect(params()).toBe('submittedByMe=true&offset=0&limit=25&orderBy=submittedAt&sortOrder=DESC');
    expect(screen.text()).toContain('You have not submitted any requests.');
  });

  it('can look at every status, and clear the filters again', async () => {
    await open('?status=ALL&channel=STP');
    expect(params()).toBe('channel=STP&offset=0&limit=25&orderBy=submittedAt&sortOrder=DESC');

    screen.button('Clear filters')!.click();
    await screen.settle(350);

    expect(params()).toBe('status=PENDING_CHECKER&offset=0&limit=25&orderBy=submittedAt&sortOrder=DESC');
    expect(screen.url).toBe('/organization/treasury/authorizations');
  });

  it.each([
    [
      'reference',
      'LOT%'
    ],
    [
      'businessDate',
      'someday'
    ]
  ])('can clear a %s that it cannot search for', async (name, typed) => {
    await open();
    params();
    const input = screen.element.querySelector<HTMLInputElement>(`input[formcontrolname="${name}"]`)!;
    expect(screen.button('Clear filters')!.disabled).toBe(true);

    input.value = typed;
    input.dispatchEvent(new Event('input'));
    await screen.settle(350);
    expect(component().filters.invalid).toBe(true);
    expect(screen.button('Clear filters')!.disabled).toBe(false);

    screen.button('Clear filters')!.click();
    await screen.settle(350);
    expect(input.value).toBe('');
    expect(component().filters.valid).toBe(true);
    expect(screen.button('Clear filters')!.disabled).toBe(true);
    screen.http.expectNone(() => true);
  });

  it('can clear what is typed before it is searched for', async () => {
    await open();
    params();
    const input = screen.element.querySelector<HTMLInputElement>('input[formcontrolname="reference"]')!;

    input.value = 'LOT-1';
    input.dispatchEvent(new Event('input'));
    expect(screen.button('Clear filters')!.disabled).toBe(false);
    screen.button('Clear filters')!.click();
    await screen.settle(350);

    expect(input.value).toBe('');
    screen.http.expectNone(() => true);
  });

  it.each([
    [
      '',
      'Pending checker'
    ],
    [
      '?status=PENDING_CHECKER',
      'Pending checker'
    ],
    [
      '?status=PENDING_EXCEPTION',
      'Pending executive'
    ],
    [
      '?view=mine',
      'All'
    ],
    [
      '?view=mine&status=PENDING_CHECKER',
      'Pending checker'
    ]
  ])('names the status it lists for "%s"', async (query, expected) => {
    await open(query);
    params();
    await screen.settle();

    const select = screen.element.querySelector<HTMLElement>('mat-select[formcontrolname="status"]')!;
    expect(select.textContent!.trim()).toBe(expected);

    select.click();
    await screen.settle();
    const chosen = Array.from(document.querySelectorAll('mat-option[aria-selected="true"]'));
    expect(chosen.map((option) => option.textContent!.trim())).toEqual([expected]);
  });

  it('keeps rows, filters and the marked request during a refresh', async () => {
    await open('?channel=BANORTE&selected=3');
    params(page(rawRequest()));

    screen.button('Refresh')!.click();
    expect(rows()[0].getAttribute('aria-current')).toBe('true');
    expect(screen.button('Refresh')!.disabled).toBe(true);
    expect(params(page(rawRequest(), rawRequest({ id: 8 })))).toContain('channel=BANORTE');

    expect(rows().map((row) => row.getAttribute('aria-current'))).toEqual([
      'true',
      null
    ]);
  });

  it('keeps the last list after a failed refresh and offers to try again', async () => {
    await open();
    params(page(rawRequest()));
    screen.button('Refresh')!.click();
    screen.fail(PATH, 500);

    expect(screen.text()).toContain(
      'The information could not be loaded. The last information received is still shown.'
    );
    expect(rows()).toHaveLength(1);

    screen.button('Retry')!.click();
    params(page(rawRequest()));
    expect(screen.text()).not.toContain('could not be loaded');
  });

  it('says so when the server has no treasury module', async () => {
    await open();
    screen.fail(PATH, 404);

    expect(screen.text()).toContain('Treasury operations are not available on this server.');
  });

  it('hides the lists a user may not read', async () => {
    screen = await TreasuryHarness.open(PATH, ['READ_TREASURY']);
    screen.fail('/currencies', 403);
    screen.fail('/offices', 403);
    params(page(rawRequest()));

    expect(screen.element.querySelector('[formcontrolname="currencyCode"]')).toBeNull();
    expect(screen.element.querySelector('[formcontrolname="officeId"]')).toBeNull();
    expect(rows()).toHaveLength(1);
  });
});
