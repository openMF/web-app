/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Savings account lifecycle: Active → Closed.
 *
 * The account is created and activated through the API and never gets
 * a deposit, so its balance is zero and it can be closed without
 * withdrawing anything.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../../fixtures/test-fixtures';
import { createActiveTestClient } from '../../../factories/client.factory';
import { createActiveSavingsAccount } from '../../../factories/savings.factory';
import { SavingsAccountViewPage } from '../../../pages/savings/savings-account-view.page';
import { SavingsAccountActionPage } from '../../../pages/savings/savings-account-action.page';

const OPENED_ON_DATE = '03 January 2024';
const CLOSED_ON_DATE = '10 January 2024';

test.describe('Savings lifecycle · Close', () => {
  test('closes an active savings account @smoke', async ({ page, fineractApi, apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const account = await createActiveSavingsAccount(apiSetup, cleanupGuard, client.resourceId, {
      submittedOnDate: OPENED_ON_DATE
    });

    const viewPage = new SavingsAccountViewPage(page, client.resourceId, account.resourceId);
    const closePage = new SavingsAccountActionPage(page, client.resourceId, account.resourceId, 'Close');

    await viewPage.navigate();
    await viewPage.waitForLoad();
    await viewPage.chooseAction('Close');

    await closePage.waitForLoad();
    await closePage.submit({ date: CLOSED_ON_DATE });

    const details = await fineractApi.getSavingsAccount(account.resourceId);
    expect(details.status?.value).toBe('Closed');
    expect(details.timeline?.closedOnDate).toEqual([
      2024,
      1,
      10
    ]);
  });
});
