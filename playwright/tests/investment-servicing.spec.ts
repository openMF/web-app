/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, expect, test } from '@playwright/test';
import { foreignId, noteId } from '../fixtures/investment-management';
import { investmentSession } from '../fixtures/investment-products';
import { decisionRow, servicingBackend } from '../fixtures/investment-servicing';

const details = (tab: string, id = noteId) => `/#/clients/7/investments/${id}?tab=${tab}`;
const artifact = 'test-results/investment-servicing/';
const screenshot = (page: Page, name: string) =>
  page.screenshot({ path: artifact + name + '.png', animations: 'disabled' });

async function confirm(page: Page, action: string) {
  await page.getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
}

test.describe('BE-09/10 final integration with synthetic HTTP fixtures', () => {
  test.use({ viewport: { width: 1440, height: 1160 } });

  test('renders backend penalty bands and exact settlement terms, confirms once and reconciles a lost response', async ({
    page
  }) => {
    await investmentSession(page);
    const server = await servicingBackend(page);
    server.loseResponse = true;
    await page.goto(details('cancellation'));
    await expect(page.getByText('Applicable band')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'Applicable band' })).toContainText('100 %');
    await screenshot(page, '01-cancellation');
    const estimate = page.getByRole('region', { name: 'Settlement preview' });
    await expect(estimate.getByText('12.345678 USD').first()).toBeVisible();
    await expect(estimate.getByText('Estimated net payable').locator('..')).toContainText('Unavailable');
    await estimate.scrollIntoViewIfNeeded();
    await screenshot(page, '02-penalty-preview');

    const request = page.getByRole('button', { name: 'Request early cancellation', exact: true });
    await request.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(noteId);
    await expect(dialog).toContainText('1,000.0015 USD');
    await expect(dialog).toContainText('Unavailable');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    expect(server.writes).toEqual([]);
    await confirm(page, 'Request early cancellation');
    await expect(page.getByText('Pending approval').first()).toBeVisible();
    await expect(page.getByText('The response was uncertain.')).toBeVisible();
    await expect(request).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Approve request' })).toBeDisabled();
    expect(server.writes).toHaveLength(1);
    expect(server.writes[0].key).toMatch(/^[A-Za-z0-9._:-]{1,100}$/);
    expect(server.base.writes).toEqual([]);
  });

  test('reuses the request key after a failed write and rechecks approval and rejection via the audit trail', async ({
    page
  }) => {
    await investmentSession(page);
    const server = await servicingBackend(page);
    server.failBeforeRecord = true;
    await page.goto(details('cancellation'));
    await confirm(page, 'Request early cancellation');
    await expect(page.getByText('The response was uncertain.')).toBeVisible();
    await confirm(page, 'Request early cancellation');
    await expect(page.getByText('Pending approval').first()).toBeVisible();
    expect(server.writes.map((entry) => entry.key)).toEqual([
      server.writes[0].key,
      server.writes[0].key
    ]);

    server.decisions = [decisionRow('REQUEST', 20)];
    await page.reload();
    await confirm(page, 'Reject request');
    await expect(page.getByText('Rejected', { exact: true }).first()).toBeVisible();
    server.decisions.push(decisionRow('REQUEST', 22));
    await page.reload();
    await confirm(page, 'Approve request');
    await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('No native premature closure observed.')).toBeVisible();
    expect(server.writes.map((entry) => entry.action)).toEqual([
      'REQUEST',
      'REQUEST',
      'REJECT_20',
      'APPROVE_22'
    ]);
  });

  test('uses a new key after another operator rejects an uncertain request and replays retries of its replacement', async ({
    page
  }) => {
    await investmentSession(page);
    const server = await servicingBackend(page);
    server.loseResponse = true;
    const action = 'Request early cancellation';
    await page.goto(details('cancellation'));
    await confirm(page, action);
    await expect(page.getByText('Pending approval').first()).toBeVisible();
    await expect(page.getByText('The response was uncertain.')).toBeVisible();
    const first = server.decisions[0];
    server.decisions.push(decisionRow(`REJECT_${first.id}`, first.id + 1));
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'Current request status' })).toContainText('Rejected');

    server.failBeforeRecord = true;
    await confirm(page, action);
    await expect(page.getByText('The response was uncertain.')).toBeVisible();
    expect(server.writes[1].key).not.toBe(server.writes[0].key);

    await page.reload();
    await confirm(page, action);
    await expect(page.getByRole('status').filter({ hasText: 'Current request status' })).toContainText(
      'Pending approval'
    );
    expect(server.writes.map((write) => write.key)).toEqual([
      server.writes[0].key,
      server.writes[1].key,
      server.writes[1].key
    ]);
    expect(server.decisions.map((row) => row.action)).toEqual([
      'REQUEST',
      `REJECT_${first.id}`,
      'REQUEST'
    ]);
  });

  test('uses the server notice window for renewal opt-out and keeps normal maturity free of an early quote', async ({
    page
  }) => {
    await investmentSession(page);
    const server = await servicingBackend(page);
    await page.goto(details('reinvestment'));
    const section = page.locator('mifosx-investment-cancellation');
    const request = section.getByRole('button', { name: 'Request non-renewal' });
    await expect(section.getByText('2027-02-15', { exact: true }).first()).toBeVisible();
    await expect(section.getByText('2027-02-16', { exact: true })).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await screenshot(page, '03-renewal-opt-out');
    await confirm(page, 'Request non-renewal');
    await expect(section.getByText('Pending approval').first()).toBeVisible();
    expect(server.writes[0].nonRenewal).toBe(true);
    expect(server.reads).not.toContain('/cancellation/preview');

    server.noticeDays = 1;
    server.noticeEligible = false;
    await page.reload();
    await expect(section.getByText(/outside the approved non-renewal notice window/)).toBeVisible();
    await expect(request).toBeDisabled();
    server.quote.requestEligible = false;
    server.quote.businessDate = server.quote.maturityDate;
    // Gson omits absent amounts.
    delete server.quote.interestPenalty;
    delete server.quote.principalPenalty;
    server.quote.blockers = ['NO_VERIFIED_ACTIVE_FUNDED_ACCOUNT_BEFORE_MATURITY'];
    await page.getByRole('tab', { name: 'Early Cancellation' }).click();
    await expect(page.getByRole('button', { name: 'Request early cancellation' })).toBeDisabled();
    await expect(page.getByText('Applicable band')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Maturity & Settlement' }).click();
    await expect(page.getByText('Interest penalty', { exact: true })).toHaveCount(0);
    expect(server.writes).toHaveLength(1);
  });

  test('reads tax, accounting, journal entries and reconciliation, and reports only the tracked portfolio', async ({
    page
  }) => {
    await investmentSession(page);
    const server = await servicingBackend(page);
    await page.goto(details('financial'));
    await expect(page.getByText('A required general ledger mapping is missing or duplicated.')).toBeVisible();
    await page.getByLabel('From date', { exact: true }).fill('2026-11-01');
    await page.getByLabel('Through date').fill('2026-11-30');
    await page.getByRole('button', { name: 'Assess tax' }).click();
    await expect(page.getByText('Actual native withholding', { exact: true }).locator('..')).toContainText(
      '1.234567 USD'
    );
    await expect(page.getByText('Estimated tax', { exact: true }).locator('..')).toContainText('Unavailable');
    await screenshot(page, '04-tax-accounting');

    await page.getByRole('tab', { name: 'Reconciliation', exact: true }).click();
    await expect(page.getByText('Journal debits and credits do not balance.')).toBeVisible();
    await page.getByRole('button', { name: 'Journal entry #581' }).click();
    await expect(page.getByRole('heading', { name: 'Journal entry #581' })).toBeVisible();
    await expect(page.getByText('12.345678 USD')).toBeVisible();
    await page.getByRole('button', { name: 'View history' }).click();
    await expect(page.getByText(/#88.*Returned discrepancies/)).toBeVisible();
    await screenshot(page, '05-reconciliation');

    await page.getByRole('tab', { name: 'Transactions', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#903' })).toContainText('Open');
    await page.getByRole('link', { name: 'Back to Portfolio' }).click();
    await page.getByLabel('Maturity from').fill('2027-02-01');
    await page.getByRole('button', { name: 'Activity report' }).click();
    await expect(page.getByRole('heading', { name: 'Activity report' })).toBeVisible();
    await expect(page.getByText('Returned discrepancies · 2')).toBeVisible();
    await page.getByRole('heading', { name: 'Activity report' }).scrollIntoViewIfNeeded();
    await screenshot(page, '06-portfolio-report');
    await page.getByLabel('Maturity through').fill('2027-02-16');
    await expect(page.getByText(/No investments match/)).toBeVisible();
    expect(server.writes).toEqual([]);
    expect(server.base.writes).toEqual([]);
  });

  test('reports cancellation status from the verified application when native readiness is unavailable', async ({
    page
  }) => {
    await investmentSession(page, [
      'READ_CLIENT',
      'READ_INVESTMENT_APPLICATION',
      'READ_INVESTMENT_CANCELLATION_AUDIT',
      'READ_INVESTMENT_INTEREST_AUDIT',
      'READ_INVESTMENT_SETTLEMENT_AUDIT'
    ]);
    const server = await servicingBackend(page);
    server.decisions = [decisionRow('REQUEST')];
    await page.addInitScript(
      (id) => localStorage.setItem('mifosXInvestmentReferences:default:2:7', JSON.stringify([id])),
      noteId
    );
    await page.goto('/#/clients/7/investments');
    const activity = page.getByRole('button', { name: 'Activity report' });
    await activity.click();
    await expect(page.getByText('Pending approval')).toBeVisible();
    await expect(page.getByRole('definition').filter({ hasText: 'Transfer records on first page · 1' })).toHaveCount(2);
    expect(server.base.reads).not.toContain(`/v1/investment-applications/${noteId}/interest/readiness`);

    server.decisions = [];
    await activity.click();
    await expect(page.getByRole('heading', { name: 'Activity report' })).toHaveCount(0);
    await activity.click();
    await expect(page.getByText('No request for the verified current cycle.')).toBeVisible();
  });

  test('keeps missing APIs, permissions and foreign customer scopes explicit on small screens', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await investmentSession(page, [
      'READ_CLIENT',
      'READ_INVESTMENT_APPLICATION',
      'READ_INVESTMENT_CANCELLATION'
    ]);
    const server = await servicingBackend(page);
    await page.goto(details('cancellation', foreignId));
    await expect(page.getByRole('alert').filter({ hasText: 'verified for the selected customer' })).toBeVisible();
    expect(server.reads).toEqual([]);
    server.unavailable = true;
    await page.goto(details('cancellation'));
    await expect(page.getByText('This evidence is unavailable on the connected backend.')).toBeVisible();
    await expect(page.getByText(/READ_INVESTMENT_CANCELLATION_AUDIT/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Request early cancellation' })).toHaveCount(0);
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);
    expect(server.reads).toEqual(['/cancellation/preview']);
    expect(server.writes).toEqual([]);
  });

  test('localizes the cancellation status and financial blockers on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await investmentSession(page, undefined, undefined, { name: 'Español', code: 'es' });
    const server = await servicingBackend(page);
    server.decisions = [decisionRow('REQUEST')];
    await page.goto(details('cancellation'));
    await expect(page.getByRole('heading', { name: 'Cancelación anticipada', exact: true })).toBeVisible();
    await expect(page.getByText('Las penalizaciones nativas sobre capital no están disponibles.')).toBeVisible();
    await expect(page.getByText('Pendiente de aprobación').first()).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);
    expect(server.writes).toEqual([]);
  });
});
