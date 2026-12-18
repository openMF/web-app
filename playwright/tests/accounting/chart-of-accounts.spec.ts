/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Chart of accounts: the list loads, and a GL account can be created
 * through the form.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { FineractApiClient } from '../../fixtures/fineract-api';
import { generateE2EName } from '../../utils/naming';
import { ChartOfAccountsPage } from '../../pages/accounting/chart-of-accounts.page';
import { CreateGlAccountPage } from '../../pages/accounting/create-gl-account.page';

const GL = FineractApiClient.E2E_GL_ACCOUNTS;

test.describe('Accounting · Chart of accounts', () => {
  test('the chart of accounts loads and finds an account by GL code @smoke', async ({ page, fineractApi }) => {
    await fineractApi.ensureE2EGlAccounts();

    const chartPage = new ChartOfAccountsPage(page);
    await chartPage.navigate();
    await chartPage.search(GL.cash.glCode);

    await expect(chartPage.accountRows).toHaveCount(1);
    await expect(chartPage.accountRow(GL.cash.glCode)).toContainText(GL.cash.name);
  });

  test('creates a GL account @smoke', async ({ page, fineractApi, cleanupGuard }) => {
    const name = generateE2EName('gl');
    // GL codes are unique per tenant, so the code is taken from the unique name.
    const glCode = name;

    const chartPage = new ChartOfAccountsPage(page);
    const createPage = new CreateGlAccountPage(page);

    await chartPage.navigate();
    await chartPage.openCreateForm();
    await createPage.waitForLoad();
    await createPage.fill({ type: 'ASSET', name, usage: 'DETAIL', glCode });
    await createPage.submit();

    const created = (await fineractApi.getGlAccounts()).find((account) => account.glCode === glCode);
    expect(created, `a GL account with code ${glCode}`).toBeDefined();
    cleanupGuard.register(`glAccount:${created.id}`, () => fineractApi.deleteGlAccount(created.id));
    expect(created.name).toBe(name);
    expect(created.type?.value).toBe('ASSET');
    expect(created.usage?.value).toBe('DETAIL');

    // The new account is in the chart of accounts.
    await chartPage.navigate();
    await chartPage.search(glCode);
    await expect(chartPage.accountRow(glCode)).toContainText(name);
  });
});
