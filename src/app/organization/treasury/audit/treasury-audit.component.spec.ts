/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { TreasuryHarness, readable } from '../testing/treasury-harness';
import {
  AUDIT_OPTIONS,
  FILE_STEP,
  MASKED_ACCESSORY,
  REPORT_OPTIONS,
  SIGNATURE
} from '../testing/treasury-report.fixtures';
import { TreasuryAuditComponent } from './treasury-audit.component';

const ACCESS = '/reports/filters';
const FILTERS = '/audit/filters';
const LIST = '/audit';
const FIRST_PAGE = 'offset=0&limit=25&orderBy=recordedAt&sortOrder=DESC';
const page = (...pageItems: object[]) => ({ totalFilteredRecords: pageItems.length, pageItems });

describe('TreasuryAuditComponent', () => {
  let screen: TreasuryHarness;

  async function start(query = '', access: object = {}) {
    screen = await TreasuryHarness.open('/audit' + query, ['READ_TREASURY']);
    screen.answer(ACCESS, { ...REPORT_OPTIONS, ...access });
  }
  const options = (body: object = AUDIT_OPTIONS) => screen.answer(FILTERS, body).params.toString();
  const list = (...events: object[]) => screen.answer(LIST, page(...events)).params.toString();
  async function open(query = '', access: object = {}, ...events: object[]) {
    await start(query, access);
    options();
    list(
      ...(events.length ? events : [
            SIGNATURE,
            FILE_STEP,
            MASKED_ACCESSORY
          ])
    );
  }
  const component = () =>
    screen.router.fixture.debugElement.query(By.directive(TreasuryAuditComponent))
      .componentInstance as TreasuryAuditComponent;
  const rows = () => Array.from(screen.element.querySelectorAll<HTMLElement>('tbody tr'));
  const detail = () => screen.element.querySelector<HTMLElement>('[aria-labelledby="treasury-audit-event"]');
  const facts = () => {
    screen.router.detectChanges();
    return Object.fromEntries(
      Array.from(detail()!.querySelectorAll('dl > div')).map((fact) => [
        readable(fact.querySelector('dt')!),
        readable(fact.querySelector('dd')!)
      ])
    );
  };

  afterEach(() => screen.http.verify());

  it('asks for the events and the filter values of the period', async () => {
    await start(
      '?fromDate=2026-12-01&toDate=2026-12-28&actorId=12&dimension=AUTHORIZATION&resource=BATCH&resourceId=4'
    );

    expect(options()).toBe('fromDate=2026-12-01&toDate=2026-12-28');
    expect(list(SIGNATURE)).toBe(
      `fromDate=2026-12-01&toDate=2026-12-28&actorId=12&dimension=AUTHORIZATION&resource=BATCH&resourceId=4&${FIRST_PAGE}`
    );
    expect(screen.text()).not.toContain('treasury.');
  });

  it('shows who did what, and what the system did by itself', async () => {
    await open();
    const [
      signature,
      file
    ] = rows().map(readable);

    expect(signature).toContain('AUDIT-57');
    expect(signature).toContain('Ana Checker (checker) Audit trail Status changed Authorization');
    expect(signature).toContain('LOT-20261228-000004');
    expect(signature).toContain('Pending checker Authorized Reviewed');
    // The same number from another source is another event.
    expect(file).toContain('FILE-57');
    expect(file).toContain('System Bank files File status changed Processing Exchanged file PAGOS001.pag');
  });

  it('offers the values of the backend and the people of the period', async () => {
    await open('?actorId=99');

    const choices = component()
      .filters()
      .find(({ key }) => key === 'actorId')!.choices;
    expect(choices).toEqual([
      { value: '12', label: 'Ana Checker (checker)' },
      { value: '13', label: 'system' },
      { value: '99', label: '#99' }
    ]);
    expect(
      component()
        .filters()
        .find(({ key }) => key === 'eventType')!.options
    ).toEqual(AUDIT_OPTIONS.eventTypes);
  });

  it('does not ask for the same people again when another filter changes', async () => {
    await open();
    component().form.controls['eventType'].setValue('REPORT_EXPORTED');
    await screen.settle(350);

    expect(rows()).toHaveLength(0);
    expect(list(SIGNATURE)).toBe(`eventType=REPORT_EXPORTED&${FIRST_PAGE}`);
    screen.http.expectNone(({ url }) => url.endsWith(FILTERS));
  });

  it('leaves no events of other filters when the new ones cannot be loaded', async () => {
    await open();
    component().form.controls['dimension'].setValue('PROCESSING');
    await screen.settle(350);
    screen.fail(LIST, 500);

    expect(screen.text()).toContain('The information could not be loaded.');
    expect(screen.text()).not.toContain('The last information received is still shown.');
    expect(rows()).toHaveLength(0);
  });

  it('keeps the events during a refresh that fails, and says so', async () => {
    await open();
    screen.button('Refresh')!.click();
    options();
    screen.fail(LIST, 500);

    expect(screen.text()).toContain('The last information received is still shown.');
    expect(rows()).toHaveLength(3);
  });

  it.each([
    [
      '?fromDate=2025-12-01&toDate=2026-12-28',
      'Choose a period of at most 366 days.',
      false
    ],
    [
      '?fromDate=2026-12-28&toDate=2026-12-27',
      'The first date cannot be after the last one.',
      false
    ],
    [
      '?resourceId=4',
      'Choose the type of record as well.',
      true
    ]
  ])('asks for no events with %s', async (query, expected, periodIsRight) => {
    await start(query);
    if (periodIsRight) {
      options();
    }

    expect(screen.text()).toContain(expected);
    expect(rows()).toHaveLength(0);
  });

  describe('details', () => {
    it('open below the list, take the focus and close again', async () => {
      await open();
      rows()[0].querySelector('a')!.click();
      await screen.settle();

      expect(screen.url).toContain('selected=AUDIT-57');
      expect(rows()[0].querySelector('a')!.getAttribute('aria-current')).toBe('true');
      TestBed.tick();
      expect(document.activeElement?.getAttribute('aria-labelledby')).toBe('treasury-audit-event');
      expect(facts()).toMatchObject({
        User: 'Ana Checker checker · User 12',
        Branch: 'Head Office',
        'Previous status': 'Pending checker',
        'New status': 'Authorized',
        Reason: 'Reviewed',
        'IP address': '192.0.2.10',
        'Business date': '28 December 2026'
      });
      expect(readable(detail()!).replace(/,/g, '')).toContain('9007199254740993.01 MXN');

      Array.from(detail()!.querySelectorAll('a'))
        .find((link) => readable(link) === 'Close')!
        .click();
      await screen.settle();
      expect(detail()).toBeNull();
    });

    it('do not take the focus from a filter when they come back', async () => {
      await open('?selected=AUDIT-57');
      TestBed.tick();
      expect(document.activeElement?.getAttribute('aria-labelledby')).toBe('treasury-audit-event');

      const reference = screen.field('Reference')!;
      reference.focus();
      component().form.controls['reference'].setValue('LOT');
      await screen.settle(350);
      list(SIGNATURE);
      TestBed.tick();

      expect(detail()).not.toBeNull();
      expect(document.activeElement === reference).toBe(true);
    });

    it('say that there is more without showing it', async () => {
      await open('?selected=AUDIT-57');

      expect(readable(detail()!)).toContain('This event has other technical data that is not shown here.');
      expect(screen.element.innerHTML).not.toContain('secret');
      expect(screen.element.innerHTML).not.toContain('idempotencyKey');
    });

    it('explain what is hidden from users who may not see clients', async () => {
      await open('?selected=AUDIT-58', { canReadClients: false });

      expect(readable(detail()!)).toContain('The folio and the details are hidden');
      expect(facts()['Record reference']).not.toBe('—');
      expect(readable(rows()[2])).toContain(facts()['Record reference']);
    });

    it.each([
      [
        true,
        '/organization/treasury/batches/4'
      ],
      [
        false,
        undefined
      ]
    ])('lead to a batch only for the head office (%s)', async (canReadInstitution, expected) => {
      await open('?selected=AUDIT-57', { canReadInstitution });

      const open_ = Array.from(detail()!.querySelectorAll('a')).find((link) => readable(link) === 'Open record');
      expect(open_?.getAttribute('href') ?? undefined).toBe(expected);
    });
  });

  it('works without what the reports would tell it', async () => {
    screen = await TreasuryHarness.open('/audit?selected=AUDIT-57', ['READ_TREASURY']);
    screen.fail(ACCESS, 500);
    options();
    list(SIGNATURE);

    expect(rows()).toHaveLength(1);
    expect(facts()['Branch']).toBe('1');
  });

  it('only reads', async () => {
    await open('?selected=AUDIT-57');

    const buttons = Array.from(screen.element.querySelectorAll('button')).map(readable);
    expect(buttons.filter((name) => /delete|edit|remove|save|submit/i.test(name))).toEqual([]);
  });
});
