/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';
import { cedeId, foreignId, managementBackend, noteId } from '../fixtures/investment-management';
import { investmentSession } from '../fixtures/investment-products';

const portfolio = (client = 7) => `/#/clients/${client}/investments`;
const account = (id = noteId, tab = '', client = 7) =>
  `/#/clients/${client}/investments/${id}${tab ? '?tab=' + tab : ''}`;
const shots = 'test-results/investment-management/';
const root = '/v1/investment-applications';

async function capture(page: Page, file: string, fullPage = false) {
  await page.locator('mat-sidenav-content').evaluate((scrollable) => scrollable.scrollTo(0, 0));
  await page.screenshot({ path: shots + file, animations: 'disabled', fullPage });
}

async function tab(page: Page, name: string) {
  const control = page.getByRole('tab', { name, exact: true });
  await control.click();
  await expect(control).toHaveAttribute('aria-selected', 'true');
  return page.getByRole('tabpanel', { name, exact: true });
}

async function choose(page: Page, filter: string, option: string) {
  await page.getByRole('combobox', { name: filter, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('Investment portfolio and account servicing — mocked BE-06/07/08 contracts', () => {
  test.use({ viewport: { width: 1440, height: 1040 } });

  test('lists the investments of the customer without any stored reference and filters them', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    await page.goto('/#/clients/7/general');
    await page.getByRole('button', { name: 'Client actions' }).click();
    await page.getByRole('menuitem', { name: 'Investment Portfolio' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Portfolio', level: 1 })).toBeVisible();
    await expect(page.getByText(/Shows every investment application of this customer/)).toBeVisible();
    await expect(page.getByLabel('Investment application reference')).toHaveCount(0);

    // The investment of another customer and the native deposit outside the workflow are not listed.
    await expect(page.getByRole('row')).toHaveCount(3);
    await expect(page.getByText(foreignId)).toHaveCount(0);
    await expect(page.getByText('Synthetic legacy deposit')).toHaveCount(0);
    const note = page.getByRole('row').filter({ hasText: noteId });
    for (const fact of [
      '10,000.015 USD',
      '7.125 %',
      '2027-02-17',
      'Active',
      '000000018'
    ]) await expect(note.getByText(fact, { exact: true })).toBeVisible();
    await expect(note.getByText('Account 000000055')).toBeVisible();
    const cedeRow = page.getByRole('row').filter({ hasText: cedeId });
    await expect(cedeRow.getByText('Draft', { exact: true })).toBeVisible();
    await expect(cedeRow.getByRole('link', { name: `Open investment ${cedeId}` })).toHaveText(/Resume Draft/);
    await expect(cedeRow.getByRole('link', { name: `Open investment ${cedeId}` })).toHaveAttribute(
      'href',
      new RegExp(`/clients/7/investment-contracting/${cedeId}$`)
    );
    await capture(page, '01-portfolio-desktop.png');

    await page.getByLabel('Search investments').fill('CEDE');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(cedeRow).toBeVisible();
    await page.getByLabel('Search investments').fill('');
    await expect(page.getByRole('row')).toHaveCount(3);
    await choose(page, 'Investment Type', 'Promissory Note (Pagaré)');
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(note).toBeVisible();
    await choose(page, 'Investment Type', 'All');
    await choose(page, 'Status', 'Draft');
    await expect(cedeRow).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(2);
    await choose(page, 'Product', 'Synthetic Investment');
    await expect(page.getByText('No investments match the current search and filters.')).toBeVisible();
    await choose(page, 'Status', 'All');
    await expect(note).toBeVisible();
    await choose(page, 'Product', 'All');
    await page.getByLabel('Maturity from').fill('2027-03-01');
    await expect(page.getByText('No investments match the current search and filters.')).toBeVisible();
    await page.getByLabel('Maturity through').fill('2027-02-01');
    await expect(page.getByText('The maturity range must end on or after its start.')).toBeVisible();
    await page.getByLabel('Maturity from').fill('');
    await page.getByLabel('Maturity through').fill('');
    await expect(page.getByRole('row')).toHaveCount(3);
    await page.getByRole('columnheader', { name: 'Product' }).click();
    await expect(page.getByRole('row').nth(1)).toContainText(cedeId);
    await capture(page, '02-portfolio-filtered.png');
    for (const query of [
      'search=CEDE',
      'investmentType=PROMISSORY_NOTE',
      'status=DRAFT',
      'productId=41',
      'maturityFrom=2027-03-01',
      'orderBy=productName&sortOrder=ASC'
    ]) expect(backend.reads.some((path) => path.startsWith(root + '?') && path.includes(query))).toBe(true);

    // Nothing depends on this browser: the list is the same after its storage was cleared.
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(noteId);
    await page.reload();
    await expect(page.getByRole('row')).toHaveCount(3);
    await page.getByRole('link', { name: `Open investment ${noteId}` }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/7/investments/${noteId}`));
    await expect(page.getByRole('heading', { name: /Investment Account/, level: 1 })).toBeVisible();
    expect(backend.writes).toEqual([]);
  });

  test('pages through the backend and separates an empty portfolio from a failed one', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    const [note] = backend.investments;
    backend.investments = Array.from({ length: 12 }, (_, index) => ({
      ...note,
      applicationId: noteId.slice(0, -2) + String(index + 10),
      createdAtUtc: `2026-11-${index + 10}T15:00:00Z`
    }));
    await page.goto(portfolio());
    await expect(page.getByRole('row')).toHaveCount(11);
    await expect(page.getByText('1 – 10 of 12')).toBeVisible();
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByRole('row')).toHaveCount(3);
    expect(backend.reads.some((path) => path.includes('offset=10&limit=10'))).toBe(true);

    backend.failures.set(root, 503);
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /Backend unavailable/ })).toBeVisible();
    await expect(page.getByText('This customer has no investments yet.')).toHaveCount(0);
    backend.failures.clear();
    backend.investments = [];
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('This customer has no investments yet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Prepare New Investment' })).toBeVisible();
  });

  test('keeps application, funding and native statuses separate across the account tabs', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    await page.goto(account());
    await expect(page.getByLabel('Investment statuses')).toContainText('Draft');
    await expect(page.getByLabel('Investment statuses')).toContainText('Not started');
    await expect(page.getByLabel('Investment statuses')).toContainText('Active');
    await expect(page.getByText(/are executed only by native Fineract/)).toBeVisible();

    const overview = page.getByRole('tabpanel', { name: 'Overview' });
    await expect(overview.getByText('10,000.015 USD').first()).toBeVisible();
    await expect(overview.getByText('7.125 %').first()).toBeVisible();
    await expect(overview.getByText('2027-02-17').first()).toBeVisible();
    await expect(overview.getByText('Tax integration has not been verified.').first()).toBeVisible();
    await expect(overview.getByText('TAX_INTEGRATION_UNVERIFIED').first()).toBeVisible();
    await capture(page, '03-account-overview.png', true);

    const schedule = await tab(page, 'Interest Schedule');
    await expect(page).toHaveURL(/tab=schedule/);
    await expect(schedule.getByText(/Projected gross interest only/)).toBeVisible();
    await expect(schedule.getByText('175.684193 USD').first()).toBeVisible();
    await capture(page, '04-interest-schedule.png', true);

    const history = await tab(page, 'Interest History');
    await expect(history.getByText('Reversed', { exact: true })).toBeVisible();
    await expect(history.getByText('Reversal', { exact: true })).toBeVisible();
    await expect(history.getByText('12.345678 USD')).toBeVisible();
    await expect(history.getByText('11.111111 USD')).toBeVisible();
    await expect(history.getByText(/No verified capitalization evidence exists/)).toBeVisible();
    await capture(page, '05-interest-history.png', true);

    const ledger = await tab(page, 'Transactions');
    await expect(ledger.getByRole('row')).toHaveCount(7);
    await expect(ledger.getByText('Candidate, attribution required')).toBeVisible();
    await ledger.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Reversed', exact: true }).click();
    await expect(ledger.getByRole('row')).toHaveCount(2);
    await ledger.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'All', exact: true }).click();
    await ledger.getByLabel('Search transactions').fill('10000.015');
    await expect(ledger.getByRole('row')).toHaveCount(2);
    await capture(page, '06-transactions.png', true);

    const audit = await tab(page, 'Audit History');
    await expect(audit.getByRole('button', { name: 'Load More Records' })).toBeVisible();
    await audit.getByRole('button', { name: 'Load More Records' }).click();
    await expect.poll(() => backend.reads.some((path) => path.endsWith('/audit?after=20&limit=20'))).toBe(true);
    await expect(audit.getByRole('button', { name: 'Load More Records' })).toHaveCount(0);
    await audit.getByLabel('Search audit history').fill('APPLICATION_DRAFT');
    await audit.getByRole('button', { name: 'Audit record 25' }).click();
    await expect(audit.getByText('The investment application is still a draft.')).toBeVisible();
    await capture(page, '07-audit-history.png', true);
    expect(backend.writes).toEqual([]);
  });

  test('records assessments and reconciliation idempotently and never executes them', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    await page.goto(account(noteId, 'reinvestment'));
    const renewal = page.getByRole('tabpanel', { name: 'Reinvestment' });
    await expect(renewal.getByText('2 of 2 renewals remaining')).toBeVisible();
    await expect(renewal.getByRole('button', { name: 'Execute Renewal' })).toBeDisabled();
    await expect(
      renewal.getByText(/Its reinvestment preferences can be edited in Investment Contracting/)
    ).toBeVisible();
    await renewal.getByRole('button', { name: 'Record Renewal Assessment' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('does not renew, close or transfer funds');
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(renewal.getByRole('heading', { name: 'Renewal assessment #100 recorded' })).toBeVisible();
    await expect(renewal.getByText('RENEWAL_RATE_APPLICATION_UNVERIFIED').first()).toBeVisible();
    await capture(page, '08-reinvestment.png', true);

    const maturity = await tab(page, 'Maturity & Settlement');
    await expect(maturity.getByText(/It is not a completed settlement/)).toBeVisible();
    await expect(maturity.getByRole('button', { name: 'Execute Settlement' })).toBeDisabled();
    await expect(maturity.getByText('Not verified', { exact: true }).first()).toBeVisible();
    backend.loseNextRecord = 502;
    await maturity.getByRole('button', { name: 'Record Reconciliation Evidence' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(maturity.getByText(/The outcome could not be confirmed/)).toBeVisible();
    await expect(maturity.getByRole('button', { name: 'Retry Reconciliation' })).toBeVisible();
    // The unresolved key outlives the page: recording again after a refresh replays the stored observation.
    await page.reload();
    const reloaded = page.getByRole('tabpanel', { name: 'Maturity & Settlement' });
    await reloaded.getByRole('button', { name: 'Record Reconciliation Evidence' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(reloaded.getByRole('heading', { name: 'Reconciliation #200 recorded' })).toBeVisible();
    await capture(page, '09-maturity-settlement.png', true);

    const posts = backend.writes.filter((write) => write.method !== 'GET');
    expect(posts.map((write) => write.path)).toEqual([
      `/v1/investment-applications/${noteId}/renewals/prepare`,
      `/v1/investment-applications/${noteId}/maturity/reconcile`,
      `/v1/investment-applications/${noteId}/maturity/reconcile`
    ]);
    expect(posts.every((write) => /^fe04-[0-9a-f]{32}$/.test(write.key ?? ''))).toBe(true);
    expect(posts[1].key).toBe(posts[2].key);
    expect(posts[0].key).not.toBe(posts[1].key);
    expect(backend.maturityHistory).toHaveLength(1);
  });

  test('rejects an investment owned by another customer before any servicing read', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    await page.goto(account(foreignId));
    await expect(
      page.getByRole('alert').filter({ hasText: 'could not be verified for the selected customer' })
    ).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await page.goto(account(noteId, '', 8));
    await expect(
      page.getByRole('alert').filter({ hasText: 'could not be verified for the selected customer' })
    ).toBeVisible();
    expect(backend.reads.filter((path) => /\/(interest|renewals|maturity)\//.test(path))).toEqual([]);
    await capture(page, '10-wrong-customer.png');
  });

  test('shows missing BE-07 and unavailable BE-08 APIs without hiding verified evidence', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    backend.failures.set('/renewals', 404);
    backend.failures.set('/maturity', 503);
    await page.goto(account(noteId, 'reinvestment'));
    await expect(
      page
        .getByRole('tabpanel', { name: 'Reinvestment' })
        .getByText(/endpoint not found/)
        .first()
    ).toBeVisible();
    const maturity = await tab(page, 'Maturity & Settlement');
    await expect(maturity.getByText(/Backend unavailable/).first()).toBeVisible();
    await expect(maturity.getByRole('button', { name: 'Execute Settlement' })).toBeDisabled();
    await capture(page, '11-api-unavailable.png', true);
    backend.failures.clear();
    await maturity.getByRole('button', { name: 'Retry' }).first().click();
    await expect(maturity.getByText('Renew', { exact: true }).first()).toBeVisible();
    const overview = await tab(page, 'Overview');
    await expect(overview.getByText('10,000.015 USD').first()).toBeVisible();
  });

  test('marks unauthorized evidence sources without requesting them', async ({ page }) => {
    await investmentSession(page, [
      'READ_CLIENT',
      'READ_INVESTMENT_APPLICATION',
      'READ_INVESTMENT_INTEREST'
    ]);
    const backend = await managementBackend(page);
    await page.goto(account(noteId, 'reinvestment'));
    const renewal = page.getByRole('tabpanel', { name: 'Reinvestment' });
    await expect(renewal.getByText('This information requires the READ_INVESTMENT_RENEWAL permission.')).toBeVisible();
    await expect(renewal.getByRole('button', { name: 'Record Renewal Assessment' })).toHaveCount(0);
    await expect(renewal.getByRole('button', { name: 'Execute Renewal' })).toBeDisabled();
    const audit = await tab(page, 'Audit History');
    await expect(audit.getByText(/READ_INVESTMENT_APPLICATION_AUDIT/).first()).toBeVisible();
    expect(backend.reads.filter((path) => /\/(renewals|maturity)\/|\/audit/.test(path))).toEqual([]);
    await capture(page, '12-permission-denied.png', true);

    await page.goto(portfolio());
    await expect(page.getByRole('heading', { name: 'Investment Portfolio', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Prepare New Investment' })).toHaveCount(0);
  });

  test('refuses the portfolio without the application permission', async ({ page }) => {
    await investmentSession(page, ['READ_CLIENT']);
    const backend = await managementBackend(page);
    await page.goto(portfolio());
    await expect(page.getByRole('alert').filter({ hasText: 'Insufficient permission' })).toBeVisible();
    expect(backend.reads).toEqual([]);
  });

  test('renders servicing labels and backend blockers in Spanish', async ({ page }) => {
    await investmentSession(page, undefined, undefined, { name: 'Español', code: 'es' });
    await managementBackend(page);
    await page.goto(portfolio());
    await expect(page.getByRole('heading', { name: 'Portafolio de inversiones', level: 1 })).toBeVisible();
    await page.goto(account());
    await expect(page.getByRole('tab', { name: 'Calendario de intereses' })).toBeVisible();
    await expect(page.getByText('La integración fiscal no se ha verificado.').first()).toBeVisible();
    await capture(page, '13-spanish.png');
  });
});

test.describe('Investment servicing layout', () => {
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
      await managementBackend(page);
      await page.goto(portfolio());
      await expect(page.getByText('10,000.015 USD')).toBeVisible();
      if (width < 960) {
        await expect(page.locator('.servicing-cards li')).toHaveCount(2);
        await expect(page.locator('table.servicing-table')).toHaveCount(0);
        // Cards keep sorting through their own controls.
        await page.getByRole('combobox', { name: 'Sort by' }).click();
        await page.getByRole('option', { name: 'Product', exact: true }).click();
        await expect(page.locator('.servicing-cards li').first()).toContainText(cedeId);
        await page.getByRole('combobox', { name: 'Sort order' }).click();
        await page.getByRole('option', { name: 'Descending', exact: true }).click();
        await expect(page.locator('.servicing-cards li').first()).toContainText(noteId);
        await expect(page.getByRole('listbox')).toHaveCount(0);
      } else {
        await expect(page.locator('table.servicing-table')).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0
      );
      await page.screenshot({ path: `${shots}layout-portfolio-${width}.png`, fullPage: true });

      await page.goto(account(noteId, 'transactions'));
      await expect(page.getByText('12.345678 USD')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0
      );
      await page.screenshot({ path: `${shots}layout-account-${width}.png`, fullPage: true });
      if (width === 390) {
        await page.evaluate(() => document.body.classList.add('dark-theme'));
        await expect(page.locator('body')).toHaveClass(/dark-theme/);
        await page.screenshot({ path: `${shots}layout-account-390-dark.png`, fullPage: true });
      }
    });
  }
});
