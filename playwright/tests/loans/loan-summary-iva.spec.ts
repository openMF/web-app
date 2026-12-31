/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

const summary = {
  totalPrincipal: 100,
  principalPaid: 40,
  principalWrittenOff: 0,
  principalOutstanding: 60,
  principalOverdue: 10,
  principalAdjustments: 3,
  interestCharged: 20,
  interestPaid: 5,
  interestWaived: 0,
  interestWrittenOff: 0,
  interestOutstanding: 15,
  interestOverdue: 2,
  feeChargesCharged: 10,
  feeChargesPaid: 5.05,
  feeChargesWaived: 1.25,
  feeChargesWrittenOff: 0,
  feeChargesOutstanding: 3.7,
  feeChargesOverdue: 0.16,
  penaltyChargesCharged: 5,
  penaltyChargesPaid: 0,
  penaltyChargesWaived: 0,
  penaltyChargesWrittenOff: 1,
  penaltyChargesOutstanding: 4,
  penaltyChargesOverdue: 4,
  totalExpectedRepayment: 135,
  totalRepayment: 50.05,
  totalWaived: 1.25,
  totalWrittenOff: 1,
  totalOutstanding: 82.7,
  totalOverdue: 16.16,
  totalFeeRefund: 0.25
};
const currency = { code: 'MXN', decimalPlaces: 2, displaySymbol: '$' };
const loan = {
  id: 1593,
  accountNo: 'TEST-1593',
  loanProductId: 1,
  loanProductName: 'Synthetic VAT loan',
  clientId: 1,
  clientName: 'Synthetic borrower',
  status: { id: 300, code: 'loanStatusType.active', value: 'Active', active: true },
  currency,
  summary,
  timeline: {},
  transactions: [{ id: 1, type: { code: 'loanTransactionType.chargeback' }, amount: 3 }]
};

function amounts(
  original: string,
  paid: string,
  waived: string,
  writtenOff: string,
  outstanding: string,
  overdue: string,
  adjustment = '0.00',
  vatRate: string | null = null
) {
  return { status: 'AVAILABLE', original, paid, waived, writtenOff, outstanding, overdue, adjustment, vatRate };
}
const z = '0.00';
const principal = amounts('100.00', '40.00', z, z, '60.00', '10.00', '3.00');
const ordinaryInterest = amounts('20.00', '5.00', z, z, '15.00', '2.00');
const total = amounts('135.00', '50.05', '1.25', '1.00', '82.70', '16.16', '3.00');
const loanSummary = {
  reconciliationStatus: 'RECONCILED',
  nativeAmounts: {
    principal,
    interest: ordinaryInterest,
    fees: amounts('10.00', '5.05', '1.25', z, '3.70', '0.16'),
    penalties: amounts('5.00', z, z, '1.00', '4.00', '4.00'),
    total
  },
  principal,
  ordinaryInterest,
  ordinaryInterestVat: amounts('3.20', '1.30', z, z, '1.90', '0.16', z, '16'),
  fees: amounts('5.00', '3.00', '1.25', z, '0.75', z),
  feeVat: amounts('1.80', '0.75', z, z, '1.05', z),
  moratoryInterest: amounts('4.00', z, z, z, '4.00', '4.00'),
  moratoryInterestVat: amounts(z, z, z, z, z, z),
  otherPenalties: amounts('1.00', z, z, '1.00', z, z),
  total
};
const breakdown = {
  loanId: loan.id,
  configured: true,
  taxable: true,
  taxState: 'TAXABLE',
  currencyCode: 'MXN',
  currencyDigits: 2,
  dataAvailability: 'COMPLETE',
  loanSummary
};

async function openGeneral(
  page: Page,
  flag: boolean,
  plugin: { status: number; body?: unknown; hold?: Promise<void> },
  workingCapital = false
) {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-test-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1,
        username: 'Synthetic tester',
        officeId: 1
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  });
  await page.route('**/assets/env.js', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + `\nwindow['env']['enableMxIva'] = ${flag};\n` });
  });
  const associations: string[] = [];
  await page.route('**/fineract-provider/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/iva-summary')) {
      associations.push(url.searchParams.get('associations'));
      if (url.pathname.includes('/1594/')) {
        return route.fulfill({ json: { configured: true, taxState: 'EXEMPT' } });
      }
      await plugin.hold;
      if (page.isClosed()) return;
      return route.fulfill({ status: plugin.status, json: plugin.body ?? {} });
    }
    if (url.pathname.endsWith('/working-capital-loans/1593')) {
      return route.fulfill({
        json: {
          ...loan,
          balance: { principalOutstanding: 60 },
          summary: { ...summary, principal: 100, totalDiscountFee: 12 }
        }
      });
    }
    if (url.pathname.endsWith('/loans/1593')) return route.fulfill({ json: loan });
    if (url.pathname.endsWith('/loans/1594')) {
      return route.fulfill({ json: { ...loan, id: 1594, summary: { ...summary, totalPrincipal: 200 } } });
    }

    if (url.pathname.includes('/configurations')) return route.fulfill({ json: { value: 0, enabled: false } });
    if (url.pathname.includes('/actuator/')) return route.fulfill({ json: { status: 'UP' } });
    if (url.pathname.endsWith('/notifications'))
      return route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    return route.fulfill({ json: [] });
  });
  await page.goto('/#/loans/1593/general' + (workingCapital ? '?productType=working-capital' : ''));
  const table = page.getByRole('table', { name: 'Loan Summary' });
  await expect(table).toBeVisible();
  return { table, associations };
}

