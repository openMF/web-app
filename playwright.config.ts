/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { defineConfig, devices } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { MOCKED_SPECS } from './playwright/config/mocked-specs';
import { ROLES } from './playwright/config/roles';

/**
 * Returns true when `dir` (or any subdir, recursively) contains at
 * least one `.spec.ts` file. Used to keep the multi-role auth
 * projects truly zero-cost: until somebody actually adds a spec
 * under `playwright/tests/admin/**` or `playwright/tests/restricted/**`,
 * the corresponding `setup-<role>` and `chromium-<role>` projects are
 * not registered, so CI doesn't waste time logging in users nobody
 * is testing yet.
 */
function hasSpecFiles(dir: string): boolean {
  if (!fs.existsSync(dir)) return false;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && hasSpecFiles(full)) return true;
    if (entry.isFile() && /\.spec\.ts$/.test(entry.name)) return true;
  }
  return false;
}

const ADMIN_DIR = path.resolve(__dirname, 'playwright/tests/admin');
const RESTRICTED_DIR = path.resolve(__dirname, 'playwright/tests/restricted');

const includeAdminProjects = hasSpecFiles(ADMIN_DIR) || process.env.PLAYWRIGHT_ENABLE_ADMIN_PROJECTS === '1';
const includeRestrictedProjects =
  hasSpecFiles(RESTRICTED_DIR) || process.env.PLAYWRIGHT_ENABLE_RESTRICTED_PROJECTS === '1';

/**
 * `E2E_SUITE` lets CI run the suite as two parallel jobs:
 *   mocked  → the `unit` and `mocked` projects. No backend, no global
 *             readiness probe, no login; served from the production build.
 *   backend → every other project, against the Docker Fineract stack.
 * Left unset (the local default) every project is registered.
 */
const suite = process.env.E2E_SUITE;
const MOCKED_SUITE_PROJECTS = [
  'unit',
  'mocked'
];

