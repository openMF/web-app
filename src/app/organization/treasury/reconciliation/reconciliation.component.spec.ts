/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TreasuryHarness } from '../testing/treasury-harness';

const SUMMARY = '/reconciliation/summary';
const RECORDS = '/reconciliation/records';
const URL = '/organization/treasury/reconciliation/records';
const LOAD_FAILURE = 'The information could not be loaded.';

describe('ReconciliationComponent', () => {
  let screen: TreasuryHarness;

  /** Answers the summary, which carries a count that names its date, and tells what was asked. */
  const summary = (businessDate: string, awaitingSettlement: number) =>
    screen
      .answer(SUMMARY, {
        businessDate,
        movements: [],
        records: [],
        awaitingSettlement,
        settlementRule: null,
        settlementBlocker: null
      })
      .params.get('businessDate');
  const records = (reference: string) =>
    screen
      .answer(RECORDS, { totalFilteredRecords: 60, pageItems: [{ id: 1, entryReference: reference }] })
      .params.get('businessDate');
  async function open(query = '') {
    screen = await TreasuryHarness.open('/reconciliation/records' + query, ['READ_TREASURY']);
  }

  afterEach(() => screen.http.verify());

  it('lists the date that the backend summarizes when no other is chosen', async () => {
    await open();
    expect(summary('2026-12-28', 7101)).toBeNull();
    expect(records('ENTRY-28')).toBe('2026-12-28');

    expect(screen.text()).toContain('ENTRY-28');
    expect(screen.text()).toContain('Business date: 28 December 2026');
  });

  it('leaves the date of the list to its filter when one is chosen', async () => {
    await open('?businessDate=2026-12-26');
    summary('2026-12-26', 7126);
    records('ENTRY-26');

    expect(screen.text()).not.toContain('Business date:');
  });

  it('shows nothing of the last date below another one, also when its records cannot be loaded', async () => {
    await open('?businessDate=2026-12-26');
    summary('2026-12-26', 7126);
    records('ENTRY-26');

    await screen.router.navigateByUrl(`${URL}?businessDate=2026-12-27`);
    expect(screen.text()).not.toContain('ENTRY-26');
    expect(screen.text()).not.toContain('7126');
    expect(summary('2026-12-27', 7127)).toBe('2026-12-27');
    screen.fail(RECORDS, 500);

    expect(screen.text()).toContain('7127');
    expect(screen.text()).toContain(LOAD_FAILURE);
    expect(screen.text()).not.toContain('ENTRY-26');
  });

  it('does not ask for the last date once its filter is cleared', async () => {
    await open('?businessDate=2026-12-26');
    summary('2026-12-26', 7126);
    const late = screen.request(RECORDS);

    await screen.router.navigateByUrl(URL);
    expect(late.cancelled).toBe(true);
    screen.http.expectNone(({ url }) => url.endsWith(RECORDS));
    screen.fail(SUMMARY, 500);
    screen.http.expectNone(({ url }) => url.endsWith(RECORDS));
    expect(screen.text()).not.toContain('7126');

    screen.button('Refresh')!.click();
    expect(summary('2026-12-28', 7128)).toBeNull();
    expect(records('ENTRY-28')).toBe('2026-12-28');
  });

  it('shows no records of other filters or of another page when these cannot be loaded', async () => {
    await open('?businessDate=2026-12-26');
    summary('2026-12-26', 7126);
    records('ENTRY-26');

    await screen.router.navigateByUrl(`${URL}?businessDate=2026-12-26&page=1`);
    expect(screen.text()).toContain('ENTRY-26');
    screen.fail(RECORDS, 500);
    expect(screen.text()).not.toContain('ENTRY-26');

    await screen.router.navigateByUrl(`${URL}?businessDate=2026-12-26&source=SYM`);
    expect(screen.text()).not.toContain(LOAD_FAILURE);
    records('ENTRY-SYM');
    // The summary is about the date alone, so it was not asked for again.
    expect(screen.text()).toContain('7126');
  });

  it('keeps the summary and the records during a refresh that fails', async () => {
    await open();
    summary('2026-12-28', 7128);
    records('ENTRY-28');

    screen.button('Refresh')!.click();
    screen.fail(SUMMARY, 500);
    screen.fail(RECORDS, 500);
    expect(screen.text()).toContain('7128');
    expect(screen.text()).toContain('ENTRY-28');
  });

  it('follows the business date when a refresh finds the next one', async () => {
    await open();
    summary('2026-12-28', 7128);
    records('ENTRY-28');

    screen.button('Refresh')!.click();
    const late = screen.request(RECORDS);
    summary('2026-12-29', 7129);
    expect(late.cancelled).toBe(true);
    expect(screen.text()).not.toContain('ENTRY-28');
    expect(records('ENTRY-29')).toBe('2026-12-29');
  });
});
