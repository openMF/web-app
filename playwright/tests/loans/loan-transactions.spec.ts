/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, test } from '@playwright/test';

test('hides accruals on opening Transactions and filters locally after toggles change', async ({ page }) => {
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

  const loan = {
    id: 1591,
    accountNo: 'TEST-1591',
    loanProductId: 1,
    loanProductName: 'Synthetic term loan',
    clientId: 1,
    clientName: 'Synthetic borrower',
    status: { id: 300, code: 'loanStatusType.active', value: 'Active', active: true },
    currency: { code: 'USD', decimalPlaces: 2, displaySymbol: '$' },
    summary: { totalOutstanding: 900, totalOverdue: 0 },
    timeline: {},
    transactions: [
      { id: 101, amount: 1000, type: { id: 1, value: 'Disbursement', disbursement: true } },
      { id: 102, amount: 100, type: { id: 2, value: 'Repayment', repayment: true } },
      { id: 103, amount: 5, type: { id: 10, value: 'Accrual', accrual: true } },
      { id: 104, amount: 100, type: { id: 2, value: 'Repayment', repayment: true }, manuallyReversed: true }
    ].map((transaction) => ({ date: [
        2026,
        6,
        1
      ], ...transaction }))
  };
  const requests: string[] = [];
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    requests.push(`${request.method()} ${pathname}`);
    if (pathname.endsWith('/loans/1591')) return route.fulfill({ json: loan });
    if (pathname.includes('/configurations')) return route.fulfill({ json: { value: 0, enabled: false } });
    if (pathname.includes('/actuator/')) return route.fulfill({ json: { status: 'UP' } });
    if (pathname.endsWith('/notifications')) return route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    return route.fulfill({ json: [] });
  });

  await page.goto('/#/loans/1591/transactions');
  const tab = page.locator('mifosx-transactions-tab');
  const hideAccruals = tab.getByRole('switch', { name: 'Hide Accruals' });
  const hideReversed = tab.getByRole('switch', { name: 'Hide Reversed' });
  const ids = tab.locator('tbody .tx-id');
  await expect(hideAccruals).toBeChecked();
  await expect(hideReversed).not.toBeChecked();
  await expect(ids).toHaveText([
    '101',
    '102',
    '104'
  ]);
  const initialLoanRequests = requests.filter((request) => request.includes('/loans/1591'));
  expect(initialLoanRequests).toHaveLength(1);

  await hideAccruals.click();
  await expect(ids).toHaveText([
    '101',
    '102',
    '103',
    '104'
  ]);
  await hideReversed.click();
  await expect(ids).toHaveText([
    '101',
    '102',
    '103'
  ]);
  await hideAccruals.click();
  await expect(ids).toHaveText([
    '101',
    '102'
  ]);
  expect(requests.filter((request) => request.includes('/loans/1591'))).toEqual(initialLoanRequests);
  expect(requests.every((request) => request.startsWith('GET '))).toBe(true);
});
