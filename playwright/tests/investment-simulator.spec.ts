/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect, Page } from '@playwright/test';
import { investmentSession } from '../fixtures/investment-products';
import { simulatorBackend } from '../fixtures/investment-simulator';

const shots = 'test-results/investment-simulator/';
const customer = (id = 7) => `/#/clients/${id}/investment-simulator`;
const step = (page: Page, name: RegExp) => page.getByRole('tabpanel', { name });
const next = (page: Page, name: RegExp) => step(page, name).getByRole('button', { name: 'Next', exact: true });

async function configure(page: Page, product: string, amount: string, term: { days: number; list?: boolean }) {
  await page.getByRole('radio', { name: product }).check();
  await next(page, /Select Product/).click();
  await page.getByLabel(/^Investment Amount \(USD\)/).fill(amount);
  await next(page, /Investment Amount/).click();
  if (term.list) {
    await page.getByRole('combobox', { name: /Investment Term \(days\)/ }).click();
    await page.getByRole('option', { name: `${term.days} days`, exact: true }).click();
  } else await page.getByLabel(/^Investment Term \(days\)/).fill(String(term.days));
  await next(page, /Investment Term/).click();
}

test.describe('Investment Simulator — mocked BE-03 contracts', () => {
  test('opens from the customer profile with a verified Main Account balance', async ({ page }) => {
    await investmentSession(page);
    await simulatorBackend(page);
    await page.goto('/#/clients/7/general');
    await page.getByRole('button', { name: 'Client actions' }).click();
    await page.getByRole('menuitem', { name: 'Investment Simulator' }).click();
    await expect(page).toHaveURL(/clients\/7\/investment-simulator$/);
    await expect(page.getByRole('heading', { name: 'Investment Simulator', level: 1 })).toBeVisible();
    const funding = page.locator('aside');
    await expect(funding.getByText('Synthetic Customer Seven')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Synthetic Customer Seven' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Customer context' }).getByText('Synthetic Customer Seven')
    ).toBeVisible();
    await expect(funding.getByRole('heading', { name: 'Customer Funding Context' })).toBeVisible();
    await expect(funding.getByText('•••• 0018')).toBeVisible();
    await expect(funding.getByText('50,000.00 USD')).toBeVisible();
    await expect(funding.getByText('Account Balance', { exact: true })).toBeVisible();
    await expect(funding.getByText('000000018')).toHaveCount(0);
    await page.screenshot({ path: shots + 'main-account-balance.png', fullPage: true });
  });

  test('enforces Product → Amount → Term and renders the BE-03 gross projection', async ({ page }) => {
    await investmentSession(page);
    const backend = await simulatorBackend(page);
    await page.goto(customer());
    await expect(page.getByRole('radio', { name: 'Synthetic Investment' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Synthetic unconfigured native product' })).toHaveCount(0);
    await expect(next(page, /Select Product/)).toBeDisabled();
    await page.screenshot({ path: shots + 'product-selection.png', fullPage: true });

    await page.getByRole('radio', { name: 'Synthetic Investment' }).check();
    await next(page, /Select Product/).click();
    const amount = page.getByLabel(/^Investment Amount \(USD\)/);
    await amount.fill('50');
    await amount.blur();
    await expect(page.getByText('The amount is below the product minimum of 100.00 USD.')).toBeVisible();
    await expect(next(page, /Investment Amount/)).toBeDisabled();
    await amount.fill('10000.00');
    await next(page, /Investment Amount/).click();
    await page.getByLabel(/^Investment Term \(days\)/).fill('90');
    // Read-only configured-rate preview from the FE-01 BE-02 selection fixture.
    await expect(page.getByText('14.000001 %')).toBeVisible();
    await expect(page.getByText(/Configuration-only lookup/)).toBeVisible();
    await page.screenshot({ path: shots + 'amount-and-term.png', fullPage: true });
    await next(page, /Investment Term/).click();
    await expect(page.getByText('Automatic reinvestment is not enabled for this product.')).toBeVisible();
    await next(page, /Investment Options/).click();

    await page.getByRole('button', { name: 'Simulate', exact: true }).click();
    const projection = page.getByRole('region', { name: 'Investment Projection' });
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toBeFocused();
    await expect(projection.getByText('175.68 USD').first()).toBeVisible();
    await expect(projection.getByText('10,175.68 USD')).toBeVisible();
    await expect(projection.getByText('Gross Estimate', { exact: true })).toBeVisible();
    await expect(projection.getByText('Taxes Not Included', { exact: true })).toBeVisible();
    await expect(projection.getByText('Non-Binding Estimate', { exact: true })).toBeVisible();
    await expect(projection.getByText(/This simulation is an estimate of gross returns only/)).toBeVisible();
    await page.screenshot({ path: shots + 'gross-yield-result.png', fullPage: true });
    const schedule = projection.getByRole('region', { name: /Payment Schedule/ });
    await expect(schedule.getByRole('columnheader', { name: 'Expected Payment Date' })).toBeVisible();
    await expect(schedule.getByText('Projected — no settlement')).toBeVisible();
    await schedule.scrollIntoViewIfNeeded();
    await page.screenshot({ path: shots + 'interest-payment-schedule.png', fullPage: true });

    expect(backend.requests).toHaveLength(1);
    expect(backend.requests[0]).toMatchObject({
      productId: 41,
      investmentAmount: '10000.00',
      termDays: 90,
      startDate: '2026-11-19',
      interestPayoutMode: 'AT_MATURITY',
      fundingContext: { mode: 'QUOTE_ONLY' }
    });
    // No account, deposit, transfer or journal request is ever issued.
    expect(backend.writes.every((write) => write.path === '/investment-products/simulations')).toBe(true);
  });

  test('offers only CEDE policy terms and shows renewal blockers without inventing rates', async ({ page }) => {
    await investmentSession(page);
    await simulatorBackend(page);
    await page.goto(customer());
    await page.getByRole('radio', { name: 'Synthetic CEDE' }).check();
    await next(page, /Select Product/).click();
    await page.getByLabel(/^Investment Amount \(USD\)/).fill('5000.00');
    await next(page, /Investment Amount/).click();
    await page.getByRole('combobox', { name: /Investment Term \(days\)/ }).click();
    await expect(page.getByRole('option', { name: '60 days', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: '75 days', exact: true })).toHaveCount(0);
    await page.getByRole('option', { name: '90 days', exact: true }).click();
    await next(page, /Investment Term/).click();
    await expect(page.getByText('Monthly', { exact: true })).toBeVisible();
    await page.getByRole('switch', { name: 'Automatic Reinvestment' }).click();
    await expect(page.getByText('Up to 2 reinvestment cycles for this term.')).toBeVisible();
    await page.getByLabel(/^Number of Reinvestment Cycles/).fill('3');
    await expect(next(page, /Investment Options/)).toBeDisabled();
    await page.getByLabel(/^Number of Reinvestment Cycles/).fill('1');
    await next(page, /Investment Options/).click();
    await page.getByRole('button', { name: 'Simulate', exact: true }).click();
    const projection = page.getByRole('region', { name: 'Investment Projection' });
    await expect(projection.getByText(/Partial projection: some cycles/)).toBeVisible();
    const cycles = projection.getByRole('region', { name: 'Reinvestment Schedule' });
    await expect(cycles.getByText('Future rate unavailable', { exact: true })).toBeVisible();
    await expect(projection.getByText('Unavailable', { exact: true }).first()).toBeVisible();
    await cycles.scrollIntoViewIfNeeded();
    await page.screenshot({ path: shots + 'reinvestment-projection.png', fullPage: true });
  });

  test('simulates without funds when the balance is insufficient', async ({ page }) => {
    await investmentSession(page);
    const backend = await simulatorBackend(page);
    backend.balance = '5000.00';
    await page.goto(customer());
    await configure(page, 'Synthetic Investment', '10000.00', { days: 90 });
    const funding = page.locator('aside');
    await expect(funding.getByText('Insufficient Funds')).toBeVisible();
    await expect(funding.getByText('Simulation is available without sufficient funds.')).toBeVisible();
    await next(page, /Investment Options/).click();
    await page.getByRole('button', { name: 'Simulate Without Funds' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toBeVisible();
    await page.screenshot({ path: shots + 'simulation-without-funds.png', fullPage: true });
    expect(backend.requests[0].fundingContext).toEqual({ mode: 'QUOTE_ONLY' });
  });

  test('simulates for a customer without a linked Main Account', async ({ page }) => {
    await investmentSession(page);
    await simulatorBackend(page);
    await page.goto(customer(8));
    await expect(page.getByText('No Main Account is linked to this customer.').first()).toBeVisible();
    await configure(page, 'Synthetic Investment', '1000.00', { days: 30 });
    await next(page, /Investment Options/).click();
    await page.getByRole('button', { name: 'Simulate Without Funds' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toBeVisible();
  });

  test('keeps account details hidden without account read permission', async ({ page }) => {
    await investmentSession(page, [
      'READ_FIXEDDEPOSITPRODUCT',
      'READ_INVESTMENT_PRODUCT_POLICY',
      'READ_INVESTMENT_RATE',
      'READ_INVESTMENT_SIMULATION',
      'CREATE_INVESTMENT_SIMULATION',
      'READ_SAVINGS_ACCOUNT_RELATIONSHIP'
    ]);
    await simulatorBackend(page);
    const accountReads: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/savingsaccounts/')) accountReads.push(request.url());
    });
    await page.goto(customer());
    await expect(
      page.getByText("You do not have permission to view this customer's Main Account balance.").first()
    ).toBeVisible();
    await expect(page.getByText('•••• 0018')).toHaveCount(0);
    await expect(page.getByText('Your Recent Quotations')).toHaveCount(0);
    expect(accountReads).toEqual([]);
  });

  test('confirms an uncertain outcome by resending the same request key', async ({ page }) => {
    await investmentSession(page);
    const backend = await simulatorBackend(page);
    backend.failNext = 502;
    await page.goto(customer());
    await configure(page, 'Synthetic Investment', '1000.00', { days: 90 });
    await next(page, /Investment Options/).click();
    await page.getByRole('button', { name: 'Simulate', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'could not be confirmed' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Confirm Result' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toBeVisible();
    expect(backend.requests).toHaveLength(2);
    expect(backend.requests[1]).toEqual(backend.requests[0]);
  });

  test('reports an unavailable simulation API without fake results', async ({ page }) => {
    await investmentSession(page);
    const backend = await simulatorBackend(page);
    backend.simulationUnavailable = true;
    await page.goto(customer());
    await expect(page.getByRole('heading', { name: 'Simulation Unavailable' })).toBeVisible();
    await expect(page.getByText('The simulation service is unavailable.').first()).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Synthetic Investment' })).toBeDisabled();
    await expect(page.getByText('Investment Projection')).toHaveCount(0);
    expect(backend.requests).toEqual([]);
  });

  test('discards an in-flight quotation when the customer changes', async ({ page }) => {
    await investmentSession(page);
    const backend = await simulatorBackend(page);
    let release!: () => void;
    backend.hold = new Promise<void>((resolve) => (release = resolve));
    await page.goto(customer());
    await configure(page, 'Synthetic Investment', '1000.00', { days: 90 });
    await next(page, /Investment Options/).click();
    await page.getByRole('button', { name: 'Simulate', exact: true }).click();
    await expect(page.getByText('Calculating simulation…').first()).toBeVisible();
    await page.goto(customer(8));
    await expect(
      page.getByRole('region', { name: 'Customer context' }).getByText('Synthetic Customer Eight')
    ).toBeVisible();
    release();
    await expect(page.getByText('No Main Account is linked to this customer.').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Investment Projection' })).toHaveCount(0);
    await expect(page.getByText('•••• 0018')).toHaveCount(0);
  });

  test('opens a quote-only simulator from investment products and shows stored quotations read-only', async ({
    page
  }) => {
    await investmentSession(page);
    await simulatorBackend(page);
    await page.goto('/#/products/investment-products');
    await page.getByRole('link', { name: 'Simulate Investment' }).click();
    await expect(page).toHaveURL(/investment-products\/simulator$/);
    await expect(page.getByText(/Quote-only mode/)).toBeVisible();
    await expect(page.getByText('Customer Funding Context')).toHaveCount(0);
    await configure(page, 'Synthetic Investment', '1000.00', { days: 90 });
    await next(page, /Investment Options/).click();
    await expect(page.getByRole('button', { name: 'Generate Quote Only' })).toBeEnabled();
    const history = page.locator('.simulation-history');
    await history.getByRole('button', { name: /View quotation/ }).click();
    await expect(history.getByRole('heading', { name: 'Stored Quotation' })).toBeVisible();
    await expect(history.getByText('2026-11-18T09:00:00Z')).toBeVisible();
  });

  test('uses theme tokens in dark mode', async ({ page }) => {
    await investmentSession(page);
    await simulatorBackend(page);
    await page.goto(customer());
    await page.evaluate(() => document.body.classList.add('dark-theme'));
    await configure(page, 'Synthetic Investment', '10000.00', { days: 90 });
    await next(page, /Investment Options/).click();
    await page.getByRole('button', { name: 'Simulate', exact: true }).click();
    const figure = page.locator('.result-figures > div').first();
    await expect(figure).toBeVisible();
    // --ds-surface-alt switches from #f4f7fb (light) to #101d2d (dark).
    expect(await figure.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(16, 29, 45)');
    await page.screenshot({ path: shots + 'dark-theme-result.png', fullPage: true });
  });

  for (const [
    width,
    height
  ] of [
    [
      390,
      844
    ],
    [
      768,
      1024
    ],
    [
      1280,
      800
    ],
    [
      1920,
      1080
    ]
  ]) {
    test(`fits ${width}px without horizontal page overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await investmentSession(page);
      await simulatorBackend(page);
      await page.goto(customer());
      await configure(page, 'Synthetic Investment', '10000.00', { days: 90 });
      await next(page, /Investment Options/).click();
      await page.getByRole('button', { name: 'Simulate', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Investment Projection' })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${shots}layout-${width}.png`, fullPage: true });
    });
  }
});
