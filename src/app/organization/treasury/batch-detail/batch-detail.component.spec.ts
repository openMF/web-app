/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TreasuryHarness } from '../testing/treasury-harness';
import { BATCH, rawRequest, refusal } from '../testing/treasury.fixtures';

const DETAIL = {
  batch: BATCH,
  lines: [{ processingStatus: 'DRAFT', resultCode: null as string | null, transactions: 1, amount: 77.7 }],
  outcomes: [
    {
      id: 5,
      stage: 'PREPARATION',
      result: 'SUCCEEDED',
      serviceCode: 'CUSTOMER_PAYMENTS_USD',
      batchId: 16,
      batchReference: BATCH.reference,
      fileId: null as number | null,
      transactions: 1,
      errorCode: null as string | null,
      recordedAt: '2026-12-28T17:06:37.425714Z'
    }
  ]
};

describe('BatchDetailComponent', () => {
  let screen: TreasuryHarness;

  beforeEach(async () => {
    screen = await TreasuryHarness.open('/batches/16', ['READ_TREASURY']);
  });
  afterEach(() => screen.http.verify());

  it('shows the progress of a batch with its branch and its request', () => {
    screen.answer('/processing/batches/16', DETAIL);
    const request = screen.answer('/authorizations', {
      totalFilteredRecords: 2,
      pageItems: [
        rawRequest({ id: 90, batchId: 160, officeName: 'Another branch' }),
        rawRequest({ id: 14, batchId: 16, officeName: 'North Branch' })
      ]
    });
    const text = screen.text();

    expect(request.params.get('reference')).toBe('LOT-20261228-000100');
    for (const expected of [
      '77.70 USD',
      'Formed by the daily process',
      'North Branch',
      'Not generated',
      'Batch preparation'
    ]) {
      expect(text).toContain(expected);
    }
    expect(screen.element.querySelector('a[href="/organization/treasury/authorizations/14"]')).not.toBeNull();
  });

  it('says that a draft has no request yet', () => {
    screen.answer('/processing/batches/16', {
      ...DETAIL,
      batch: { ...BATCH, authorizationStatus: 'UNSUBMITTED', issueStatus: 'OPEN', issueErrorCode: 'FILE_REJECTED' }
    });
    screen.answer('/authorizations', { totalFilteredRecords: 0, pageItems: [] });

    expect(screen.text()).toContain('This batch has not been submitted for authorization.');
    expect(screen.text()).toContain('FILE_REJECTED');
  });

  it('keeps the batch and its newest progress when the request cannot be looked up', () => {
    screen.answer('/processing/batches/16', DETAIL);
    screen.fail('/authorizations', 500);

    expect(screen.text()).toContain('77.70 USD');
    expect(screen.text()).toContain('Branch Not available');
    expect(screen.text()).toContain('Authorization request: The information could not be loaded.');
    expect(screen.text()).not.toContain('This batch has not been submitted');

    screen.button('Refresh')!.click();
    screen.answer('/processing/batches/16', { ...DETAIL, batch: { ...BATCH, processingStatus: 'TRANSMITTED' } });
    screen.fail('/authorizations', 500);
    expect(screen.text()).toContain('Processing status Sent');

    screen.button('Retry')!.click();
    screen.answer('/authorizations', {
      totalFilteredRecords: 1,
      pageItems: [rawRequest({ id: 14, batchId: 16, officeName: 'North Branch' })]
    });
    expect(screen.text()).toContain('Branch North Branch');
    expect(screen.text()).not.toContain('could not be loaded');
  });

  it('does not repeat an earlier "not submitted" after a failed look-up', () => {
    screen.answer('/processing/batches/16', DETAIL);
    screen.answer('/authorizations', { totalFilteredRecords: 0, pageItems: [] });
    expect(screen.text()).toContain('This batch has not been submitted');

    screen.button('Refresh')!.click();
    screen.answer('/processing/batches/16', DETAIL);
    screen.fail('/authorizations', 500);

    expect(screen.text()).not.toContain('This batch has not been submitted');
    expect(screen.text()).toContain('Branch Not available');
  });

  it('explains that processing belongs to the head office', () => {
    screen.fail('/processing/batches/16', 403, refusal('head.office.required'));

    expect(screen.text()).toContain('Only head office users can see this information.');
  });
});
