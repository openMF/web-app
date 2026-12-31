/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { By } from '@angular/platform-browser';

import { TreasuryHarness, readable } from '../testing/treasury-harness';
import { DAY_REPORT, RECORDED_DAY, REPORT_OPTIONS } from '../testing/treasury-report.fixtures';
import { TreasuryDayComponent } from './treasury-day.component';

const OPTIONS = '/reports/filters';
const DAY = '/reports/days/2026-12-28';

describe('TreasuryDayComponent', () => {
  let screen: TreasuryHarness;

  async function start(query = '', options: object = {}) {
    screen = await TreasuryHarness.open('/daily' + query, ['READ_TREASURY']);
    screen.answer(OPTIONS, { ...REPORT_OPTIONS, ...options });
  }
  async function open(day: object = {}) {
    await start();
    screen.answer(DAY, { ...DAY_REPORT, ...day });
  }
  const component = () =>
    screen.router.fixture.debugElement.query(By.directive(TreasuryDayComponent))
      .componentInstance as TreasuryDayComponent;
  const panel = (title: string) => {
    screen.router.detectChanges();
    return Array.from(screen.element.querySelectorAll('mat-card')).find((card) => readable(card).startsWith(title))!;
  };
  const counts = () =>
    Object.fromEntries(
      Array.from(panel('Now compared').querySelectorAll('tbody tr')).map((row) => {
        const [
          name,
          now,
          recorded
        ] = Array.from(row.children).map(readable);
        return [
          name,
          [
            now,
            recorded
          ]
        ];
      })
    );

  afterEach(() => screen.http.verify());

  it('opens on the current business date', async () => {
    await open();

    expect(readable(panel('Situation now'))).toContain('Situation now · 28 December 2026 Pending authorization');
    expect(readable(panel('Situation now'))).toContain('What is outstanding Pending authorization');
    expect(screen.text()).not.toContain('treasury.');
  });

  it('does not present a date without an end of day as completed', async () => {
    await open({ status: 'COMPLETED', conditions: ['COMPLETED'] });

    expect(readable(panel('Recorded at the end of day'))).toBe(
      'Recorded at the end of day No end of day is recorded for this date, so it does not count as completed.'
    );
  });

  it('shows what the end of day wrote down next to how the date stands now', async () => {
    await open({ recorded: RECORDED_DAY });

    expect(readable(panel('Recorded at the end of day'))).toContain('Completed with exceptions Recorded on');
    expect(readable(panel('Situation now'))).toContain('Pending authorization');
    const compared = counts();
    expect(compared['Transactions to reconcile']).toEqual([
      '8',
      '33'
    ]);
    expect(compared['Payments ready at the cutoff but in no batch']).toEqual([
      '1',
      '0'
    ]);
    // Written before statements were counted: not known, which is not none.
    expect(compared['Statement records with a discrepancy']).toEqual([
      '11',
      'Not available'
    ]);
  });

  it('knows no status while treasury is not configured', async () => {
    await open({ status: null, conditions: [], figures: null });

    expect(readable(panel('Situation now'))).toContain('Not available: treasury has no approved configuration');
    expect(panel('Situation now').querySelector('mifosx-treasury-status')).toBeNull();
    expect(new Set(Object.values(counts()).flat())).toEqual(new Set(['Not available']));
  });

  it('lists batches and other transactions without payroll', async () => {
    await open();

    const batches = readable(panel('Batches of the date'));
    expect(batches).toContain('SUPPLIER_PAYMENTS Entity funds Banorte MXN Pending checker Draft 2 3 75.50 MXN');
    expect(batches).toContain('110.25 MXN');
    expect(batches).toContain('Payroll and other administrative transactions are not listed here.');
    expect(screen.text().replace(/,/g, '')).not.toContain('9999');
  });

  it('leads to the reports of the date and of the dates before it', async () => {
    await open();
    const link = (title: string) => panel(title).querySelector('a')!.getAttribute('href');

    expect(link('Situation now')).toBe('/organization/treasury/reports?fromDate=2026-12-28&toDate=2026-12-28');
    expect(link('Outstanding from earlier dates')).toBe(
      '/organization/treasury/reports?fromDate=2026-12-20&toDate=2026-12-27'
    );
  });

  it('says that nothing is outstanding from earlier dates', async () => {
    await open({ earlier: { oldestBusinessDate: null, transactions: 0, totals: [], figures: [] } });

    expect(readable(panel('Outstanding from earlier dates'))).toBe(
      'Outstanding from earlier dates Nothing is outstanding from earlier dates.'
    );
  });

  it('shows another date without the numbers of the last one', async () => {
    await open();
    component().form.controls['businessDate'].setValue(new Date(2026, 11, 27));
    await screen.settle(350);

    expect(screen.text()).not.toContain('75.50 MXN');
    screen.fail('/reports/days/2026-12-27', 500);
    expect(screen.text()).toContain('The information could not be loaded.');
    expect(screen.text()).not.toContain('The last information received is still shown.');
    expect(screen.url).toContain('businessDate=2026-12-27');
  });

  it('does not show the failure of the last date while another one loads', async () => {
    await start();
    screen.fail(DAY, 500);
    expect(screen.text()).toContain('The information could not be loaded.');

    await screen.router.navigateByUrl('/organization/treasury/daily?businessDate=2026-12-27');
    expect(screen.text()).not.toContain('The information could not be loaded.');
    screen.answer('/reports/days/2026-12-27', { ...DAY_REPORT, businessDate: '2026-12-27' });
  });

  it('asks for no date that has not begun, until a refresh finds that it has', async () => {
    await start('?businessDate=2026-12-29');
    expect(screen.text()).toContain('Choose a date that is not after the current business date.');

    screen.button('Refresh')!.click();
    screen.http.expectNone(({ url }) => url.includes('/reports/days/'));
    screen.answer(OPTIONS, { ...REPORT_OPTIONS, businessDate: '2026-12-29' });
    screen.answer('/reports/days/2026-12-29', { ...DAY_REPORT, businessDate: '2026-12-29' });

    expect(screen.text()).not.toContain('Choose a date that is not after the current business date.');
    expect(readable(panel('Situation now'))).toContain('29 December 2026');
  });

  it('moves on with the business date when a refresh finds the next one', async () => {
    await open();
    screen.button('Refresh')!.click();
    const earlier = screen.request(DAY);
    screen.answer(OPTIONS, { ...REPORT_OPTIONS, businessDate: '2026-12-29' });

    expect(earlier.cancelled).toBe(true);
    expect(screen.text()).not.toContain('75.50 MXN');
    screen.answer('/reports/days/2026-12-29', { ...DAY_REPORT, businessDate: '2026-12-29' });
  });

  it('is for head office users only', async () => {
    await start('', { canReadInstitution: false });

    expect(screen.text()).toContain('Only head office users can see this information.');
    screen.button('Refresh')!.click();
    screen.answer(OPTIONS, { ...REPORT_OPTIONS, canReadInstitution: false });
    screen.http.expectNone(() => true);
  });

  it('keeps the date during a refresh that fails, and only ever reads', async () => {
    await open();
    screen.button('Refresh')!.click();
    screen.answer(OPTIONS, REPORT_OPTIONS);
    screen.fail(DAY, 500);

    expect(screen.text()).toContain('The last information received is still shown.');
    expect(screen.text()).toContain('75.50 MXN');
    expect(
      Array.from(screen.element.querySelectorAll('main button, mifosx-treasury-day button')).map(readable)
    ).toEqual(expect.not.arrayContaining([expect.stringMatching(/close|send|process|save/i)]));
  });
});
