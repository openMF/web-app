/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:14841';
export default defineConfig({
  testDir: './playwright/tests',
  testMatch: [
    'base-teller-workspace.spec.ts',
    'cash-inventory-monitoring.spec.ts',
    'cash-drawer-pickup-readiness.spec.ts',
    'cash-exchange.spec.ts',
    'cash-transfer-drawer-recovery.spec.ts',
    'credit-payment-configuration.spec.ts',
    'denomination-catalog.spec.ts',
    'foreign-currency-teller.spec.ts',
    'returned-check-payment.spec.ts',
    'service-payment-registration.spec.ts',
    'teller-aml-withdrawal.spec.ts',
    'transaction-reversal-authorization.spec.ts'
  ],
  timeout: 60000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: './test-results/base-teller',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    storageState: { cookies: [], origins: [] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run start:local -- --host 127.0.0.1 --port 14841',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 240000
      }
});
