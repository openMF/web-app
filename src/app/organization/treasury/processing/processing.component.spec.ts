/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { RUNS, STATUS } from '../testing/treasury.fixtures';
import { TreasuryHarness } from '../testing/treasury-harness';
import { ProcessingIssue } from './processing.models';

const STATE = '/processing/status';
const BATCHES = '/processing/batches';
const ISSUES = '/processing/issues';
const LOAD_FAILURE = 'The information could not be loaded.';

const ISSUE: ProcessingIssue = {
  id: 41,
  kind: 'FILE',
  batchId: 7,
  batchReference: 'BATCH-7',
  fileId: 3,
  serviceCode: 'SUPPLIER_PAYMENTS',
  businessDate: '2026-12-28',
  errorCode: 'FILE_REFUSED',
  status: 'OPEN',
  attempts: 1,
  nextAttemptAt: null,
  retryable: false,
  answer: null,
  stp: null,
  lastRunId: 90,
  resolution: null,
  reason: null,
  closedBy: null,
  closedAt: null,
  version: 0
};

describe('ProcessingComponent', () => {
  let screen: TreasuryHarness;

  async function open(url: string) {
    screen = await TreasuryHarness.open('/processing' + url, ['READ_TREASURY']);
    screen.answer(STATE, STATUS);
    // The three counts of the summary, which are not about the list.
    screen.router.detectChanges();
    for (const count of screen.http.match(({ params }) => params.get('limit') === '1')) {
      count.flush('{"totalFilteredRecords":0,"pageItems":[]}');
    }
  }
  const issues = (...pageItems: ProcessingIssue[]) =>
    screen.answer(ISSUES, { totalFilteredRecords: 60, pageItems }).params;
  const link = (text: string) =>
    Array.from(screen.element.querySelectorAll('td a')).find((anchor) => anchor.textContent === text)!;

  afterEach(() => screen.http.verify());

  it('leaves the filters of the issues behind when it opens a run or a batch', async () => {
    await open('/issues?status=OPEN&kind=FILE&page=1');
    expect(issues(ISSUE).get('status')).toBe('OPEN');
    screen.router.detectChanges();

    expect(link('90').getAttribute('href')).toBe('/organization/treasury/processing/runs/90');
    expect(link('BATCH-7').getAttribute('href')).toBe('/organization/treasury/batches/7');
  });

  it('keeps the filters of the runs when it opens one of them', async () => {
    await open('/runs?status=FAILED');
    screen.answer('/processing/runs', {
      totalFilteredRecords: 1,
      pageItems: [{ ...RUNS.pageItems[0], id: 90 }]
    });

    expect(link('90').getAttribute('href')).toBe('/organization/treasury/processing/runs/90?status=FAILED&selected=90');
  });

  it('shows no issues of other filters, neither while the new ones load nor when they fail', async () => {
    await open('/issues');
    issues(ISSUE);
    expect(screen.text()).toContain('FILE_REFUSED');

    await screen.router.navigateByUrl('/organization/treasury/processing/issues?status=CLOSED');
    expect(screen.text()).not.toContain('FILE_REFUSED');
    screen.fail(ISSUES, 500);

    expect(screen.text()).toContain(LOAD_FAILURE);
    expect(screen.text()).not.toContain('FILE_REFUSED');
  });

  it('shows no issues of another page when that page fails, and keeps them during a refresh', async () => {
    await open('/issues');
    issues(ISSUE);
    screen.button('Refresh')!.click();
    screen.answer(STATE, STATUS);
    screen.http.match(({ params }) => params.get('limit') === '1').forEach((count) => count.flush('{}'));
    screen.fail(ISSUES, 500);
    expect(screen.text()).toContain('FILE_REFUSED');

    await screen.router.navigateByUrl('/organization/treasury/processing/issues?page=1');
    expect(screen.text()).toContain('FILE_REFUSED');
    expect(screen.text()).not.toContain(LOAD_FAILURE);
    screen.fail(ISSUES, 500);

    expect(screen.text()).toContain(LOAD_FAILURE);
    expect(screen.text()).not.toContain('FILE_REFUSED');
  });

  it('shows no batches of other filters when the new ones fail', async () => {
    await open('/batches');
    screen.answer(BATCHES, {
      totalFilteredRecords: 1,
      pageItems: [{ id: 7, reference: 'BATCH-7', totalAmount: 75.5, currencyCode: 'MXN' }]
    });
    expect(screen.text()).toContain('BATCH-7');

    await screen.router.navigateByUrl('/organization/treasury/processing/batches?channel=STP');
    screen.fail(BATCHES, 500);

    expect(screen.text()).toContain(LOAD_FAILURE);
    expect(screen.text()).not.toContain('BATCH-7');
  });
});
