/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

// WEB-1629. Every API call is answered by an in-memory catalog; nothing reaches a backend.
test.use({ storageState: { cookies: [], origins: [] } });

async function openCatalog(page: Page) {
  const services: any[] = [];
  const requirements: any[] = [];
  const office = { id: 1, name: 'Catalog fixture', hierarchy: '.', openingDate: [
      2020,
      1,
      1
    ] };
  const branchServices: any[] = [
    { id: 71, officeId: 1, serviceName: 'Old transfers', catalogServiceId: null, active: true, catalogActive: null }
  ];
  let nextId = 1;
  await page.addInitScript(() => {
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        username: 'catalog-fixture',
        userId: 1,
        officeId: 1,
        officeName: 'Catalog fixture',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        shouldRenewPassword: false
      })
    );
  });
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const payload = request.postDataJSON();
    const match = /\/v2\/service-catalog(?:\/(\d+))?(\/requirements)?(?:\/(\d+))?$/.exec(url.pathname);
    let json: unknown = [];
    if (match) {
      const serviceId = Number(match[1]);
      const isRequirement = !!match[2];
      const id = Number(isRequirement ? match[3] : match[1]);
      const store = isRequirement ? requirements : services;
      const index = store.findIndex((item) => item.id === id);
      const command = url.searchParams.get('command');
      if (method === 'GET' && isRequirement) {
        json = requirements
          .filter((item) => item.serviceId === serviceId)
          .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
      } else if (method === 'GET') {
        json = id ? services[index] : services;
      } else if (command) {
        services[index].active = command === 'activate';
        json = { resourceId: id };
      } else if (method === 'POST') {
        store.push({ ...payload, id: nextId, ...(isRequirement ? { serviceId } : {}) });
        json = { resourceId: nextId++ };
      } else if (method === 'PUT') {
        Object.assign(store[index], payload);
        json = { resourceId: id };
      } else if (!isRequirement && branchServices.some((item) => item.catalogServiceId === id)) {
        await route.fulfill({
          status: 403,
          json: { userMessageGlobalisationCode: 'error.msg.service.catalog.in.use' }
        });
        return;
      } else {
        store.splice(index, 1);
        json = { resourceId: id };
      }
    } else if (url.pathname.includes('/v2/offices/1/services')) {
      const branchService = branchServices.find((item) => item.id === Number(url.pathname.split('/').pop()));
      if (method === 'POST') {
        branchServices.push({ active: true, ...payload, id: 82, officeId: 1 });
      } else if (method === 'PUT') {
        Object.assign(branchService, payload);
      }
      json =
        method === 'GET'
          ? branchServices.map((item) => {
              const linked = services.find((service) => service.id === item.catalogServiceId);
              return linked ? { ...item, serviceName: linked.name, catalogActive: linked.active } : item;
            })
          : { resourceId: 82 };
    } else if (url.pathname.endsWith('/v2/offices/1/schedules')) {
      json = { officeId: 1, days: [] };
    } else if (url.pathname.endsWith('/v1/offices')) {
      json = [office];
    } else if (url.pathname.endsWith('/v1/offices/1')) {
      json = office;
    } else if (url.pathname.endsWith('/codes')) {
      json = [
        { id: 1, name: 'Customer Identifier' },
        { id: 2, name: 'Service Category' }
      ];
    } else if (url.pathname.endsWith('/codes/1/codevalues')) {
      json = [{ id: 21, name: 'Passport', active: true, position: 1 }];
    } else if (url.pathname.endsWith('/codes/2/codevalues')) {
      json = [{ id: 40, name: 'Transfers', active: true, position: 1 }];
    } else if (url.pathname.includes('/notifications')) {
      json = { pageItems: [], totalFilteredRecords: 0 };
    }
    await route.fulfill({ json });
  });
  await page.goto('/#/organization');
  await page.getByText('Service Management', { exact: true }).click();
  return { requirements, branchServices };
}

