/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Loan repayments through the UI.
 *
 * Both tests start from an active loan of 1,000 with one installment,
 * created through the API on the product with cash-based accounting, so
 * the repayment can also be checked in the ledger.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../../fixtures/test-fixtures';
import { createActiveTestClient } from '../../../factories/client.factory';
import { createActiveLoan } from '../../../factories/loan.factory';
import { LoanAccountViewPage } from '../../../pages/loans/loan-account-view.page';
import { LoanAccountActionPage } from '../../../pages/loans/loan-account-action.page';

const DISBURSEMENT_DATE = '03 January 2024';
const REPAYMENT_DATE = '10 January 2024';

test.describe('Loan transactions · Repayment', () => {
  test('makes a repayment and the schedule shows it @smoke', async ({ page, fineractApi, apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, {
      submittedOnDate: DISBURSEMENT_DATE,
      withAccounting: true
    });
    expect(loan.principal).toBe(1000);

    const viewPage = new LoanAccountViewPage(page, client.resourceId, loan.resourceId);
    const repaymentPage = new LoanAccountActionPage(page, client.resourceId, loan.resourceId, 'Make Repayment');

    await viewPage.navigate();
    await viewPage.waitForLoad();
    await viewPage.chooseAction('Make Repayment');

    await repaymentPage.waitForLoad();
    await repaymentPage.submit({ date: REPAYMENT_DATE, amount: '400' });

    await viewPage.waitForAnyTab();
    await viewPage.gotoSchedule();
    // Totals over the one installment: 1,000 due, 400 paid, 600 left.
    await expect(viewPage.scheduleTotalRow).toContainText('1,000.00');
    await expect(viewPage.scheduleTotalRow).toContainText('400.00');
    await expect(viewPage.scheduleTotalRow).toContainText('600.00');

    const details = await fineractApi.getLoan(loan.resourceId);
    expect(details.status?.value).toBe('Active');
    expect(details.summary?.principalPaid).toBe(400);
    expect(details.summary?.principalOutstanding).toBe(600);

    // Disbursement and repayment each wrote a debit and a credit.
    const entries = await fineractApi.getJournalEntries({ loanId: loan.resourceId });
    expect(new Set(entries.map((entry) => entry.transactionId)).size).toBe(2);
    expect(entries).toHaveLength(4);
  });

  test('a final repayment closes the loan @smoke', async ({ page, fineractApi, apiSetup, cleanupGuard }) => {
    const client = await createActiveTestClient(apiSetup, cleanupGuard);
    const loan = await createActiveLoan(apiSetup, cleanupGuard, client.resourceId, {
      submittedOnDate: DISBURSEMENT_DATE,
      withAccounting: true
    });

    const viewPage = new LoanAccountViewPage(page, client.resourceId, loan.resourceId);
    const repaymentPage = new LoanAccountActionPage(page, client.resourceId, loan.resourceId, 'Make Repayment');

    await viewPage.navigate();
    await viewPage.waitForLoad();
    await viewPage.chooseAction('Make Repayment');

    await repaymentPage.waitForLoad();
    await repaymentPage.submit({ date: REPAYMENT_DATE, amount: String(loan.principal) });

    await viewPage.waitForAnyTab();
    await expect(viewPage.statusHeading).toContainText('Closed (obligations met)');

    const details = await fineractApi.getLoan(loan.resourceId);
    expect(details.status?.value).toBe('Closed (obligations met)');
    expect(details.summary?.totalOutstanding).toBe(0);
  });
});
