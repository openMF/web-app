/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect, Page } from '@playwright/test';

// Isolated UI contract fixtures. All API calls are intercepted; no backend writes occur.
test.use({ storageState: { cookies: [], origins: [] } });

async function mockOffices(page: Page, pluginAvailable = true) {
  const head = { id: 1, name: 'Head', hierarchy: '.' };
  const directoryOffice = { id: 2, parentId: 1, hierarchy: '.2.', name: 'Market branch' };
  const office = { ...directoryOffice, officeType: 'MOBILE', status: 'ACTIVE' };
  await page.addInitScript(
    ({ permissions }) => {
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
      localStorage.setItem('mifosXDateFormat', JSON.stringify('dd MMMM yyyy'));
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          username: 'contract-fixture',
          userId: 1,
          officeId: 1,
          officeName: 'Head',
          permissions,
          roles: [],
          shouldRenewPassword: false
        })
      );
    },
    { permissions: ['ALL_FUNCTIONS'] }
  );
  await page.route('**/assets/env.js', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body:
        (await response.text()) +
        '\nwindow.env.productionModeEnableRBAC = true;\nwindow.env.supportedLanguages = "en-US,es-MX,de-DE";'
    });
  });

  await page.route('**/fineract-provider/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/api').pop();
    let json: unknown = [];
    if (path === '/v1/offices') json = [
        head,
        directoryOffice
      ];
    if (path === '/v1/offices/2') json = directoryOffice;
    if (path === '/v2/offices') {
      if (!pluginAvailable) return route.fulfill({ status: 404, json: { error: 'Not Found' } });
      json = [
        { ...head, status: 'ACTIVE', officeType: 'FIXED' },
        office
      ];
    }
    if (path === '/v2/offices/2/operational-profile')
      json = {
        officeId: 2,
        ...office,
        statusReason: office.status === 'DISABLED' ? 'Seasonal closure' : null,
        plannedReenableOn: office.status === 'DISABLED' ? '2026-04-01' : null
      };
    if (path === '/v2/offices/2' && route.request().method() === 'POST') {
      const command = url.searchParams.get('command');
      expect(command).toBe(office.status === 'ACTIVE' ? 'disable' : 'enable');
      if (command === 'disable')
        expect(route.request().postDataJSON()).toMatchObject({
          reason: 'Seasonal closure',
          effectiveFrom: '2026-01-01',
          plannedReenableOn: '2026-04-01'
        });
      office.status = command === 'disable' ? 'DISABLED' : 'ACTIVE';
      json = { officeId: 2 };
    }
    await route.fulfill({ json });
  });
}

test('shows the directory without fabricated status when the plugin is absent', async ({ page }) => {
  await mockOffices(page, false);
  await page.goto('/#/organization/offices');
  await expect(page.getByText('Branch management requires the Savings Plugin.')).toBeVisible();
  const row = page.locator('tr:visible').filter({ hasText: 'Market branch' });
  await expect(row).toBeVisible();
  await expect(row.locator('mat-chip')).toHaveCount(0);
  await expect(row).not.toContainText('Fixed');
});

test('disable, check list status and enable a seasonal branch', async ({ page }) => {
  await mockOffices(page);
  const general = '/#/organization/offices/2/general';
  await page.goto(general);
  await page.getByRole('button', { name: 'Disable branch' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Seasonal closure' }).click();
  await dialog.locator('[formControlName="effectiveFrom"]').fill('2026-01-01');
  await dialog.locator('[formControlName="plannedReenableOn"]').fill('2026-04-01');
  await dialog.getByRole('button', { name: 'Disable branch' }).click();
  await expect(page.getByText('Planned reopening date 01 April 2026')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enable branch' })).toBeVisible();
  await page.goto('/#/organization/offices');
  await expect(page.locator('tr:visible').filter({ hasText: 'Market branch' }).locator('mat-chip')).toHaveText(
    'Disabled'
  );
  await expect(page.locator('tr:visible').filter({ hasText: 'Market branch' })).toContainText('Mobile');
  await page.goto(general);
  await page.getByRole('button', { name: 'Enable branch' }).click();
  await expect(dialog).toContainText('Seasonal closure');
  await dialog.getByRole('button', { name: 'Enable branch' }).click();
  await expect(page.getByRole('button', { name: 'Disable branch' })).toBeVisible();
  await page.goto('/#/organization/offices');
  await expect(page.locator('tr:visible').filter({ hasText: 'Market branch' }).locator('mat-chip')).toHaveText(
    'Active'
  );
});