async function addRequirement(page: Page, number: number, name: string, type: string) {
  await page.getByRole('button', { name: 'Add requirement' }).click();
  const row = page.getByRole('group', { name: `Requirement ${number}`, exact: true });
  await row.getByRole('textbox', { name: 'Name' }).fill(name);
  await row.getByRole('combobox', { name: 'Type', exact: true }).click();
  await page.getByRole('option', { name: type }).click();
  return row;
}

test('a service is created with requirements, reordered, assigned to a branch, and deactivated while in use', async ({
  page
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const { requirements, branchServices } = await openCatalog(page);
  await expect(page.getByText('No services have been created yet.')).toBeVisible();

  await page.getByRole('link', { name: 'Create service' }).click();
  await page.getByRole('textbox', { name: 'Code' }).fill('REMITTANCE');
  await page.getByRole('textbox', { name: 'Name' }).fill('Remittance');
  await page.getByRole('combobox', { name: 'Category' }).click();
  await page.getByRole('option', { name: 'Transfers' }).click();
  const id = await addRequirement(page, 1, 'Official ID', 'Identity document');
  await id.getByRole('combobox', { name: 'Accepted document types' }).click();
  await page.getByRole('option', { name: 'Passport' }).click();
  await page.keyboard.press('Escape');
  await addRequirement(page, 2, 'Tracking number', 'Reference number');
  await testInfo.attach('form', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  const row = page.getByRole('row', { name: /REMITTANCE/ });
  await expect(row.getByRole('cell').nth(2)).toHaveText('Transfers');
  await expect(row.getByRole('cell').nth(3)).toHaveText('2');
  expect(requirements[0]).toMatchObject({ requirementType: 'IDENTITY_DOCUMENT', documentTypeIds: [21] });

  await row.getByRole('link', { name: 'Edit Remittance' }).click();
  const names = page.getByRole('group').getByRole('textbox', { name: 'Name' });
  await expect(names.first()).toHaveValue('Official ID');
  const handles = page.locator('.handle');
  await handles.nth(1).hover();
  await page.mouse.down();
  const target = (await handles.first().boundingBox())!;
  await page.mouse.move(target.x + 4, target.y - 24, { steps: 12 });
  await page.mouse.up();
  await expect(names.first()).toHaveValue('Tracking number');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await row.getByRole('link', { name: 'Edit Remittance' }).click();
  await expect(names.first()).toHaveValue('Tracking number');
  await expect(names.nth(1)).toHaveValue('Official ID');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/#/organization/offices/1/services');
  const tab = page.locator('mifosx-office-services-tab');
  await expect(tab.getByRole('row', { name: /Old transfers/ })).toContainText('Not linked');
  await tab.getByRole('button', { name: 'Add service', exact: true }).click();
  const dialog = page.locator('mifosx-form-dialog');
  await dialog.getByRole('combobox', { name: 'Catalog service' }).click();
  await page.getByRole('option', { name: 'Remittance' }).click();
  await dialog.getByRole('textbox', { name: 'Working Hours' }).fill('09:00-17:00');
  await dialog.getByRole('button', { name: 'Submit' }).click();
  const branchRow = tab.getByRole('row', { name: /Remittance/ });
  await expect(branchRow).toContainText('09:00-17:00');
  await branchRow.getByRole('button', { name: 'Requirements: 2' }).click();
  await expect(branchRow.getByRole('listitem')).toHaveText([
    /Tracking number/,
    /Official ID/
  ]);
  await testInfo.attach('branch', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await branchRow.getByRole('switch').click();
  await expect(branchRow.getByRole('switch')).not.toBeChecked();
  expect(branchServices[1]).toMatchObject({ active: false, workingHours: '09:00-17:00' });

  await page.goto('/#/organization/service-management');
  await row.getByRole('button', { name: 'Delete Remittance' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('dialog')).toContainText('assigned to at least one branch');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(row.getByRole('cell').nth(4)).toHaveText('Inactive');
  await testInfo.attach('list', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await page.goto('/#/organization/offices/1/services');
  await expect(branchRow.locator('.service-badge')).toHaveText('Inactive');
  expect(errors).toEqual([]);
});