/**
 * Playwright configuration for Mifos X Web App E2E tests.
 *
 * Optimized for:
 * - Self-signed SSL certificate handling (local Fineract backend)
 * - CI/CD efficiency (artifacts only on failure)
 * - Debugging support (traces, videos, screenshots)
 *
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  globalSetup: process.env.CI && suite !== 'mocked' ? './playwright/global-setup.ts' : undefined,
  // Test directory
  testDir: './playwright/tests',

  // Exclude Angular component tests
  testIgnore: 'src/**',

  // Fail the build if test.only is left in source (CI safety)
  forbidOnly: !!process.env.CI,

  // Retry failed tests in CI
  retries: process.env.CI ? 2 : 0,

  // Limit parallel workers in CI
  workers: process.env.CI ? 1 : undefined,

  // Reporter configuration
  reporter: [
    [
      'html',
      { outputFolder: 'playwright-report', open: 'never' }
    ],
    ['list']
  ],

  // Global test settings
  use: {
    // Base URL for the Angular app (aligned with global-setup.ts and configurable via env for CI)
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:4200',

    // Handle self-signed certificates from Fineract backend
    ignoreHTTPSErrors: true,

    // Collect trace on failure for debugging
    trace: 'retain-on-failure',

    // Record video on failure only (storage efficient)
    video: 'retain-on-failure',

    // Screenshot on failure only
    screenshot: 'only-on-failure',

    // Default navigation timeout (increased for CI and financial app)
    navigationTimeout: 120000,

    // Default action timeout
    actionTimeout: 30000,

    // Configure backend URL for tests
    extraHTTPHeaders: {
      Accept: 'application/json'
    }
  },

  // Global test timeout (per test)
  timeout: process.env.CI ? 180000 : 120000,

  // Configure projects for authentication setup and browser testing.
  //
  // `unit` exists for pure-logic specs under `playwright/utils`,
  // `playwright/config` and a few other folders, so retry/sleep
  // infrastructure and the route helpers can be validated without a
  // browser, app server, or backend.
  //
  // Multi-role storageState scaffold (proposal WA-2.2):
  //   setup              → playwright/.auth/user.json        (default role, always on)
  //   setup-admin        → playwright/.auth/admin.json       (auto-mounted)
  //   setup-restricted   → playwright/.auth/restricted.json  (auto-mounted)
  //
  // The default `chromium` project depends only on `setup`, so the
  // existing CI footprint is unchanged. The admin / restricted
  // projects mount automatically the moment a spec lands under
  // `playwright/tests/admin/**` or `playwright/tests/restricted/**`,
  // and can also be force-enabled via PLAYWRIGHT_ENABLE_ADMIN_PROJECTS=1
  // or PLAYWRIGHT_ENABLE_RESTRICTED_PROJECTS=1 for CI matrices.
  //
  // `integration` exists for live-backend factory specs under
  // `playwright/factories/*.spec.ts` — they need a real Fineract but
  // no browser, so they bypass the `setup` project (which would burn
  // a Chromium boot on auth state we never use).
  projects: [
    {
      // Pure-logic unit tests for shared utilities (retry, sleep, ...).
      // No browser, no auth setup, no app dependency.
      name: 'unit',
      testMatch: [
        /playwright\/utils\/.*\.spec\.ts/,
        /playwright\/config\/.*\.spec\.ts/,
        /playwright\/pages\/.*\.spec\.ts/,
        /playwright\/fixtures\/.*\.spec\.ts/,
        /playwright\/factories\/client\.spec\.ts/,
        /playwright\/factories\/_shared\.spec\.ts/
      ],
      testDir: '.',
      use: { storageState: { cookies: [], origins: [] } }
    },
    {
      // Browser specs that stub every Fineract call (see
      // playwright/config/mocked-specs.ts). No `setup` dependency: they
      // seed their own session from an empty storageState.
      name: 'mocked',
      testMatch: MOCKED_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        storageState: { cookies: [], origins: [] },
        launchOptions: {
          args: ['--ignore-certificate-errors'],
          slowMo: process.env.CI ? 0 : Number(process.env.E2E_SLOW_MO ?? 500)
        }
      }
    },
    {
      // Live-backend factory specs — real Fineract HTTP, no browser.
      // Runs against `E2E_FINERACT_URL` (default https://localhost:8443)
      // and exits in seconds because no Chromium process is started.
      name: 'integration',
      testMatch: /playwright\/factories\/.*\.factory\.spec\.ts/,
      testDir: '.',
      use: { storageState: { cookies: [], origins: [] } }
    },
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      testDir: './playwright',
      retries: process.env.CI ? 2 : 0
    },
    ...(includeAdminProjects
      ? [
          {
            name: 'setup-admin',
            testMatch: /auth\.admin\.setup\.ts/,
            testDir: './playwright',
            retries: process.env.CI ? 2 : 0
          }
        ]
      : []),
    ...(includeRestrictedProjects
      ? [
          {
            name: 'setup-restricted',
            testMatch: /auth\.restricted\.setup\.ts/,
            testDir: './playwright',
            retries: process.env.CI ? 2 : 0
          }
        ]
      : []),
    {
      name: 'chromium',
      // Role-specific specs use their own auth projects. BE-01 requires a plugin
      // and classified fixtures absent from Docker; run it via playwright.be01.config.ts.
      // The live BIRT spec requires the reporting plugin, also absent from Docker;
      // run it via playwright.birt.config.ts.
      testIgnore: [
        /tests\/(admin|restricted)\//,
        /credits-workspace\.spec\.ts$/,
        /savings-products-list\.spec\.ts$/,
        /birt-run-report\.spec\.ts$/,
        /savings-product-editor\.spec\.ts$/,
        // Run by the `mocked` project instead.
        ...MOCKED_SPECS
      ],
      use: {
        ...devices['Desktop Chrome'],
        storageState: ROLES.default.storageStateFile,
        // Launch options for handling SSL in headed mode.
        // slowMo adds a delay (ms) between every action so the UI is
        // visible when running with --ui or --headed locally.
        // Override via:  E2E_SLOW_MO=2000 npx playwright test --ui ...
        // Set to 0 in CI automatically.
        launchOptions: {
          args: ['--ignore-certificate-errors'],
          slowMo: process.env.CI ? 0 : Number(process.env.E2E_SLOW_MO ?? 500)
        }
      },
      dependencies: ['setup']
    },
    ...(includeAdminProjects
      ? [
          {
            name: 'chromium-admin',
            testMatch: /tests\/admin\/.*\.spec\.ts/,
            use: {
              ...devices['Desktop Chrome'],
              storageState: ROLES.admin.storageStateFile,
              launchOptions: { args: ['--ignore-certificate-errors'] }
            },
            dependencies: ['setup-admin']
          }
        ]
      : []),
    ...(includeRestrictedProjects
      ? [
          {
            name: 'chromium-restricted',
            testMatch: /tests\/restricted\/.*\.spec\.ts/,
            use: {
              ...devices['Desktop Chrome'],
              storageState: ROLES.restricted.storageStateFile,
              launchOptions: { args: ['--ignore-certificate-errors'] }
            },
            dependencies: ['setup-restricted']
          }
        ]
      : [])
  ].filter((project) => {
    if (suite === 'mocked') return MOCKED_SUITE_PROJECTS.includes(project.name);
    if (suite === 'backend') return !MOCKED_SUITE_PROJECTS.includes(project.name);
    return true;
  }),

  // The mocked suite serves the production build (`npm run build` first).
  webServer:
    suite === 'mocked'
      ? {
          command: 'node scripts/serve-e2e-static.js',
          url: process.env.E2E_BASE_URL || 'http://localhost:4200',
          reuseExistingServer: !process.env.CI,
          timeout: 60000
        }
      : process.env.CI
        ? undefined
        : {
            command: 'npm run start:local',
            url: 'http://localhost:4200',
            reuseExistingServer: true,
            timeout: 180000
          }
});
