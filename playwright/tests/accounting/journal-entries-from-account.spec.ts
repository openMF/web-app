/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * The way from an account to the journal entries of one of its
 * transactions: the "View Journal Entries" entry in the row menu.
 *
 * What the journal entries page shows is covered in
 * `journal-entries.spec.ts`. These tests only follow the link.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { createActiveTestClient, DEFAULT_ACCOUNT_OPENING_DATE } from '../../factories/client.factory';
import { createActiveLoan } from '../../factories/loan.factory';
import { createActiveSavingsAccount } from '../../factories/savings.factory';
import { LoanAccountViewPage } from '../../pages/loans/loan-account-view.page';
import { SavingsAccountViewPage } from '../../pages/savings/savings-account-view.page';
import { JournalEntryTransactionPage } from '../../pages/accounting/journal-entry-transaction.page';

test.describe('Accounting · Journal entries from an account', () => {
  test('a loan transaction opens its journal entries from the row menu @smoke', async ({
    page,
    fineractApi,
    apiSetup,
    cleanupGuard
  }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, { withAccounting: true });
    const [disbursement] = await fineractApi.getJournalEntries({ loanId: loan.resourceId });

    const viewPage = new LoanAccountViewPage(page, client.resourceId, loan.resourceId);
    const entriesPage = new JournalEntryTransactionPage(page, disbursement.transactionId);

    await viewPage.navigate();
    await viewPage.waitForLoad();
    await viewPage.gotoTransactions();
    await viewPage.openJournalEntriesOf('Disbursement');

    await entriesPage.waitForLoad();
    await expect(entriesPage.entryRows).toHaveCount(2);
  });

  // This link used to open the 404 page (WEB-1686).
  test('a savings transaction opens its journal entries from the row menu', async ({
    page,
    fineractApi,
    apiSetup,
    cleanupGuard
  }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const account = await createActiveSavingsAccount(apiSetup, cleanupGuard, client.resourceId, {
      withAccounting: true
    });
    await fineractApi.createSavingsTransaction(account.resourceId, 'deposit', DEFAULT_ACCOUNT_OPENING_DATE, 500);
    const [deposit] = await fineractApi.getJournalEntries({ savingsId: account.resourceId });

    const viewPage = new SavingsAccountViewPage(page, client.resourceId, account.resourceId);
    const entriesPage = new JournalEntryTransactionPage(page, deposit.transactionId);

    await viewPage.navigate();
    await viewPage.waitForLoad();
    await viewPage.gotoTransactions();
    await viewPage.openJournalEntriesOf('Deposit');

    await expect(entriesPage.transactionId).toHaveText(`#${deposit.transactionId}`, { timeout: 15000 });
  });
});
