/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, test } from '@playwright/test';

/** Run only with a disposable synthetic customer and a verified savings-plugin BE-04/BE-05 deployment. */
const clientId = Number(process.env.INVESTMENT_CONTRACTING_CLIENT_ID);
const productId = Number(process.env.INVESTMENT_CONTRACTING_PRODUCT_ID);
const mainId = Number(process.env.INVESTMENT_CONTRACTING_MAIN_ACCOUNT_ID);
const tenant = process.env.INVESTMENT_LIVE_TENANT ?? 'default';
const api = '/fineract-provider/api/v1';
const applications = api + '/investment-applications';
const simulations = api + '/investment-products/simulations';

test('Investment contracting — prepares and reviews a draft through local Fineract', async ({
  page,
  request,
  baseURL
}) => {
  test.skip(
    process.env.INVESTMENT_CONTRACTING_LIVE !== '1' || !clientId || !productId || !mainId,
    'Requires a local BE-04/BE-05 instance with disposable client, product, and Main Account IDs.'
  );
  expect([
    'localhost',
    '127.0.0.1'
  ]).toContain(new URL(baseURL!).hostname);

  const headers = { 'Fineract-Platform-TenantId': tenant };
  const authentication = await request.post(api + '/authentication', {
    headers,
    data: { username: process.env.E2E_USERNAME ?? 'mifos', password: process.env.E2E_PASSWORD ?? 'password' }
  });
  expect(authentication.status()).toBe(200);
  const credentials = await authentication.json();
  const authorized = { ...headers, Authorization: 'Basic ' + credentials.base64EncodedAuthenticationKey };
  const template = await request.get(applications + '/template', { headers: authorized });
  expect(template.status()).toBe(200);
  expect(await template.json()).toMatchObject({
    nativeSubmissionSupported: true,
    approvalSupported: true,
    activationSupported: true
  });
  const main = await request.get(api + '/savings/account-relationships/clients/' + clientId + '/main', {
    headers: authorized
  });
  expect(main.status()).toBe(200);
  expect((await main.json()).relationships[0]).toMatchObject({ clientId, savingsAccountId: mainId, active: true });
  const product = await request.get(api + '/investment-products/configuration/' + productId, { headers: authorized });
  expect(product.status()).toBe(200);
  const config = await product.json();
  expect(config.validation.policyValidated).toBe(true);
  const dateTemplate = await request.get(api + '/investment-products/' + productId + '/rates/template', {
    headers: authorized
  });
  expect(dateTemplate.status()).toBe(200);
  const { businessDate } = await dateTemplate.json();
  expect(businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.addInitScript(
    ({ credentials, tenant }) => {
      localStorage.setItem('mifosXCredentials', JSON.stringify({ ...credentials, rememberMe: true }));
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXTenantIdentifier', tenant);
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    },
    { credentials, tenant }
  );
  const writes: string[] = [];
  const blocked: string[] = [];
  await page.route('**/fineract-provider/**', (route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    if (/^(GET|HEAD|OPTIONS)$/.test(method)) return route.continue();
    const relative = path.startsWith(applications) ? path.slice(applications.length) : null;
    const entry = method + ' ' + path;
    const authorizedWrite =
      (method === 'POST' && (path === simulations || path === simulations + '/validate')) ||
      (method === 'POST' &&
        (relative === '' ||
          /^\/[a-f0-9-]{36}\/(beneficiaries|contracts(?:\/\d+\/document)?|validate|submit)$/.test(relative ?? ''))) ||
      (method === 'POST' && path === `${api}/clients/${clientId}/documents`) ||
      (method === 'PUT' && /^\/[a-f0-9-]{36}(?:\/beneficiaries\/[a-f0-9-]{36})?$/.test(relative ?? ''));
    if (authorizedWrite) {
      writes.push(entry);
      return route.continue();
    }
    blocked.push(entry);
    return route.abort('blockedbyclient');
  });
  // Material marks a step that is not completed yet as disabled, although it can be opened next.
  const tab = async (label: string) => {
    const header = page.getByRole('tab', { name: new RegExp(label) });
    await expect(async () => {
      await header.click({ force: true });
      await expect(header).toHaveAttribute('aria-selected', 'true', { timeout: 500 });
    }).toPass();
  };
  await page.goto(`/#/clients/${clientId}/investment-contracting`);
  await page.getByRole('combobox', { name: 'Product', exact: true }).click();
  const nativeProducts = await request.get(api + '/fixeddepositproducts', { headers: authorized });
  expect(nativeProducts.status()).toBe(200);
  const selected = (await nativeProducts.json()).find((item: { id: number; name: string }) => item.id === productId);
  await page.getByRole('option', { name: selected.name, exact: true }).click();
  const principal = process.env.INVESTMENT_CONTRACTING_AMOUNT ?? '1000.00';
  const revisedPrincipal = process.env.INVESTMENT_CONTRACTING_REVISED_AMOUNT ?? '1200.00';
  await page.getByLabel(/Investment Amount/).fill(principal);
  await page.getByRole('spinbutton', { name: 'Investment Term', exact: true }).fill('90');
  await page.getByLabel('Requested Start Date').fill(businessDate);
  await tab('Main Account & Funding');
  await page.getByRole('combobox', { name: 'Funding Account' }).click();
  await page.getByRole('option', { name: new RegExp('Main Account.*' + mainId) }).click();
  const created = page.waitForResponse(
    (response) => response.url().endsWith(applications) && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Save Application Draft' }).click();
  const createdResponse = await created;
  expect(createdResponse.status()).toBe(200);
  const draft = await createdResponse.json();
  expect(draft).toMatchObject({ applicationStatus: 'DRAFT', fundingStatus: 'NOT_STARTED', revision: 1 });
  expect(draft.nativeFixedDepositAccountId ?? null).toBeNull();
  await expect(page).toHaveURL(new RegExp(draft.applicationId + '$'));

  await tab('Investment Summary');
  await page.getByLabel(/Investment Amount/).fill(revisedPrincipal);
  await tab('Main Account & Funding');
  const updated = page.waitForResponse(
    (response) =>
      response.url().includes(draft.applicationId + '?expectedRevision=1') && response.request().method() === 'PUT'
  );
  await page.getByRole('button', { name: 'Save Application Draft' }).click();
  expect((await updated).status()).toBe(200);

  const fillBeneficiary = async (name: string, percentage: string, identity: string) => {
    await page.getByLabel('Beneficiary Full Name').fill(name);
    await page.getByLabel('Relationship to Customer').fill('Sibling');
    await page.getByLabel('Identity Type').fill('Synthetic ID');
    await page.getByLabel('Identity Number').fill(identity);
    await page.getByLabel('Contact Information').fill('synthetic@example.invalid');
    await page.getByLabel('Participation Percentage').fill(percentage);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
  };
  await tab('Beneficiary Registration');
  await page.getByRole('button', { name: 'Add Beneficiary' }).click();
  await fillBeneficiary('Synthetic One', '33.33', 'FE03-SYN-001');
  await expect(page.getByRole('rowheader', { name: 'Synthetic One' })).toBeVisible();
  await page.getByRole('button', { name: 'Add Beneficiary' }).click();
  await fillBeneficiary('Synthetic Two', '66.67', 'FE03-SYN-002');
  await expect(page.getByText('Allocation Complete', { exact: true })).toBeVisible();
  await page
    .getByRole('row', { name: /Synthetic One/ })
    .getByRole('button', { name: 'Edit Beneficiary' })
    .click();
  await expect(page.getByLabel('Identity Number')).toHaveValue('');
  await fillBeneficiary('Synthetic One Revised', '33.33', 'FE03-SYN-001');
  await expect(page.getByRole('rowheader', { name: 'Synthetic One Revised' })).toBeVisible();

  await tab('Contract Review');
  await page.getByRole('button', { name: 'Prepare Contract Record' }).click();
  await expect(page.getByText('Contract preparation record created.')).toBeVisible();
  // The document that was signed outside this application is stored with the customer and linked to the record.
  await page.getByRole('button', { name: 'Upload Document' }).click();
  const upload = page.getByRole('dialog');
  await upload.getByLabel('File Name').fill('synthetic-signed-contract.pdf');
  await upload.locator('input[type="file"]').setInputFiles({
    name: 'synthetic-signed-contract.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 synthetic')
  });
  await upload.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.getByRole('button', { name: 'Link Document' }).click();
  await expect(page.getByText('The signed contract was linked.')).toBeVisible();
  await page.getByRole('button', { name: 'Contract Version History' }).click();
  await page.getByRole('button', { name: 'View Revision 1' }).click();
  await expect(page.getByRole('heading', { name: 'View Revision 1' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.locator('mat-sidenav-content').evaluate((scrollable) => scrollable.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/investment-contracting/10-live-contract.png', animations: 'disabled' });

  await tab('Readiness & Status');
  await page.getByRole('button', { name: 'Check Prerequisites' }).click();
  await expect(page.getByText('Prerequisites checked.')).toBeVisible();
  await page.getByRole('button', { name: 'Application Audit History' }).click();
  await expect(page.getByRole('rowheader', { name: 'Application Draft Updated' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Prerequisites Checked' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for Authorization' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /confirm/i })
    .click();
  // Whoever prepared the application cannot authorize it, so nothing is opened or debited here.
  await expect(page.getByText(/another user must authorize it/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Authorize and Open Investment' })).toHaveCount(0);
  const listed = await request.get(`${applications}?clientId=${clientId}&search=${draft.applicationId}`, {
    headers: authorized
  });
  expect((await listed.json()).pageItems).toMatchObject([
    { applicationId: draft.applicationId, lifecycle: 'PENDING_AUTHORIZATION', fundingStatus: 'NOT_STARTED' }
  ]);
  expect(writes).toHaveLength(10);

  await page.goto(`/#/clients/${clientId}/investment-simulator`);
  await page.getByRole('radio', { name: selected.name, exact: true }).check();
  const next = (name: RegExp) =>
    page.getByRole('tabpanel', { name }).getByRole('button', { name: 'Next', exact: true }).click();
  await next(/Select Product/);
  await page.getByLabel(/^Investment Amount/).fill(principal);
  await next(/Investment Amount/);
  await page.getByLabel(/^Investment Term \(days\)/).fill('90');
  await next(/Investment Term/);
  await next(/Investment Options/);
  const simulated = page.waitForResponse(
    (response) => response.url().endsWith(simulations) && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: /^(Simulate|Simulate Without Funds)$/ }).click();
  const quoteResponse = await simulated;
  expect(quoteResponse.status()).toBe(200);
  const { simulationId } = await quoteResponse.json();
  await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
  const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
  await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toBeVisible();
  await tab('Main Account & Funding');
  await page.getByRole('combobox', { name: 'Funding Account' }).click();
  await page.getByRole('option', { name: new RegExp('Main Account.*' + mainId) }).click();
  const quoted = page.waitForResponse(
    (response) => response.url().endsWith(applications) && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Save Application Draft' }).click();
  const quotedResponse = await quoted;
  expect(quotedResponse.status()).toBe(200);
  expect((await quotedResponse.json()).request.simulationId).toBe(simulationId);
  expect(blocked).toEqual([]);
});
