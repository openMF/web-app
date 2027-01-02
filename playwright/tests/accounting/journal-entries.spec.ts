/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Journal entries of a transaction, on the journal entries page.
 *
 * The accounts are created through the API on the products with
 * cash-based accounting, so every transaction posts one debit and one
 * credit to the E2E GL accounts. The page is opened by its address;
 * the way there from an account is covered in
 * `journal-entries-from-account.spec.ts`.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { FineractApiClient } from '../../fixtures/fineract-api';
import { createActiveTestClient, DEFAULT_ACCOUNT_OPENING_DATE } from '../../factories/client.factory';
import { createActiveLoan } from '../../factories/loan.factory';
import { createActiveSavingsAccount } from '../../factories/savings.factory';
import { JournalEntryTransactionPage } from '../../pages/accounting/journal-entry-transaction.page';

const GL = FineractApiClient.E2E_GL_ACCOUNTS;

test.describe('Accounting · Journal entries of a transaction', () => {
  test('a loan disbursement shows its journal entries @smoke', async ({
    page,
    fineractApi,
    apiSetup,
    cleanupGuard
  }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, { withAccounting: true });
    expect(loan.principal).toBe(1000);

    const [disbursement] = await fineractApi.getJournalEntries({ loanId: loan.resourceId });

    const entriesPage = new JournalEntryTransactionPage(page, disbursement.transactionId);
    await entriesPage.navigate();

    // The loan goes out of cash and into the loan portfolio.
    await expect(entriesPage.entryRows).toHaveCount(2);
    await expect(entriesPage.debitRows).toHaveCount(1);
    await expect(entriesPage.debitRows).toContainText(GL.loanPortfolio.glCode);
    await expect(entriesPage.debitRows).toContainText('1,000');
    await expect(entriesPage.creditRows).toHaveCount(1);
    await expect(entriesPage.creditRows).toContainText(GL.cash.glCode);
    await expect(entriesPage.creditRows).toContainText('1,000');
  });

  test('a loan repayment shows its journal entries @smoke', async ({ page, fineractApi, apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, { withAccounting: true });
    await fineractApi.repayLoan(loan.resourceId, DEFAULT_ACCOUNT_OPENING_DATE, 400);

    // The repayment is the transaction that brings cash in.
    const entries = await fineractApi.getJournalEntries({ loanId: loan.resourceId });
    const repayment = entries.find(
      (entry) => entry.entryType?.value === 'DEBIT' && entry.glAccountCode === GL.cash.glCode
    );
    expect(repayment, 'a debit on cash for the repayment').toBeDefined();

    const entriesPage = new JournalEntryTransactionPage(page, repayment.transactionId);
    await entriesPage.navigate();

    // Cash comes in and the loan portfolio goes down.
    await expect(entriesPage.entryRows).toHaveCount(2);
    await expect(entriesPage.debitRows).toHaveCount(1);
    await expect(entriesPage.debitRows).toContainText(GL.cash.glCode);
    await expect(entriesPage.debitRows).toContainText('400');
    await expect(entriesPage.creditRows).toHaveCount(1);
    await expect(entriesPage.creditRows).toContainText(GL.loanPortfolio.glCode);
    await expect(entriesPage.creditRows).toContainText('400');
  });

  test('a savings deposit shows its journal entries @smoke', async ({ page, fineractApi, apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const account = await createActiveSavingsAccount(apiSetup, cleanupGuard, client.resourceId, {
      withAccounting: true
    });
    await fineractApi.createSavingsTransaction(account.resourceId, 'deposit', DEFAULT_ACCOUNT_OPENING_DATE, 500);

    const [deposit] = await fineractApi.getJournalEntries({ savingsId: account.resourceId });

    const entriesPage = new JournalEntryTransactionPage(page, deposit.transactionId);
    await entriesPage.navigate();

    // Cash comes in and the institution owes its savers more.
    await expect(entriesPage.entryRows).toHaveCount(2);
    await expect(entriesPage.debitRows).toHaveCount(1);
    await expect(entriesPage.debitRows).toContainText(GL.cash.glCode);
    await expect(entriesPage.debitRows).toContainText('500');
    await expect(entriesPage.creditRows).toHaveCount(1);
    await expect(entriesPage.creditRows).toContainText(GL.savingsControl.glCode);
    await expect(entriesPage.creditRows).toContainText('500');
  });
});
