/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect, type Request } from '@playwright/test';
import fs from 'fs';

/**
 * Explicit opt-in against a local Fineract with savings-plugin BE-01/02/03 deployed. Use only a
 * disposable tenant with a synthetic customer and a product that has a validated policy and an
 * effective published rate. Simulations are audit-only; no account or financial write is issued.
 */
const tenant = process.env.INVESTMENT_LIVE_TENANT ?? 'default';
const productId = Number(process.env.INVESTMENT_SIMULATOR_PRODUCT_ID);
const clientId = Number(process.env.INVESTMENT_SIMULATOR_CLIENT_ID);
const amount = process.env.INVESTMENT_SIMULATOR_AMOUNT ?? '1000';
const termDays = process.env.INVESTMENT_SIMULATOR_TERM_DAYS ?? '90';

test.describe('Investment Simulator — live local Fineract', () => {
  test.skip(
    process.env.INVESTMENT_SIMULATOR_LIVE !== '1' || !productId || !clientId,
    'Requires local BE-03 plus INVESTMENT_SIMULATOR_PRODUCT_ID and INVESTMENT_SIMULATOR_CLIENT_ID.'
  );
  test('simulates through the real proxy without financial writes', async ({ page, request }) => {
    const headers = { 'Fineract-Platform-TenantId': tenant };
    const authentication = await request.post('/fineract-provider/api/v1/authentication', {
      headers,
      data: { username: process.env.E2E_USERNAME ?? 'mifos', password: process.env.E2E_PASSWORD ?? 'password' }
    });
    expect(authentication.status()).toBe(200);
    const credentials = await authentication.json();
    const auth = { ...headers, Authorization: 'Basic ' + credentials.base64EncodedAuthenticationKey };
    const template = await request.get('/fineract-provider/api/v1/investment-products/simulations/template', {
      headers: auth
    });
    expect(template.status(), 'BE-03 simulation template must be deployed').toBe(200);
    const products: { id: number; name: string }[] = await (
      await request.get('/fineract-provider/api/v1/fixeddepositproducts', { headers: auth })
    ).json();
    const product = products.find((item) => item.id === productId);
    expect(product).toBeDefined();

    await page.addInitScript(
      ({ credentials, tenant }) => {
        localStorage.setItem('mifosXCredentials', JSON.stringify({ ...credentials, rememberMe: true }));
        localStorage.setItem('mifosXServerURL', location.origin);
        localStorage.setItem('mifosXTenantIdentifier', tenant);
        localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
      },
      { credentials, tenant }
    );
    // Record every backend request when it is issued, so writes that fail without a response are still caught.
    type NetworkEntry = { method: string; path: string; status: number | null; failure: string | null };
    const network: NetworkEntry[] = [];
    const entries = new Map<Request, NetworkEntry>();
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (!path.startsWith('/fineract-provider/') || path.endsWith('/authentication')) return;
      const entry: NetworkEntry = { method: request.method(), path, status: null, failure: null };
      entries.set(request, entry);
      network.push(entry);
    });
    page.on('response', (response) => {
      const entry = entries.get(response.request());
      if (entry) entry.status = response.status();
    });
    page.on('requestfailed', (request) => {
      const entry = entries.get(request);
      if (entry) entry.failure = request.failure()?.errorText ?? 'failed';
    });
    // Unexpected backend writes are aborted in the browser, so they never reach the live proxy.
    const blocked: { method: string; path: string }[] = [];
    await page.route('**/fineract-provider/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const write = !/^(GET|HEAD|OPTIONS)$/.test(request.method());
      const allowed =
        path.endsWith('/authentication') ||
        (request.method() === 'POST' && path === '/fineract-provider/api/v1/investment-products/simulations');
      if (!write || allowed) return route.continue();
      blocked.push({ method: request.method(), path });
      return route.abort('blockedbyclient');
    });
    await page.goto(`/#/clients/${clientId}/investment-simulator`);
    await page.getByRole('radio', { name: product!.name }).check();
    await page
      .getByRole('tabpanel', { name: /Select Product/ })
      .getByRole('button', { name: 'Next' })
      .click();
    await page.getByLabel(/^Investment Amount/).fill(amount);
    await page
      .getByRole('tabpanel', { name: /Investment Amount/ })
      .getByRole('button', { name: 'Next' })
      .click();
    const term = page.getByLabel(/^Investment Term \(days\)/);
    if ((await term.evaluate((element) => element.tagName)) === 'INPUT') await term.fill(termDays);
    else {
      await term.click();
      await page.getByRole('option', { name: `${termDays} days`, exact: true }).click();
    }
    await page
      .getByRole('tabpanel', { name: /Investment Term/ })
      .getByRole('button', { name: 'Next' })
      .click();
    await page
      .getByRole('tabpanel', { name: /Investment Options/ })
      .getByRole('button', { name: 'Next' })
      .click();
    const simulated = page.waitForResponse(
      (response) =>
        response.url().endsWith('/investment-products/simulations') && response.request().method() === 'POST'
    );
    await page.getByRole('button', { name: /^(Simulate|Simulate Without Funds)$/ }).click();
    expect((await simulated).status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toBeVisible();
    fs.mkdirSync('test-results/investment-simulator', { recursive: true });
    await page.screenshot({ path: 'test-results/investment-simulator/live-result.png', fullPage: true });
    fs.writeFileSync('test-results/investment-simulator/live-network.json', JSON.stringify(network, null, 2));
    expect(blocked, 'backend writes other than the simulation POST').toEqual([]);
    const writes = network.filter((entry) => !/^(GET|HEAD|OPTIONS)$/.test(entry.method));
    expect(writes.map(({ method, path }) => ({ method, path }))).toEqual([
      { method: 'POST', path: '/fineract-provider/api/v1/investment-products/simulations' }
    ]);
  });
});
