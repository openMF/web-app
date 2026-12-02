/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, test } from '@playwright/test';

/**
 * Read-only check against a local Fineract with the savings-plugin BE-06/BE-07/BE-08 endpoints. Every non-read
 * request is aborted, so neither POST /renewals/prepare nor POST /maturity/reconcile is ever sent.
 */
const clientId = Number(process.env.INVESTMENT_MANAGEMENT_CLIENT_ID);
const applicationId = process.env.INVESTMENT_MANAGEMENT_APPLICATION_ID ?? '';
const tenant = process.env.INVESTMENT_LIVE_TENANT ?? 'default';
const api = '/fineract-provider/api/v1';
const applications = api + '/investment-applications';

test('Investment servicing — reads a verified investment through local Fineract without writing', async ({
  page,
  request,
  baseURL
}) => {
  test.skip(
    process.env.INVESTMENT_MANAGEMENT_LIVE !== '1' || !clientId || !/^[0-9a-f-]{36}$/.test(applicationId),
    'Requires a local BE-06/BE-07/BE-08 instance with a disposable client and one of its investment application IDs.'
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
  const application = await request.get(`${applications}/${applicationId}`, { headers: authorized });
  expect(application.status()).toBe(200);
  expect((await application.json()).request.clientId).toBe(clientId);

  await page.addInitScript(
    ({ credentials, tenant }) => {
      localStorage.setItem('mifosXCredentials', JSON.stringify({ ...credentials, rememberMe: true }));
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXTenantIdentifier', tenant);
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    },
    { credentials, tenant }
  );
  const reads: string[] = [];
  const blocked: string[] = [];
  await page.route('**/fineract-provider/**', (route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    if (/^(GET|HEAD|OPTIONS)$/.test(method)) {
      if (path.startsWith(applications)) reads.push(path);
      return route.continue();
    }
    blocked.push(method + ' ' + path);
    return route.abort('blockedbyclient');
  });

  const evidence = [
    '/interest/readiness',
    '/renewals/current',
    '/maturity/status'
  ].map((suffix) =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === `${applications}/${applicationId}${suffix}`
    )
  );
  await page.goto(`/#/clients/${clientId}/investments/${applicationId}`);
  const [
    readiness,
    renewal,
    maturity
  ] = await Promise.all(evidence);
  for (const response of [
    readiness,
    renewal,
    maturity
  ]) {
    expect(response.status()).toBe(200);
  }
  // Only string fields are read here: plain JSON parsing is not exact for decimals.
  const { businessDate } = await readiness.json();
  const { maximumRenewals, remainingRenewals } = await renewal.json();
  const { nativeMaturityDate } = await maturity.json();

  await expect(page.getByLabel('Investment statuses')).toBeVisible();
  const open = async (name: string) => {
    const control = page.getByRole('tab', { name, exact: true });
    await control.click();
    await expect(control).toHaveAttribute('aria-selected', 'true');
    return page.getByRole('tabpanel', { name, exact: true });
  };
  const schedule = await open('Interest Schedule');
  if (businessDate) await expect(schedule).toContainText(businessDate);
  await open('Interest History');
  const reinvestment = await open('Reinvestment');
  if (maximumRenewals != null && remainingRenewals != null) {
    await expect(reinvestment).toContainText(`${remainingRenewals} of ${maximumRenewals} renewals remaining`);
  }
  const settlement = await open('Maturity & Settlement');
  await expect(settlement).toContainText(nativeMaturityDate ?? 'Not verified');
  await open('Transactions');
  await open('Audit History');
  await expect(await open('Overview')).toContainText(applicationId);
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.locator('mat-sidenav-content').evaluate((scrollable) => scrollable.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/investment-management/20-live-overview.png', animations: 'disabled' });

  for (const suffix of [
    '/interest/readiness',
    '/renewals/current',
    '/maturity/status'
  ]) {
    expect(reads).toContain(`${applications}/${applicationId}${suffix}`);
  }
  expect(blocked).toEqual([]);
});
