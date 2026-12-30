/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TreasuryHarness } from './testing/treasury-harness';
import { canUseTreasury } from './treasury-access';
import { TREASURY_ROUTES } from './treasury.routes';

describe('treasury access', () => {
  it('follows the rules of the backend', () => {
    expect(canUseTreasury(['READ_TREASURY'], 'READ_TREASURY')).toBe(true);
    expect(canUseTreasury(['ALL_FUNCTIONS'], 'APPROVE_TREASURY_BATCH')).toBe(true);
    expect(canUseTreasury(['ALL_FUNCTIONS_READ'], 'READ_TREASURY')).toBe(true);
    expect(canUseTreasury(['ALL_FUNCTIONS_READ'], 'APPROVE_TREASURY_BATCH')).toBe(false);
    expect(canUseTreasury(['READ_TREASURY'], 'APPROVE_TREASURY_BATCH')).toBe(false);
    expect(canUseTreasury(['APPROVE_TREASURY_BATCH'], 'READ_TREASURY')).toBe(false);
  });

  it.each([
    '',
    '/authorizations',
    '/authorizations/3',
    '/exceptions',
    '/exceptions/3',
    '/processing',
    '/processing/issues',
    '/processing/runs/1',
    '/reconciliation',
    '/reconciliation/records/1',
    '/reconciliation/transactions/1',
    '/reports',
    '/daily',
    '/audit',
    '/configuration',
    '/configuration/edit',
    '/configuration/versions/2',
    '/batches/16'
  ])('sends a user without permission away from %s before anything is requested', async (url) => {
    const page = await TreasuryHarness.open(url, ['READ_CLIENT']);

    expect(page.url).toBe('/organization');
    page.http.verify();
  });

  it('offers no route without a screen', () => {
    const paths = (TREASURY_ROUTES[0].children ?? []).flatMap((route) =>
      route.children ? route.children.map((child) => `${route.path}/${child.path}`) : [route.path]
    );
    expect(paths).toEqual([
      '',
      'authorizations/',
      'authorizations/:authorizationId',
      'exceptions/',
      'exceptions/:authorizationId',
      'processing/',
      'processing/batches',
      'processing/issues',
      'processing/runs',
      'processing/runs/:runId',
      'reconciliation/',
      'reconciliation/records',
      'reconciliation/records/:entryId',
      'reconciliation/transactions',
      'reconciliation/transactions/:entryId',
      'reports',
      'daily',
      'audit',
      'configuration/',
      'configuration/edit',
      'configuration/versions/:version',
      'batches/:batchId'
    ]);
  });
});
