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
const referenceKey = 'mifosXInvestmentReferences:default:2:7';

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

async function seed(page: Page, ids: string[]) {
  await page.addInitScript(({ key, ids }) => localStorage.setItem(key, JSON.stringify(ids)), {
    key: referenceKey,
    ids
  });
}

async function language(page: Page, code: string, name: string) {
  await page.addInitScript(({ code, name }) => localStorage.setItem('mifosXLanguage', JSON.stringify({ name, code })), {
    code,
    name
  });
}

test.describe('Investment portfolio and account servicing — mocked BE-06/07/08 contracts', () => {
  test.use({ viewport: { width: 1440, height: 1040 } });

  test('tracks only investments verified for the customer, then searches and filters them', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    await page.goto('/#/clients/7/general');
    await page.getByRole('button', { name: 'Client actions' }).click();
    await page.getByRole('menuitem', { name: 'Investment Portfolio' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Portfolio', level: 1 })).toBeVisible();
    await expect(page.getByText(/The backend provides no customer investment listing/)).toBeVisible();
    await expect(page.getByText(/Track an application reference or prepare a new investment/)).toBeVisible();

    const reference = page.getByLabel('Investment application reference');
    const track = page.getByRole('button', { name: 'Track Investment' });
    await reference.fill('not-a-reference');
    await track.click();
    await expect(page.getByText('Enter a valid application ID.')).toBeVisible();

    await reference.fill(foreignId);
    await track.click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'could not be verified for the selected customer' })
    ).toBeVisible();
    expect(backend.reads.filter((path) => path.includes(foreignId + '/'))).toEqual([]);

    await reference.fill(noteId);
    await track.click();
    await expect(page.getByText('added to the portfolio')).toBeVisible();
    await reference.fill(cedeId.toUpperCase());
    await track.click();
    await expect(page.getByRole('row')).toHaveCount(3);
    expect(JSON.parse((await page.evaluate((key) => localStorage.getItem(key), referenceKey))!)).toEqual([
      cedeId,
      noteId
    ]);

    // One native fixed deposit (#60) is not linked to a verified application and is never classified as one.
    await expect(page.getByText(/^\s*1 native fixed deposit accounts for this customer are not linked/)).toBeVisible();
    const note = page.getByRole('row').filter({ hasText: noteId });
    await expect(note.getByText('10,000.015 USD')).toBeVisible();
    await expect(note.getByText('7.125 %')).toBeVisible();
    await expect(note.getByText('2027-02-17')).toBeVisible();
    await expect(note.getByText('Active', { exact: true })).toBeVisible();
    const cedeRow = page.getByRole('row').filter({ hasText: cedeId });
    await expect(cedeRow.getByText('Not linked', { exact: true })).toBeVisible();
    await expect(cedeRow.getByText('Not verified', { exact: true })).toBeVisible();
    await capture(page, '01-portfolio-desktop.png');

    await page.getByLabel('Search investments').fill('2500.50');
    await expect(page.getByRole('row')).toHaveCount(2);
    await page.getByLabel('Search investments').fill('');
    await page.getByRole('combobox', { name: 'Type' }).click();
    await page.getByRole('option', { name: /Promissory Note/ }).click();
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(page.getByRole('row').filter({ hasText: noteId })).toBeVisible();
    await page.getByRole('combobox', { name: 'Type' }).click();
    await page.getByRole('option', { name: 'All', exact: true }).click();
    await page.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Not linked', exact: true }).click();
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(page.getByRole('row').filter({ hasText: cedeId })).toBeVisible();
    await page.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'All', exact: true }).click();
    await page.getByRole('columnheader', { name: 'Principal' }).click();
    await expect(page.getByRole('row').nth(1)).toContainText(cedeId);
    await capture(page, '02-portfolio-filtered.png');

    // Stored references are re-verified on every visit.
    const noteReads = () => backend.reads.filter((path) => path === `/v1/investment-applications/${noteId}`).length;
    const before = noteReads();
    await page.reload();
    await expect(page.getByRole('row')).toHaveCount(3);
    await expect.poll(noteReads).toBe(before + 1);

    await page.getByRole('button', { name: `Remove investment ${cedeId} from the portfolio` }).click();
    await expect(page.getByRole('row')).toHaveCount(2);
    await page.getByRole('link', { name: `Open investment ${noteId}` }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/7/investments/${noteId}`));
    await expect(page.getByRole('heading', { name: /Investment Account/, level: 1 })).toBeVisible();
    expect(backend.writes).toEqual([]);
  });

  test('keeps application, funding and native statuses separate across the account tabs', async ({ page }) => {
    await investmentSession(page);
    const backend = await managementBackend(page);
    await page.goto(account());
    await expect(page.getByLabel('Investment statuses')).toContainText('Draft');
    await expect(page.getByLabel('Investment statuses')).toContainText('Not started');
    await expect(page.getByLabel('Investment statuses')).toContainText('Active');
    await expect(page.getByText(/Servicing is read-only/)).toBeVisible();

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
    await investmentSession(page);
    await language(page, 'es', 'Español');
    await seed(page, [noteId]);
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
      await seed(page, [
        noteId,
        cedeId
      ]);
      await managementBackend(page);
      await page.goto(portfolio());
      await expect(page.getByText('10,000.015 USD')).toBeVisible();
      if (width < 960) {
        await expect(page.locator('.servicing-cards li')).toHaveCount(2);
        await expect(page.locator('table.servicing-table')).toHaveCount(0);
        // Cards keep sorting through their own controls (2,500.50 before 10,000.015 ascending).
        await page.getByRole('combobox', { name: 'Sort by' }).click();
        await page.getByRole('option', { name: 'Principal', exact: true }).click();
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
