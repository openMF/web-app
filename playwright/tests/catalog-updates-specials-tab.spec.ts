/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

// WEB-1497: Catalog Updates is used from the Specials tab, as the WEB-1254 user story requires.
// Deterministic synthetic HTTP fixtures only: the browser never reaches a backend, and every synchronization
// below is answered by the fixture, never executed against a real environment.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

type Category = 'GENERAL' | 'ACCOUNTING' | 'USERS';

const CATALOG_PAGE = /#\/specials\/catalog-updates$/;
const WORKSPACE = /#\/organization\/base-teller$/;

let permissions: string[];
let catalogs: Record<Category, Record<string, unknown>>;
let synchronizations: Category[];
let statusReads: number;
let unexpectedWrites: string[];

const catalog = (category: Category, status: string, at: string) => ({
  category,
  lastUpdatedAt: at,
  lastAttemptAt: at,
  needsUpdate: status !== 'CURRENT',
  status,
  failureCode: null
});

test.beforeEach(async ({ page }) => {
  permissions = ['ALL_FUNCTIONS'];
  synchronizations = [];
  statusReads = 0;
  unexpectedWrites = [];
  // The state shown in the WEB-1497 recording.
  catalogs = {
    GENERAL: catalog('GENERAL', 'CURRENT', '2026-11-06T10:31:19Z'),
    ACCOUNTING: catalog('ACCOUNTING', 'UPDATE_REQUIRED', '2026-10-20T14:43:29Z'),
    USERS: catalog('USERS', 'UPDATE_REQUIRED', '2026-10-20T14:43:30Z')
  };
  await page.context().addInitScript(() => {
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  });
  await page.context().route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, productionMode: true };'
    })
  );
  await page.context().route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const sync = path.match(/\/v2\/base-teller\/catalog-updates\/(GENERAL|ACCOUNTING|USERS)\/sync$/);
    if (sync && request.method() === 'POST') {
      const category = sync[1] as Category;
      synchronizations.push(category);
      catalogs[category] = catalog(category, 'CURRENT', '2026-12-04T12:00:00Z');
      await route.fulfill({ json: catalogs[category] });
    } else if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith('/v2/base-teller/catalog-updates')) {
      statusReads++;
      await route.fulfill({ json: Object.values(catalogs) });
    } else {
      await route.fulfill({ json: [] });
    }
  });
});

test.afterEach(() => {
  expect(unexpectedWrites).toEqual([]);
});

async function signIn(page: Page, url: string): Promise<void> {
  await page.addInitScript((granted: string[]) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: granted,
        roles: [],
        userId: 1497,
        username: 'synthetic-teller',
        officeId: 1,
        officeName: 'Synthetic Branch',
        shouldRenewPassword: false
      })
    );
  }, permissions);
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00Z'));
  await page.goto(url);
}

const specialsTab = (page: Page) => page.locator('#mifosx-toolbar .specials-link');
const card = (page: Page, name: string) => page.locator('.catalog-card', { hasText: name });

test('opens from the Specials tab and synchronizes Accounting and Users with the backend results', async ({
  page
}, info) => {
  await signIn(page, '/#/home');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await specialsTab(page).click();
  await page.getByRole('menuitem', { name: 'Catalog Updates' }).click();

  await expect(page).toHaveURL(CATALOG_PAGE);
  await expect(specialsTab(page)).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.breadcrumb-trail')).toHaveText(/Specials\s*›\s*Catalog Updates/);
  await expect(page.locator('.catalog-card')).toHaveCount(3);
  await expect(card(page, 'General Catalogs').locator('.status')).toHaveText('Current');
  await expect(card(page, 'Accounting').locator('.status')).toHaveText('Update Required');
  await expect(card(page, 'Users').locator('.status')).toHaveText('Update Required');
  // Opening the tab only reads the statuses.
  expect(synchronizations).toEqual([]);

  const accounting = page.waitForResponse((response) => response.url().endsWith('/ACCOUNTING/sync'));
  await card(page, 'Accounting').getByRole('button', { name: 'Update Accounting' }).click();
  expect((await (await accounting).json()).status).toBe('CURRENT');
  await expect(card(page, 'Accounting').locator('.status')).toHaveText('Current');
  await expect(card(page, 'Accounting')).toContainText('04 December 2026 12:00:00');
  await expect(card(page, 'Users').locator('.status')).toHaveText('Update Required');

  await card(page, 'Users').getByRole('button', { name: 'Update Users' }).click();
  await expect(card(page, 'Users').locator('.status')).toHaveText('Current');
  await expect(page.locator('.catalog-card .status')).toHaveText([
    'Current',
    'Current',
    'Current'
  ]);
  expect(synchronizations).toEqual([
    'ACCOUNTING',
    'USERS'
  ]);
  await page.screenshot({ path: info.outputPath('after-catalog-updates-in-specials.png') });
});

test('keeps the latest statuses across leaving, direct links, history, refresh and the former URL', async ({
  page
}) => {
  await signIn(page, '/#/specials/catalog-updates');
  await card(page, 'Accounting').getByRole('button', { name: 'Update Accounting' }).click();
  await expect(card(page, 'Accounting').locator('.status')).toHaveText('Current');
  expect(statusReads).toBe(1);

  // Leave, then come back through the Base Teller workspace shortcut: the statuses are read again.
  await page.goto('/#/organization/base-teller');
  await page.locator('[data-operation="catalogUpdates"]').click();
  await expect(page).toHaveURL(CATALOG_PAGE);
  await expect(card(page, 'Accounting').locator('.status')).toHaveText('Current');
  expect(statusReads).toBe(2);

  await page.goBack();
  await expect(page).toHaveURL(WORKSPACE);
  await page.goForward();
  await expect(page).toHaveURL(CATALOG_PAGE);
  await expect(card(page, 'Accounting').locator('.status')).toHaveText('Current');

  await page.reload();
  await expect(specialsTab(page)).toHaveAttribute('aria-current', 'true');
  await expect(card(page, 'Accounting').locator('.status')).toHaveText('Current');

  // The former URL opens the same screen, and Back does not bounce through the redirect again.
  await page.goto('/#/organization/base-teller');
  await page.goto('/#/organization/base-teller/catalog-updates');
  await expect(page).toHaveURL(CATALOG_PAGE);
  await expect(card(page, 'Users').locator('.status')).toHaveText('Update Required');
  await page.goBack();
  await expect(page).toHaveURL(WORKSPACE);
  expect(synchronizations).toEqual(['ACCOUNTING']);
});

test('lets a read-only user view the statuses without any update action', async ({ page }) => {
  permissions = ['READ_BASE_TELLER_CATALOG_UPDATE'];
  await signIn(page, '/#/specials/catalog-updates');

  await expect(specialsTab(page)).toBeVisible();
  await expect(page.locator('.catalog-card')).toHaveCount(3);
  await expect(page.locator('.catalog-card button')).toHaveCount(0);
  expect(synchronizations).toEqual([]);
});

test('keeps a user without catalog permission out of the tab, its menu and its former URL', async ({ page }) => {
  permissions = ['DEPOSIT_SAVINGSACCOUNT'];
  await signIn(page, '/#/specials/catalog-updates');
  await expect(page).toHaveURL(WORKSPACE);
  await expect(specialsTab(page)).toHaveCount(0);
  await expect(page.locator('[data-operation="catalogUpdates"]')).toHaveCount(0);

  await page.goto('/#/organization/base-teller/catalog-updates');
  await expect(page).toHaveURL(WORKSPACE);
  expect(statusReads).toBe(0);
});
