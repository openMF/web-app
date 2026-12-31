/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:4317';

export default defineConfig({
  testDir: './playwright/tests',
  testMatch: 'record-loading.spec.ts',
  timeout: 45000,
  retries: 0,
  workers: 1,
  use: { ...devices['Desktop Chrome'], baseURL, trace: 'retain-on-failure' },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npm run env && npx ng serve --port 4317', url: baseURL, reuseExistingServer: true, timeout: 180000 }
});
