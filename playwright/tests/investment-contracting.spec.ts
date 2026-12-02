/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';
import { appId, contractingBackend } from '../fixtures/investment-contracting';
import { investmentSession } from '../fixtures/investment-products';

const customer = (id = 7, draft = '') => `/#/clients/${id}/investment-contracting${draft ? '/' + draft : ''}`;
const shots = 'test-results/investment-contracting/';
const steps = {
  summary: 'Investment Summary',
  funding: 'Main Account & Funding',
  beneficiary: 'Beneficiary Registration',
  contract: 'Contract Review',
  readiness: 'Readiness & Status'
};

async function step(page: Page, name: string) {
  const tab = page.getByRole('tab', { name: new RegExp(name) });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

async function capture(page: Page, file: string) {
  await page.locator('mat-sidenav-content').evaluate((scrollable) => scrollable.scrollTo(0, 0));
  await page.screenshot({ path: shots + file, animations: 'disabled' });
}

async function scenario(page: Page, amount = '10000.00') {
  await page.getByRole('combobox', { name: 'Product', exact: true }).click();
  await page.getByRole('option', { name: 'Synthetic Investment', exact: true }).click();
  await page.getByLabel(/Investment Amount/).fill(amount);
  await page.getByRole('spinbutton', { name: 'Investment Term', exact: true }).fill('90');
  await page.getByLabel('Requested Start Date').fill('2026-11-19');
}

async function mainAccount(page: Page) {
  await step(page, steps.funding);
  await page.getByRole('combobox', { name: 'Funding Account' }).click();
  await page.getByRole('option', { name: /Main Account.*18/ }).click();
}

async function beneficiary(page: Page, name: string, percentage: string, identity: string) {
  await page.getByRole('button', { name: 'Add Beneficiary', exact: true }).click();
  await page.getByLabel('Beneficiary Full Name').fill(name);
  await page.getByLabel('Relationship to Customer').fill('Sibling');
  await page.getByLabel('Identity Type').fill('Synthetic ID');
  await page.getByLabel('Identity Number').fill(identity);
  await page.getByLabel('Contact Information').fill('synthetic@example.test');
  await page.getByLabel('Participation Percentage').fill(percentage);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

async function createQuotation(page: Page) {
  await page.goto('/#/clients/7/investment-simulator');
  await page.getByRole('radio', { name: 'Synthetic Investment' }).check();
  await page
    .getByRole('tabpanel', { name: /Select Product/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page.getByLabel(/^Investment Amount \(USD\)/).fill('10000.00');
  await page
    .getByRole('tabpanel', { name: /Investment Amount/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page.getByLabel(/^Investment Term \(days\)/).fill('90');
  await page
    .getByRole('tabpanel', { name: /Investment Term/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page
    .getByRole('tabpanel', { name: /Investment Options/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
}

test.describe('Investment contracting — mocked BE-04 and BE-05 contracts', () => {
  test.use({ viewport: { width: 1440, height: 1040 } });
  test('prepares a draft, two beneficiaries and a contract record with versioned history', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    await page.goto('/#/clients/7/general');
    await page.getByRole('button', { name: 'Client actions' }).click();
    await page.getByRole('menuitem', { name: 'Investment Contracting' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Contracting', level: 1 })).toBeVisible();
    await expect(page.getByText(/Synthetic Customer Seven.*Customer #7/)).toBeVisible();
    await capture(page, '01-wizard.png');

    await scenario(page);
    await capture(page, '02-summary.png');
    await mainAccount(page);
    await expect(page.getByText('•••• 0018')).toBeVisible();
    await expect(page.getByText('50,000.00 USD')).toBeVisible();
    await capture(page, '03-funding.png');
    await page.getByRole('button', { name: 'Save Application Draft' }).dblclick();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.writes.filter((write) => write.path === '/v1/investment-applications')).toHaveLength(1);
    await expect(page.getByText('Investment application draft saved.')).toBeVisible();
    await step(page, steps.beneficiary);

    await beneficiary(page, 'First Synthetic', '33.33', 'SYN-001');
    await expect(page.getByText('Allocation Incomplete', { exact: true })).toBeVisible();
    await expect(page.getByText('66.67%', { exact: true })).toBeVisible();
    await capture(page, '04-beneficiary-registration.png');
    await step(page, steps.contract);
    await expect(page.getByRole('button', { name: 'Prepare Contract Record' })).toBeDisabled();
    await step(page, steps.beneficiary);
    await beneficiary(page, 'Second Synthetic', '66.67', 'SYN-002');
    await expect(page.getByText('Allocation Complete', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('tabpanel', { name: /Beneficiary Registration/ }).getByText('100.00%', { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('tabpanel', { name: /Beneficiary Registration/ }).getByText(/Internal Control beneficiary schema/)
    ).toBeVisible();
    await capture(page, '05-complete-allocation.png');

    await step(page, steps.contract);
    await page.getByRole('button', { name: 'Prepare Contract Record' }).click();
    await expect(page.getByText('Contract preparation record created.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generate Contract Document' })).toBeDisabled();
    await page.getByRole('button', { name: 'Contract Version History' }).click();
    await page.getByRole('button', { name: 'View Revision 1' }).click();
    await expect(page.getByRole('heading', { name: 'View Revision 1' })).toBeVisible();
    await capture(page, '06-contract-preparation.png');

    await step(page, steps.readiness);
    await expect(
      page.getByRole('tabpanel', { name: /Readiness & Status/ }).getByText(/insufficient withdrawable funds/)
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Activation', exact: true })).toBeVisible();
    await expect(page.getByText('Blocked', { exact: true })).toHaveCount(4);
    await page.getByRole('button', { name: 'Check Prerequisites' }).click();
    await expect(page.getByText('Prerequisites checked.')).toBeVisible();
    await page.getByRole('button', { name: 'Application Audit History' }).click();
    await expect(page.getByRole('rowheader', { name: 'Prerequisites Checked' })).toBeVisible();
    await capture(page, '07-readiness.png');

    await step(page, steps.beneficiary);
    await page
      .getByRole('row', { name: /First Synthetic/ })
      .getByRole('button', { name: 'Edit Beneficiary' })
      .click();
    const identity = page.getByLabel('Identity Number');
    await expect(identity).toHaveAttribute('type', 'password');
    await expect(identity).toHaveValue('');
    await identity.fill('SYN-001');
    await page.getByLabel('Beneficiary Full Name').fill('Updated Synthetic');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('rowheader', { name: 'Updated Synthetic' })).toBeVisible();
    await step(page, steps.contract);
    await expect(page.getByText('Stale', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Prepare Contract Record' }).click();
    await expect(page.getByText('Superseded', { exact: true })).toBeVisible();

    await step(page, steps.beneficiary);
    await page
      .getByRole('row', { name: /Second Synthetic/ })
      .getByRole('button', { name: 'Remove Beneficiary' })
      .click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /confirm/i })
      .click();
    await expect(page.getByText('Allocation Incomplete', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Beneficiary Revision History' }).click();
    await expect(page.getByRole('rowheader', { name: 'Beneficiary Retired' })).toBeVisible();
    await page.getByRole('button', { name: 'View Revision 2' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Second Synthetic' })).toBeVisible();
    await expect(page.getByText('SYN-002')).toHaveCount(0);

    expect(
      backend.writes.every(({ path }) =>
        /^\/v1\/investment-applications(?:\/[a-z\d-]{36}(?:\/(validate|contracts|beneficiaries(?:\/synthetic-\d+)?))?)?$/.test(
          path
        )
      )
    ).toBe(true);
    expect(backend.simulator.writes).toHaveLength(0);
  });

  test('loads a stored quotation from the simulator and drops its association after editing the amount', async ({
    page
  }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    await createQuotation(page);
    await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
    await expect(page).toHaveURL(/\/clients\/7\/investment-contracting$/);
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toBeVisible();
    await expect(summary.getByText('10,175.68 USD')).toBeVisible();
    await page.getByLabel(/Investment Amount/).fill('10000.01');
    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toBeVisible();
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records[0].request).not.toHaveProperty('simulationId');
    expect(backend.writes[0].body).toContain('"investmentAmount":10000.01');
  });

  test('marks the quotation stale when the amount changes during repricing', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    let release = () => {};
    backend.holdPreview = new Promise<void>((resolve) => (release = resolve));

    await createQuotation(page);
    const preview = page.waitForRequest((request) => request.url().endsWith('/simulations/validate'));
    await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
    await preview;
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    const amount = summary.getByLabel(/Investment Amount/);
    await expect(amount).toHaveValue('10000.00');
    await amount.fill('12000.00');
    release();

    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toBeVisible();
    await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toHaveCount(0);
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records[0].request).not.toHaveProperty('simulationId');
  });

  test('retries a product policy that failed to load without dropping loaded products', async ({ page }) => {
    await investmentSession(page);
    await contractingBackend(page);
    let policyDown = true;
    await page.route(/\/investment-products\/configuration\/41(?:\?|$)/, (route) =>
      policyDown ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.fallback()
    );
    await page.goto(customer());
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    const failure = summary.getByRole('alert').filter({ hasText: /Policies for these products could not be loaded/ });
    await expect(failure).toContainText('Synthetic Investment');
    await page.getByRole('combobox', { name: 'Product', exact: true }).click();
    await expect(page.getByRole('option', { name: 'Synthetic CEDE', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Synthetic Investment', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await failure.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(failure).toContainText('Synthetic Investment');

    policyDown = false;
    const reads = { native: 0 };
    page.on('request', (request) => {
      if (request.url().includes('/fixeddepositproducts')) reads.native++;
    });
    await failure.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(failure).toHaveCount(0);
    expect(reads.native).toBe(0);
    await scenario(page);
    await page.getByRole('combobox', { name: 'Product', exact: true }).click();
    await expect(page.getByRole('option', { name: 'Synthetic CEDE', exact: true })).toBeVisible();
  });

  test('restores a stored quotation once its product policy loads on retry', async ({ page }) => {
    await investmentSession(page);
    await contractingBackend(page);
    await createQuotation(page);
    let policyDown = true;
    await page.route(/\/investment-products\/configuration\/41(?:\?|$)/, (route) =>
      policyDown ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.fallback()
    );
    await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    const failure = summary.getByRole('alert').filter({ hasText: /Policies for these products could not be loaded/ });
    await expect(failure).toContainText('Synthetic Investment');
    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toBeVisible();

    policyDown = false;
    await failure.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(failure).toHaveCount(0);
    await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toBeVisible();
    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toHaveCount(0);
  });

  test('uses the funding readiness flag for the funding notice', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    await page.goto(customer(7, appId));
    await step(page, steps.readiness);
    const funding = page.locator('mifosx-investment-readiness section').filter({
      has: page.getByRole('heading', { name: 'Funding', exact: true })
    });
    await expect(funding.getByText('Blocked', { exact: true })).toBeVisible();
    await expect(funding.getByText(/Funding is unavailable/)).toBeVisible();

    backend.readyForFunding = true;
    await page.getByRole('button', { name: 'Refresh Readiness' }).click();
    await expect(funding.getByText('Ready', { exact: true })).toBeVisible();
    await expect(funding.getByText(/Funding is unavailable/)).toHaveCount(0);
  });

  test('recovers a lost creation response with the same key and resumes a saved draft', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.loseCreate = true;
    await page.goto(customer());
    await scenario(page);
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Application Draft' })).toBeDisabled();
    await page.evaluate((target) => (location.hash = target), customer(8).slice(2));
    await expect(page).toHaveURL(/\/clients\/7\/investment-contracting$/);
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await expect(page.getByText(/Synthetic Customer Eight/)).toHaveCount(0);
    expect(backend.writes).toHaveLength(1);
    await page.getByRole('button', { name: 'Confirm Draft Outcome' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records).toHaveLength(1);
    expect(backend.writes[1].body).toEqual(backend.writes[0].body);
    await page.goto(customer());
    await page.getByLabel('Application ID').fill(appId);
    await page.getByRole('button', { name: 'Resume Draft' }).click();
    await expect(page.locator('.draft-banner').getByText('Application Draft', { exact: true })).toBeVisible();
    await page.getByLabel(/Investment Amount/).fill('15000.00');
    await step(page, steps.funding);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect.poll(() => backend.records[0].revision).toBe(2);
    expect(backend.writes[2]).toMatchObject({ method: 'PUT', expectedRevision: '1' });
    expect(backend.writes[2].body).not.toContain('requestKey');
    await page.reload();
    await expect(page.getByLabel(/Investment Amount/)).toHaveValue('15000.00');
  });

  test('blocks customers without Main Accounts and discards obsolete customer reads', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    let release = () => {};
    backend.holdBeneficiaries = new Promise<void>((resolve) => (release = resolve));
    const beneficiaryRequest = page.waitForRequest((request) => request.url().endsWith(appId + '/beneficiaries'));
    await page.goto(customer(7, appId));
    await beneficiaryRequest;
    await page.evaluate((target) => (location.hash = target), customer(8, appId).slice(2));
    await expect(page.getByText(/draft could not be verified for the selected customer/)).toBeVisible();
    release();
    await expect(page.getByText(/Synthetic Customer Seven/)).toHaveCount(0);
    await page.goto(customer(8));
    await scenario(page);
    await step(page, steps.funding);
    await expect(page.getByText('A verified Main Account for this customer is required.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Application Draft' })).toBeDisabled();
    expect(backend.writes).toHaveLength(0);
  });

  test('keeps a lost beneficiary mutation locked until the current allocation is reviewed', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    backend.loseBeneficiary = true;
    await page.goto(customer(7, appId));
    await step(page, steps.beneficiary);
    await beneficiary(page, 'Lost Response Synthetic', '100.00', 'SYN-005');
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await page.getByRole('button', { name: 'Refresh for Review' }).click();
    await expect(page.getByRole('rowheader', { name: 'Lost Response Synthetic' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    expect(backend.writes).toHaveLength(1);
  });

  test('enforces read and write permissions for application, beneficiary and contract', async ({ page }) => {
    await investmentSession(page, [
      'READ_CLIENT',
      'READ_INVESTMENT_APPLICATION'
    ]);
    const backend = await contractingBackend(page);
    backend.seed();
    await page.goto(customer(7, appId));
    await expect(page.locator('.draft-banner').getByText('Application Draft', { exact: true })).toBeVisible();
    await step(page, steps.beneficiary);
    await expect(page.getByRole('button', { name: 'Add Beneficiary' })).toHaveCount(0);
    await step(page, steps.contract);
    await expect(page.getByRole('button', { name: 'Prepare Contract Record' })).toHaveCount(0);
    await step(page, steps.readiness);
    await expect(page.getByRole('button', { name: 'Check Prerequisites' })).toHaveCount(0);
    expect(backend.writes).toHaveLength(0);
  });

  for (const width of [
    390,
    768,
    1280,
    1920
  ]) {
    test(`fits a ${width}px viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 880 });
      await investmentSession(page);
      const backend = await contractingBackend(page);
      backend.seed();
      await page.goto(customer(7, appId));
      const stepper = page.getByRole('tablist', { name: 'Investment Contracting' });
      await expect(stepper).toHaveAttribute('aria-orientation', width < 960 ? 'vertical' : 'horizontal');
      await step(page, steps.readiness);
      await expect(
        page.getByRole('tabpanel', { name: /Readiness & Status/ }).getByText(/insufficient withdrawable funds/)
      ).toBeVisible();
      const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(horizontalOverflow).toBe(false);
      if (width === 390) {
        await step(page, steps.summary);
        await capture(page, '08-mobile-390.png');
        await page.evaluate(() => document.body.classList.add('dark-theme'));
        await expect(page.locator('body')).toHaveClass(/dark-theme/);
        await capture(page, '09-mobile-dark.png');
      }
    });
  }
});
