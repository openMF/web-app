/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect, Page } from '@playwright/test';

// WEB-1373: the toolbar used to run past the window on medium screens and cut off the controls at its end.
test.use({ storageState: { cookies: [], origins: [] } });

const WIDTHS = [
  768,
  769,
  800,
  846,
  900,
  1024,
  1165,
  1366
];

const toolbar = (page: Page) => page.locator('#mifosx-toolbar');

async function openHome(page: Page, language: { code: string; name: string }) {
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.env = { fineractPlatformTenantId: 'synthetic-toolbar', defaultLanguage: 'en-US', fineractApiUrl: window.location.origin };`
    })
  );
  await page.addInitScript((selected) => {
    localStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        rememberMe: true,
        userId: 9000,
        username: 'synthetic-toolbar-user',
        officeId: 1,
        officeName: 'Synthetic Office',
        roles: [],
        permissions: ['ALL_FUNCTIONS'],
        base64EncodedAuthenticationKey: btoa('synthetic:fixture'),
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXLanguage', JSON.stringify(selected));
  }, language);
  await page.route('**/fineract-provider/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/notifications')) {
      await route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    } else if (path.endsWith('/configurations')) {
      await route.fulfill({ json: { globalConfiguration: [] } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
  await page.setViewportSize({ width: 1900, height: 1100 });
  await page.goto('/#/home');
  const warning = page.getByRole('dialog');
  await warning.getByRole('button').last().click();
  await expect(warning).toBeHidden();
}

/** Controls that have to be in view at the given width. The sidenav offers the notifications on small screens. */
const requiredControls = (width: number) => [
  '.search-toggle',
  width > 1024 ? '.language-full mat-select' : '.language-compact',
  ...(width > 768 ? ['mifosx-notifications-tray button'] : []),
  'mifosx-theme-toggle button',
  '.img-button'
];

/** Names the tabs and controls that are not wholly inside the toolbar, or that lie on top of each other. */
const misplaced = (page: Page) =>
  toolbar(page).evaluate((bar) => {
    const bounds = bar.getBoundingClientRect();
    const end = Math.min(bounds.right, window.innerWidth);
    const items = Array.from(bar.querySelectorAll<HTMLElement>('.tab-link, button, mat-select'))
      .map((element) => ({
        name: element.getAttribute('aria-label') || element.textContent?.trim() || element.className,
        box: element.getBoundingClientRect()
      }))
      .filter(({ box }) => box.width > 0);
    return items
      .filter(
        ({ box }, index) =>
          box.left < bounds.left - 1 || box.right > end + 1 || (index > 0 && box.left < items[index - 1].box.right - 1)
      )
      .map(({ name }) => name);
  });

test.describe('Toolbar on medium screens', () => {
  for (const language of [
    { code: 'en', name: 'en-US' },
    { code: 'fr', name: 'fr-FR' }
  ]) {
    for (const sidenav of [
      'collapsed',
      'expanded'
    ]) {
      test(`keeps every control in view in ${language.name} with the sidenav ${sidenav}`, async ({ page }) => {
        await openHome(page, language);
        if (sidenav === 'expanded') {
          await toolbar(page).locator('> button.hide-lt-md').click();
          await expect(page.locator('mat-sidenav')).toHaveClass(/sidebar-full/);
        }

        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 1100 });
          await expect.poll(() => misplaced(page), { message: `controls out of place at ${width}px` }).toEqual([]);
          await expect(toolbar(page).locator('.tab-link:visible')).toHaveCount(width > 768 ? 5 : 1);
          for (const control of requiredControls(width)) {
            await expect(toolbar(page).locator(control), `${control} at ${width}px`).toBeVisible();
          }
        }
      });
    }
  }

  test('names the icon-only tabs and still offers the languages and Sign Out', async ({ page }) => {
    await openHome(page, { code: 'en', name: 'en-US' });
    await page.setViewportSize({ width: 1024, height: 1100 });

    await toolbar(page).getByRole('link', { name: 'Accounting' }).hover();
    await expect(page.locator('.mat-mdc-tooltip')).toHaveText('Accounting');

    await toolbar(page).getByRole('button', { name: 'Language Selector' }).click();
    await page.locator('.mat-mdc-menu-panel mat-select').click();
    await page.getByRole('option', { name: /^Français/ }).click();
    await expect(toolbar(page).getByRole('link', { name: 'Comptabilité' })).toBeVisible();
    await page.keyboard.press('Escape');

    await toolbar(page).locator('.img-button').click();
    await expect(page.getByRole('menuitem', { name: 'Se déconnecter' })).toBeInViewport();
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 1366, height: 1100 });
    await expect(toolbar(page).locator('.language-full mat-select')).toContainText('Français');
  });
});
