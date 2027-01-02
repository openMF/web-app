/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect } from '../fixtures/test-fixtures';
import { createTestCenter } from './center.factory';
import { E2E_NAME_PATTERN, generateE2EName } from '../utils/naming';

// Live-backend specs — run under the `integration` Playwright project
// (testMatch: /playwright\/factories\/.*\.factory\.spec\.ts/ in
// playwright.config.ts). No browser, no auth-setup dependency.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('createTestCenter() against live Fineract', () => {
  test('creates a pending center matching the TestCenter shape', async ({ apiSetup, cleanupGuard }) => {
    const center = await createTestCenter(apiSetup, cleanupGuard);

    expect(typeof center.resourceId).toBe('number');
    expect(center.resourceId).toBeGreaterThan(0);
    expect(center.officeId).toBeGreaterThan(0);
    // displayName is mirrored from `name` for centers — assert the
    // E2E pattern on it directly.
    expect(center.displayName).toMatch(E2E_NAME_PATTERN);
    expect(center.displayName.startsWith('E2E_center_S')).toBe(true);

    // Round-trip the create through the GET endpoint.
    const fetched = await apiSetup.api.getCenter(center.resourceId);
    expect(fetched.id).toBe(center.resourceId);
    expect(fetched.name).toBe(center.displayName);
    expect(fetched.officeId).toBe(center.officeId);
    expect(fetched.active).toBe(false);
    expect(fetched.status?.value).toBe('Pending');
  });

  test('honours name / submittedOnDate overrides', async ({ apiSetup, cleanupGuard }) => {
    // Use generateE2EName so the override embeds shard + timestamp +
    // random token — unique across parallel workers in the same ms.
    const overrideName = generateE2EName('center');
    const center = await createTestCenter(apiSetup, cleanupGuard, {
      name: overrideName,
      submittedOnDate: '15 March 2024'
    });
    expect(center.displayName).toBe(overrideName);
    const fetched = await apiSetup.api.getCenter(center.resourceId);
    expect(fetched.timeline?.submittedOnDate).toEqual([
      2024,
      3,
      15
    ]);
  });

  test('queues a working deleter on the cleanup-guard', async ({ apiSetup, cleanupGuard }) => {
    const center = await createTestCenter(apiSetup, cleanupGuard);
    expect(cleanupGuard.size()).toBe(1);

    const summary = await cleanupGuard.flush();
    expect(summary.ok).toBe(1);
    expect(summary.failed).toEqual([]);

    await expect(apiSetup.api.getCenter(center.resourceId)).rejects.toThrow(/404|not exist/i);
  });
});