test('renders all three VAT rows, recorded amounts, credit adjustments and refunds', async ({ page }) => {
  const { table, associations } = await openGeneral(page, true, { status: 200, body: breakdown });
  await expect(table.locator('.vat-row')).toHaveCount(3);
  await expect(table.getByRole('row', { name: /Ordinary interest VAT/i })).toContainText('$1.30');
  await expect(table.getByRole('row', { name: /Commission VAT/i })).toContainText('$1.05');
  await expect(table.getByRole('row', { name: /Moratory interest VAT/i }).locator('td')).toHaveCount(7);
  await expect(table.getByRole('row', { name: /Moratory interest VAT/i }).locator('td.zero')).toHaveCount(7);
  await expect(table.getByRole('columnheader', { name: 'Credit Adjustments' })).toBeVisible();
  await expect(
    table
      .getByRole('row', { name: /^Principal /i })
      .locator('td')
      .nth(2)
  ).toHaveText('$3.00');
  await expect(table.getByRole('row', { name: /^Total /i })).toContainText('$16.16');
  await expect(page.getByText('Total Fee Refund', { exact: false })).toBeVisible();
  expect(associations).toEqual(['loanSummary']);
});

test('keeps the native summary and makes no IVA request with the flag off', async ({ page }) => {
  const { table, associations } = await openGeneral(page, false, { status: 200, body: breakdown });
  await expect(table.locator('tbody tr')).toHaveCount(5);
  expect(associations).toEqual([]);
});

for (const status of [
  403,
  404
]) {
  test(`preserves the native summary when the optional API returns ${status}`, async ({ page }) => {
    const { table } = await openGeneral(page, true, { status });
    await expect(page.locator('.vat-status')).toContainText(status === 403 ? /permission/i : /not available/i);
    await expect(table.locator('tbody tr')).toHaveCount(5);
  });
}

test('rejects a different native snapshot even when the API reports reconciliation', async ({ page }) => {
  const stale = structuredClone(breakdown);
  stale.loanSummary.nativeAmounts.fees.paid = '5.06';
  const { table } = await openGeneral(page, true, { status: 200, body: stale });
  await expect(page.locator('.vat-status')).toContainText(/does not match/i);
  await expect(table.locator('tbody tr')).toHaveCount(5);
});

test('keeps native totals when the proposed rows reconcile to a different paid amount', async ({ page }) => {
  const mismatched = {
    ...breakdown,
    loanSummary: {
      ...loanSummary,
      principal: { ...loanSummary.principal, paid: '41.00' },
      total: { ...loanSummary.total, paid: '51.05' }
    }
  };
  const { table } = await openGeneral(page, true, { status: 200, body: mismatched });
  await expect(page.locator('.vat-status')).toContainText(/does not match/i);
  await expect(table.locator('.vat-row')).toHaveCount(0);
  const totalRow = table.getByRole('row', { name: /^Total /i });
  await expect(totalRow.locator('td').nth(1)).toHaveText('$50.05');
});

test('cancels the previous loan request while its native summary remains visible', async ({ page }) => {
  let release: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { table } = await openGeneral(page, true, { status: 200, body: breakdown, hold });
  await expect(page.locator('.vat-status')).toContainText(/loading/i);
  await expect(table.locator('tbody tr')).toHaveCount(5);
  const previousRequestCancelled = page.waitForEvent('requestfailed', (request) =>
    request.url().includes('/loans/1593/iva-summary')
  );
  const nextResponse = page.waitForResponse((r) => r.url().includes('/loans/1594/iva-summary'));
  await page.evaluate(() => {
    location.hash = '/loans/1594/general';
  });
  await nextResponse;
  await expect(table.getByRole('row', { name: /^Principal /i })).toContainText('$200.00');
  release();
  await previousRequestCancelled;
  await expect(page.locator('.vat-status')).toHaveCount(0);
  await expect(table.locator('.vat-row')).toHaveCount(0);
});

test('keeps Working Capital on its three-column summary', async ({ page }) => {
  const { table, associations } = await openGeneral(page, true, { status: 200, body: breakdown }, true);
  const discount = table
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: 'Discount', exact: true }) });
  await expect(discount).toContainText('$12.00');
  await expect(table.getByRole('columnheader', { name: 'Waived' })).toHaveCount(0);
  expect(associations).toEqual([]);
});
