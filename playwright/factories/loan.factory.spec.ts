/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect } from '../fixtures/test-fixtures';
import { createActiveTestClient, DEFAULT_ACCOUNT_OPENING_DATE } from './client.factory';
import { createTestLoan, createApprovedLoan, createActiveLoan } from './loan.factory';
import { FineractApiClient } from '../fixtures/fineract-api';

// Live-backend specs — `integration` Playwright project. No browser.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('createTestLoan() against live Fineract', () => {
  test('creates a loan in Submitted and pending approval', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createTestLoan(apiSetup, cleanupGuard, client.resourceId);

    expect(typeof loan.resourceId).toBe('number');
    expect(loan.resourceId).toBeGreaterThan(0);
    expect(loan.clientId).toBe(client.resourceId);
    // Regression guard: `ensureMinimalLoanProduct` spells the key `id`,
    // not `resourceId`. Reading the wrong one used to yield `undefined`
    // and POST a loan with no product attached.
    expect(loan.loanProductId).toBeGreaterThan(0);

    const fetched = await apiSetup.api.getLoan(loan.resourceId);
    expect(fetched.id).toBe(loan.resourceId);
    expect(fetched.status?.value).toBe('Submitted and pending approval');
    expect(fetched.loanProductId).toBe(loan.loanProductId);
  });

  test('registers deleters for both the loan and its client', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    await createTestLoan(apiSetup, cleanupGuard, client.resourceId);

    // Client first, loan second — the guard drains LIFO so the loan is
    // deleted before its owning client, which is the only order
    // Fineract's foreign keys accept.
    expect(cleanupGuard.size()).toBe(2);
  });

  test('hard-deletes a pending loan on flush', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createTestLoan(apiSetup, cleanupGuard, client.resourceId);

    const summary = await cleanupGuard.flush();
    // Scoped to the loan deleter on purpose. The owning client is
    // ACTIVE, and Fineract only hard-deletes clients in Pending state,
    // so that entry is an expected failure and asserting an empty
    // `failed` array would be asserting the wrong thing.
    expect(summary.failed.some((entry) => entry.label === `loan:${loan.resourceId}`)).toBe(false);
    await expect(apiSetup.api.getLoan(loan.resourceId)).rejects.toThrow(/404|not found/i);
  });
});

test.describe('createApprovedLoan() against live Fineract', () => {
  test('returns server state rather than the command envelope', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createApprovedLoan(apiSetup, cleanupGuard, client.resourceId);

    // Fineract's approve response is a thin `{ loanId, changes }`
    // envelope with no status/timeline/principal. These assertions only
    // pass because the factory re-reads the loan afterwards.
    expect(loan.status?.value).toBe('Approved');
    expect(loan.timeline?.approvedOnDate).toBeTruthy();
    expect(loan.principal).toBeGreaterThan(0);
  });
});

test.describe('createActiveLoan() against live Fineract', () => {
  test('disburses the loan and reports Active status', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId);

    expect(loan.status?.value).toBe('Active');
    expect(loan.timeline?.actualDisbursementDate).toBeTruthy();

    const fetched = await apiSetup.api.getLoan(loan.resourceId);
    expect(fetched.status?.value).toBe('Active');
    // The disbursed amount must match the approved principal — the
    // earlier projection bug silently disbursed 0 here.
    expect(fetched.summary?.principalDisbursed).toBe(loan.principal);
  });

  test('records the expected-to-fail deleter without throwing', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId);

    // Fineract refuses to hard-delete a disbursed loan. The guard is
    // expected to surface that as a recorded failure, not an exception
    // that would mask the real test result. Scope the assertion to the
    // loan's own deleter — the active client also fails to delete, so a
    // bare `failed.length > 0` would still pass if the loan deleter were
    // missing or had unexpectedly succeeded.
    const summary = await cleanupGuard.flush();
    expect(summary.failed.some((entry) => entry.label === `loan:${loan.resourceId}`)).toBe(true);
  });
});

test.describe('createActiveLoan() with accounting against live Fineract', () => {
  test('a disbursement writes journal entries the test can read', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, { withAccounting: true });

    const entries = await apiSetup.api.getJournalEntries({ loanId: loan.resourceId });
    const debits = entries.filter((entry) => entry.entryType?.value === 'DEBIT');
    const credits = entries.filter((entry) => entry.entryType?.value === 'CREDIT');

    // Cash accounting: the disbursement moves the principal from the
    // fund source into the loan portfolio. One debit, one credit.
    const gl = FineractApiClient.E2E_GL_ACCOUNTS;
    expect(debits.map((entry) => entry.glAccountCode)).toEqual([gl.loanPortfolio.glCode]);
    expect(credits.map((entry) => entry.glAccountCode)).toEqual([gl.cash.glCode]);
    expect(debits[0].amount).toBe(loan.principal);
    expect(credits[0].amount).toBe(loan.principal);
    // Both sides belong to the same loan transaction.
    expect(debits[0].transactionId).toMatch(/^L\d+$/);
    expect(credits[0].transactionId).toBe(debits[0].transactionId);
  });

  test('a repayment adds its own journal entries', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, { withAccounting: true });

    await apiSetup.api.repayLoan(loan.resourceId, DEFAULT_ACCOUNT_OPENING_DATE, 100);

    const entries = await apiSetup.api.getJournalEntries({ loanId: loan.resourceId });
    const transactionIds = new Set(entries.map((entry) => entry.transactionId));
    expect(transactionIds.size).toBe(2);

    // The repayment is the newer transaction: cash in, loan portfolio down.
    const gl = FineractApiClient.E2E_GL_ACCOUNTS;
    const repayment = entries.filter((entry) => entry.amount === 100);
    expect(repayment.find((entry) => entry.entryType?.value === 'DEBIT')?.glAccountCode).toBe(gl.cash.glCode);
    expect(repayment.find((entry) => entry.entryType?.value === 'CREDIT')?.glAccountCode).toBe(gl.loanPortfolio.glCode);
  });

  test('the minimal product still writes no journal entries', async ({ apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId);

    // Guards the reason the accounting product exists. If this starts
    // returning entries, the default product has changed.
    expect(await apiSetup.api.getJournalEntries({ loanId: loan.resourceId })).toEqual([]);
  });
});
