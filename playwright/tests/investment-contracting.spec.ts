/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator, Page, test } from '@playwright/test';
import { appId, contractingBackend } from '../fixtures/investment-contracting';
import { investmentSession } from '../fixtures/investment-products';
import { eligibleAccount } from '../fixtures/investment-simulator';

const customer = (id = 7, draft = '') => `/#/clients/${id}/investment-contracting${draft ? '/' + draft : ''}`;
const shots = 'test-results/investment-contracting/';
const steps = {
  summary: 'Investment Summary',
  funding: 'Main Account & Funding',
  beneficiary: 'Beneficiary Registration',
  contract: 'Contract Review',
  readiness: 'Readiness & Status'
};

/** Material announces every step that is not completed as disabled, also the one that can be opened next: force it. */
async function step(page: Page, name: string) {
  const tab = page.getByRole('tab', { name: new RegExp(name) });
  await expect(async () => {
    await tab.click({ force: true });
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1000 });
  }).toPass();
}

/** A step whose prerequisites are not met cannot be opened. */
async function locked(page: Page, name: string) {
  const tab = page.getByRole('tab', { name: new RegExp(name) });
  await expect(tab).toHaveAttribute('aria-disabled', 'true');
  await tab.click({ force: true });
  await expect(tab).toHaveAttribute('aria-selected', 'false');
}

/** The three attestations an independent authorizer gives. */
async function attest(status: Locator) {
  const reviews = status.getByRole('checkbox');
  await expect(reviews).toHaveCount(3);
  for (const review of await reviews.all()) await review.check();
}

async function confirm(page: Page) {
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /confirm/i })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function capture(page: Page, file: string) {
  await page.locator('mat-sidenav-content').evaluate((scrollable) => scrollable.scrollTo(0, 0));
  await page.screenshot({ path: shots + file, animations: 'disabled' });
}

async function scenario(page: Page, amount = '10000.00') {
  await page.getByRole('combobox', { name: 'Product', exact: true }).click();
  await page.getByRole('option', { name: 'Synthetic Investment', exact: true }).click();
  await page.getByLabel(/Investment Amount/).fill(amount);
  await page.getByRole('spinbutton', { name: 'Investment Term', exact: true }).fill('90');
  await page.getByLabel('Requested Start Date').fill('2026-11-19');
}

async function mainAccount(page: Page) {
  await step(page, steps.funding);
  await page.getByRole('combobox', { name: 'Funding Account' }).click();
  await page.getByRole('option', { name: /Main Account.*18/ }).click();
}

async function beneficiary(page: Page, name: string, percentage: string, identity: string) {
  await page.getByRole('button', { name: 'Add Beneficiary', exact: true }).click();
  await page.getByLabel('Beneficiary Full Name').fill(name);
  await page.getByLabel('Relationship to Customer').fill('Sibling');
  await page.getByLabel('Identity Type').fill('Synthetic ID');
  await page.getByLabel('Identity Number').fill(identity);
  await page.getByLabel('Contact Information').fill('synthetic@example.test');
  await page.getByLabel('Participation Percentage').fill(percentage);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

async function createQuotation(page: Page) {
  await page.goto('/#/clients/7/investment-simulator');
  await page.getByRole('radio', { name: 'Synthetic Investment' }).check();
  await page
    .getByRole('tabpanel', { name: /Select Product/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page.getByLabel(/^Investment Amount \(USD\)/).fill('10000.00');
  await page
    .getByRole('tabpanel', { name: /Investment Amount/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page.getByLabel(/^Investment Term \(days\)/).fill('90');
  await page
    .getByRole('tabpanel', { name: /Investment Term/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page
    .getByRole('tabpanel', { name: /Investment Options/ })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
}

test.describe('Investment contracting — mocked BE-04 and BE-05 contracts', () => {
  test.use({ viewport: { width: 1440, height: 1040 } });
  test('opens an investment from the draft through authorization to the portfolio', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    await page.goto('/#/clients/7/general');
    await page.getByRole('button', { name: 'Client actions' }).click();
    await page.getByRole('menuitem', { name: 'Investment Contracting' }).click();
    await expect(page.getByRole('heading', { name: 'Investment Contracting', level: 1 })).toBeVisible();
    await expect(page.getByText(/Synthetic Customer Seven.*Customer #7/)).toBeVisible();
    for (const name of [
      steps.beneficiary,
      steps.contract,
      steps.readiness
    ]) await locked(page, name);

    await scenario(page);
    await mainAccount(page);
    // Registering beneficiaries needs the saved draft, not only complete entries.
    await locked(page, steps.beneficiary);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    const beneficiaries = page.getByRole('tabpanel', { name: /Beneficiary Registration/ });
    await expect(beneficiaries).toBeVisible();
    await locked(page, steps.contract);
    await expect(beneficiaries.getByText(/total of exactly 100.00% to continue/)).toBeVisible();
    await beneficiary(page, 'Sole Synthetic', '100.00', 'SYN-010');
    await beneficiaries.getByRole('button', { name: steps.contract }).click();

    const contract = page.getByRole('tabpanel', { name: /Contract Review/ });
    await contract.getByRole('button', { name: 'Prepare Contract Record' }).click();
    await expect(contract.getByText(/the contract is not generated here/)).toBeVisible();
    await locked(page, steps.readiness);
    await contract.getByRole('button', { name: 'Upload Document' }).click();
    const upload = page.getByRole('dialog');
    await upload.getByLabel('File Name').fill('signed-contract.pdf');
    await upload.locator('input[type="file"]').setInputFiles({
      name: 'signed-contract.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 synthetic')
    });
    await upload.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(contract.getByRole('combobox', { name: 'Customer Document' })).toContainText('signed-contract.pdf');
    expect(backend.signed.size).toBe(0);
    await contract.getByRole('button', { name: 'Link Document' }).click();
    await expect(contract.getByText(/signed-contract.pdf · linked by user 2/)).toBeVisible();
    await capture(page, '10-signed-contract.png');
    await contract.getByRole('button', { name: steps.readiness }).click();

    const status = page.getByRole('tabpanel', { name: /Readiness & Status/ });
    await status.getByRole('button', { name: 'Submit for Authorization' }).click();
    await expect(page.getByRole('dialog')).toContainText('Submit this investment of 10000.00 USD for authorization');
    await confirm(page);
    await expect(page.getByText(/No funds move until another user authorizes it/)).toBeVisible();
    // The preparer sees why the application waits, and nothing claims that it was opened.
    await expect(status.getByText(/another user must authorize it/)).toBeVisible();
    await expect(status.getByRole('button', { name: 'Authorize and Open Investment' })).toHaveCount(0);
    await expect(page.getByText('Investment Opened')).toHaveCount(0);
    await capture(page, '11-pending-authorization.png');

    backend.preparer = false;
    await status.getByRole('button', { name: 'Refresh Readiness' }).click();
    const authorize = status.getByRole('button', { name: 'Authorize and Open Investment' });
    await expect(authorize).toBeDisabled();
    await attest(status);
    await authorize.click();
    await expect(page.getByRole('dialog')).toContainText('debit 10000.00 USD from Main Account 000000018');
    await confirm(page);
    await expect(status.getByRole('heading', { name: 'Investment Opened' })).toBeVisible();
    for (const fact of [
      appId,
      '000000055',
      '10,000.00 USD',
      '7.125 %',
      '2027-02-17',
      'Debited from Main Account 000000018 (transfer 77)'
    ]) await expect(status.getByText(fact, { exact: true }).first()).toBeVisible();
    await capture(page, '12-investment-opened.png');
    expect(backend.writes.map((write) => write.path.split(appId)[1] ?? '')).toEqual([
      '',
      '/beneficiaries',
      '/contracts',
      '/contracts/1/document',
      '/submit',
      '/approve'
    ]);

    await status.getByRole('link', { name: 'Investment Portfolio' }).click();
    const row = page.getByRole('row').filter({ hasText: appId });
    await expect(row).toContainText('000000055');
    await expect(row).toContainText('Active');
  });

  test('keeps versioned history of beneficiaries and contract records', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    await page.goto(customer());
    await capture(page, '01-wizard.png');

    await scenario(page);
    await capture(page, '02-summary.png');
    await mainAccount(page);
    const source = page.getByRole('tabpanel', { name: /Main Account & Funding/ });
    await expect(source.locator('.funding-facts').getByText('000000018')).toBeVisible();
    await expect(source.getByText('50,000.00 USD')).toBeVisible();
    await capture(page, '03-funding.png');
    await page.getByRole('button', { name: 'Save Application Draft' }).dblclick();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.writes.filter((write) => write.path === '/v1/investment-applications')).toHaveLength(1);
    await expect(page.getByText('Investment application draft saved.')).toBeVisible();
    await step(page, steps.beneficiary);

    await beneficiary(page, 'First Synthetic', '33.33', 'SYN-001');
    await expect(page.getByText('Allocation Incomplete', { exact: true })).toBeVisible();
    await expect(page.getByText('66.67%', { exact: true })).toBeVisible();
    await capture(page, '04-beneficiary-registration.png');
    await locked(page, steps.contract);
    await beneficiary(page, 'Second Synthetic', '66.67', 'SYN-002');
    await expect(page.getByText('Allocation Complete', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('tabpanel', { name: /Beneficiary Registration/ }).getByText('100.00%', { exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole('tabpanel', { name: /Beneficiary Registration/ }).getByText(/Internal Control beneficiary schema/)
    ).toBeVisible();
    await capture(page, '05-complete-allocation.png');

    backend.documents.push({ id: 31, name: 'signed-contract.pdf' });
    await step(page, steps.contract);
    await page.getByRole('button', { name: 'Prepare Contract Record' }).click();
    await expect(page.getByText('Contract preparation record created.')).toBeVisible();
    await expect(page.getByText(/the contract is not generated here/)).toBeVisible();
    await page.getByRole('button', { name: 'Contract Version History' }).click();
    await page.getByRole('button', { name: 'View Revision 1' }).click();
    await expect(page.getByRole('heading', { name: 'View Revision 1' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Customer Document' }).click();
    await page.getByRole('option', { name: 'signed-contract.pdf' }).click();
    await page.getByRole('button', { name: 'Link Document' }).click();
    await expect(page.getByText('The signed contract was linked.')).toBeVisible();
    await capture(page, '06-contract-preparation.png');

    await step(page, steps.readiness);
    await page.getByRole('button', { name: 'Check Prerequisites' }).click();
    await expect(page.getByText('Prerequisites checked.')).toBeVisible();
    await page.getByRole('button', { name: 'Application Audit History' }).click();
    await expect(page.getByRole('rowheader', { name: 'Prerequisites Checked' })).toBeVisible();
    await expect(page.getByRole('rowheader', { name: 'Signed Contract Linked' })).toBeVisible();
    await capture(page, '07-readiness.png');

    await step(page, steps.beneficiary);
    await page
      .getByRole('row', { name: /First Synthetic/ })
      .getByRole('button', { name: 'Edit Beneficiary' })
      .click();
    const identity = page.getByLabel('Identity Number');
    await expect(identity).toHaveAttribute('type', 'password');
    await expect(identity).toHaveValue('');
    await identity.fill('SYN-001');
    await page.getByLabel('Beneficiary Full Name').fill('Updated Synthetic');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('rowheader', { name: 'Updated Synthetic' })).toBeVisible();
    // The signed document belonged to the earlier version, so the readiness step is locked again.
    await locked(page, steps.readiness);
    await step(page, steps.contract);
    await expect(page.getByText('Stale', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Prepare Contract Record' }).click();
    await expect(page.getByText('Superseded', { exact: true })).toBeVisible();

    await step(page, steps.beneficiary);
    await page
      .getByRole('row', { name: /Second Synthetic/ })
      .getByRole('button', { name: 'Remove Beneficiary' })
      .click();
    await confirm(page);
    await expect(page.getByText('Allocation Incomplete', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Beneficiary Revision History' }).click();
    await expect(page.getByRole('rowheader', { name: 'Beneficiary Retired' })).toBeVisible();
    await page.getByRole('button', { name: 'View Revision 2' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Second Synthetic' })).toBeVisible();
    await expect(page.getByText('SYN-002')).toHaveCount(0);

    expect(
      backend.writes.every(({ path }) =>
        /^\/v1\/investment-applications(?:\/[a-z\d-]{36}(?:\/(validate|contracts(?:\/\d+\/document)?|beneficiaries(?:\/synthetic-\d+)?))?)?$/.test(
          path
        )
      )
    ).toBe(true);
    expect(backend.simulator.writes).toHaveLength(0);
  });

  test('loads a stored quotation from the simulator and drops its association after editing the amount', async ({
    page
  }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    await createQuotation(page);
    await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
    await expect(page).toHaveURL(/\/clients\/7\/investment-contracting$/);
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toBeVisible();
    await expect(summary.getByText('10,175.68 USD')).toBeVisible();
    await page.getByLabel(/Investment Amount/).fill('10000.01');
    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toBeVisible();
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records[0].request).not.toHaveProperty('simulationId');
    expect(backend.writes[0].body).toContain('"investmentAmount":10000.01');
  });

  test('marks the quotation stale when the amount changes during repricing', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    let release = () => {};
    backend.holdPreview = new Promise<void>((resolve) => (release = resolve));

    await createQuotation(page);
    const preview = page.waitForRequest((request) => request.url().endsWith('/simulations/validate'));
    await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
    await preview;
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    const amount = summary.getByLabel(/Investment Amount/);
    await expect(amount).toHaveValue('10000.00');
    await amount.fill('12000.00');
    release();

    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toBeVisible();
    await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toHaveCount(0);
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records[0].request).not.toHaveProperty('simulationId');
  });

  test('retries a product policy that failed to load without dropping loaded products', async ({ page }) => {
    await investmentSession(page);
    await contractingBackend(page);
    let policyDown = true;
    await page.route(/\/investment-products\/configuration\/41(?:\?|$)/, (route) =>
      policyDown ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.fallback()
    );
    await page.goto(customer());
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    const failure = summary.getByRole('alert').filter({ hasText: /Policies for these products could not be loaded/ });
    await expect(failure).toContainText('Synthetic Investment');
    await page.getByRole('combobox', { name: 'Product', exact: true }).click();
    await expect(page.getByRole('option', { name: 'Synthetic CEDE', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Synthetic Investment', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await failure.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(failure).toContainText('Synthetic Investment');

    policyDown = false;
    const reads = { native: 0 };
    page.on('request', (request) => {
      if (request.url().includes('/fixeddepositproducts')) reads.native++;
    });
    await failure.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(failure).toHaveCount(0);
    expect(reads.native).toBe(0);
    await scenario(page);
    await page.getByRole('combobox', { name: 'Product', exact: true }).click();
    await expect(page.getByRole('option', { name: 'Synthetic CEDE', exact: true })).toBeVisible();
  });

  test('recovers in place when the prerequisites of a draft could not be read', async ({ page }) => {
    await investmentSession(page);
    await contractingBackend(page);
    let down = false;
    await page.route(/\/investment-applications\/[^/]+\/readiness(?:\?|$)/, (route) =>
      down ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.fallback()
    );
    await page.goto(customer());
    await scenario(page);
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));

    down = true;
    await page.reload();
    const retry = page.locator('.details-error').getByRole('button', { name: 'Retry', exact: true });
    await expect(retry).toBeVisible();
    await locked(page, steps.readiness);
    await retry.click();
    await expect(retry).toBeVisible();

    down = false;
    await retry.click();
    await expect(retry).toHaveCount(0);
    await expect(page.getByText(/Register beneficiaries with a total of exactly/)).toBeVisible();
  });

  test('restores a stored quotation once its product policy loads on retry', async ({ page }) => {
    await investmentSession(page);
    await contractingBackend(page);
    await createQuotation(page);
    let policyDown = true;
    await page.route(/\/investment-products\/configuration\/41(?:\?|$)/, (route) =>
      policyDown ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.fallback()
    );
    await page.getByRole('button', { name: 'Prepare Investment Application' }).click();
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    const failure = summary.getByRole('alert').filter({ hasText: /Policies for these products could not be loaded/ });
    await expect(failure).toContainText('Synthetic Investment');
    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toBeVisible();

    policyDown = false;
    await failure.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(failure).toHaveCount(0);
    await expect(summary.getByText('Non-Binding Estimate', { exact: true })).toBeVisible();
    await expect(summary.getByText(/quotation is unavailable or no longer matches/)).toHaveCount(0);
  });

  test('accepts a draft without funds but refuses to authorize it until they are available', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    backend.complete();
    backend.insufficientFunds = true;
    await page.goto(customer(7, appId));
    // A complete draft opens where it is submitted.
    const status = page.getByRole('tabpanel', { name: /Readiness & Status/ });
    await expect(status.getByText(/insufficient withdrawable funds/)).toBeVisible();
    await status.getByRole('button', { name: 'Go to Main Account & Funding' }).click();
    await expect(page.getByRole('tabpanel', { name: /Main Account & Funding/ })).toBeVisible();
    await step(page, steps.readiness);
    await status.getByRole('button', { name: 'Submit for Authorization' }).click();
    await confirm(page);
    await expect(page.locator('.draft-banner')).toContainText('Pending Authorization');

    backend.preparer = false;
    await status.getByRole('button', { name: 'Refresh Readiness' }).click();
    await expect(status.getByText(/insufficient withdrawable funds/)).toBeVisible();
    await expect(status.getByRole('button', { name: 'Authorize and Open Investment' })).toHaveCount(0);

    // The balance is spent between the check and the authorization: the refusal is explained, nothing is opened.
    backend.insufficientFunds = false;
    await status.getByRole('button', { name: 'Refresh Readiness' }).click();
    await attest(status);
    backend.insufficientFunds = true;
    await status.getByRole('button', { name: 'Authorize and Open Investment' }).click();
    await confirm(page);
    await expect(page.getByText(/not opened and no funds moved because these requirements are not met/)).toBeVisible();
    expect(backend.records[0].applicationStatus).toBe('PENDING_AUTHORIZATION');
    await expect(page.getByRole('heading', { name: 'Investment Opened' })).toHaveCount(0);
  });

  test('never repeats an authorization whose answer was lost', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    backend.complete();
    backend.preparer = false;
    backend.loseApproval = true;
    backend.records[0].applicationStatus = 'PENDING_AUTHORIZATION';
    await page.goto(customer(7, appId));
    const status = page.getByRole('tabpanel', { name: /Readiness & Status/ });
    await attest(status);
    await status.getByRole('button', { name: 'Authorize and Open Investment' }).click();
    await confirm(page);
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await expect(status.getByRole('button', { name: 'Authorize and Open Investment' })).toBeDisabled();
    await page.getByRole('button', { name: 'Refresh for Review' }).click();
    await expect(status.getByRole('heading', { name: 'Investment Opened' })).toBeVisible();
    expect(backend.writes.filter((write) => write.path.endsWith('/approve'))).toHaveLength(1);
  });

  test('returns a submitted application with a reason and makes it editable again', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    backend.complete();
    backend.preparer = false;
    backend.records[0].applicationStatus = 'PENDING_AUTHORIZATION';
    await page.goto(customer(7, appId));
    await step(page, steps.summary);
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    await expect(summary.getByText(/can no longer be edited because the application was submitted/)).toBeVisible();
    await expect(summary.getByLabel(/Investment Amount/)).toHaveCount(0);
    await step(page, steps.readiness);
    const send = page.getByRole('button', { name: 'Return for Correction' });
    await expect(send).toBeDisabled();
    await page.getByLabel('Reason for Returning').fill('Amount differs from the signed contract');
    await send.click();
    await expect(page.getByText('The application is a draft again and can be edited.')).toBeVisible();
    expect(backend.writes.at(-1)!.body).toContain('Amount differs from the signed contract');
    await page.getByRole('button', { name: 'Application Audit History' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'Returned for Correction' })).toContainText(
      'Amount differs from the signed contract'
    );
    await step(page, steps.summary);
    await expect(summary.getByLabel(/Investment Amount/)).toBeEditable();
  });

  test('links the Main Account the user confirms and continues with the entries kept', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.simulator.mainAccountClients.delete(7);
    backend.simulator.candidates = [
      eligibleAccount,
      {
        ...eligibleAccount,
        savingsAccountId: 19,
        accountNo: '000000019',
        productName: 'Synthetic closed',
        linkable: false,
        linkBlockers: ['ACCOUNT_CLOSED']
      }
    ];
    await page.goto(customer());
    await scenario(page);
    await step(page, steps.funding);
    const funding = page.getByRole('tabpanel', { name: /Main Account & Funding/ });
    await expect(funding.getByRole('heading', { name: 'Choose the Main Account' })).toBeVisible();
    await expect(funding.getByText('The account is closed or was never opened.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Application Draft' })).toBeDisabled();
    expect(backend.simulator.writes).toHaveLength(0);
    await capture(page, '13-link-main-account.png');

    const link = funding.getByRole('button', { name: 'Link account 000000018 as Main Account' });
    await link.click();
    await expect(page.getByRole('dialog')).toContainText('Link account 000000018 (Synthetic Main, USD)');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /cancel/i })
      .click();
    expect(backend.simulator.writes).toHaveLength(0);
    await link.click();
    await confirm(page);
    await expect(funding.locator('.funding-facts').getByText('000000018')).toBeVisible();
    expect(backend.simulator.writes).toHaveLength(1);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records[0].request).toMatchObject({ fundingAccountId: 18, investmentAmount: '10000.00' });
  });

  test('keeps unsaved entries while the user opens an account elsewhere', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.simulator.mainAccountClients.delete(7);
    await page.goto(customer());
    await scenario(page, '12345.67');
    await step(page, steps.funding);
    const open = page.getByRole('link', { name: 'Open Savings Account' });
    await expect(open).toHaveAttribute('href', /\/clients\/7\/savings-accounts\/create$/);
    await open.click();
    await expect(page).not.toHaveURL(/investment-contracting/);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('12345.67');
    await page.evaluate((target) => (location.hash = target), customer().slice(2));
    await expect(page.getByText('Your earlier entries were restored.')).toBeVisible();
    await expect(page.getByLabel(/Investment Amount/)).toHaveValue('12345.67');
  });

  test('explains why no product can be selected and links to the configuration', async ({ page }) => {
    await investmentSession(page);
    await contractingBackend(page);
    // The backend answers "not found" while no approved rate applies.
    await page.route(/\/investment-products\/\d+\/rates(\?|$)/, (route) => route.fulfill({ status: 404, json: {} }));
    await page.route(/\/investment-products\/\d+\/rates\/schedule(\?|$)/, (route) =>
      route.fulfill({ json: route.request().url().includes('/42/') ? [{ effectiveDate: '2027-01-01' }] : [] })
    );
    await page.goto(customer());
    const summary = page.getByRole('tabpanel', { name: /Investment Summary/ });
    await expect(summary.getByRole('heading', { name: 'No Eligible Products' })).toBeVisible();
    await expect(summary.getByText('The approved rate takes effect on 2027-01-01.')).toBeVisible();
    await expect(summary.getByRole('link', { name: 'Manage Investment Products' })).toHaveAttribute(
      'href',
      /\/products\/investment-products$/
    );
    await expect(summary.getByText('Synthetic unconfigured native product')).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Product', exact: true }).click();
    await expect(page.getByRole('option')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await capture(page, '14-no-eligible-products.png');
  });

  test('recovers a lost creation response with the same key and resumes a saved draft', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.loseCreate = true;
    await page.goto(customer());
    await scenario(page);
    await mainAccount(page);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Application Draft' })).toBeDisabled();
    await page.evaluate((target) => (location.hash = target), customer(8).slice(2));
    await expect(page).toHaveURL(/\/clients\/7\/investment-contracting$/);
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await expect(page.getByText(/Synthetic Customer Eight/)).toHaveCount(0);
    expect(backend.writes).toHaveLength(1);
    await page.getByRole('button', { name: 'Confirm Draft Outcome' }).click();
    await expect(page).toHaveURL(new RegExp(appId + '$'));
    expect(backend.records).toHaveLength(1);
    expect(backend.writes[1].body).toEqual(backend.writes[0].body);
    await page.goto(customer());
    // The saved draft is offered by the backend; no reference has to be remembered or typed.
    await page.getByRole('link', { name: `Continue application ${appId}` }).click();
    await expect(page.locator('.draft-banner').getByText('Application Draft', { exact: true })).toBeVisible();
    await step(page, steps.summary);
    await page.getByLabel(/Investment Amount/).fill('15000.00');
    await step(page, steps.funding);
    await page.getByRole('button', { name: 'Save Application Draft' }).click();
    await expect.poll(() => backend.records[0].revision).toBe(2);
    expect(backend.writes[2]).toMatchObject({ method: 'PUT', expectedRevision: '1' });
    expect(backend.writes[2].body).not.toContain('requestKey');
    await page.reload();
    await expect(page.getByLabel(/Investment Amount/)).toHaveValue('15000.00');
  });

  test('blocks customers without Main Accounts and discards obsolete customer reads', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    let release = () => {};
    backend.holdBeneficiaries = new Promise<void>((resolve) => (release = resolve));
    const beneficiaryRequest = page.waitForRequest((request) => request.url().endsWith(appId + '/beneficiaries'));
    await page.goto(customer(7, appId));
    await beneficiaryRequest;
    await page.evaluate((target) => (location.hash = target), customer(8, appId).slice(2));
    await expect(page.getByText(/draft could not be verified for the selected customer/)).toBeVisible();
    release();
    await expect(page.getByText(/Synthetic Customer Seven/)).toHaveCount(0);
    await page.goto(customer(8));
    await scenario(page);
    await step(page, steps.funding);
    await expect(page.getByText('A verified Main Account for this customer is required.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No account can be linked as Main Account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Application Draft' })).toBeDisabled();
    expect(backend.writes).toHaveLength(0);
  });

  test('keeps a lost beneficiary mutation locked until the current allocation is reviewed', async ({ page }) => {
    await investmentSession(page);
    const backend = await contractingBackend(page);
    backend.seed();
    backend.loseBeneficiary = true;
    await page.goto(customer(7, appId));
    await step(page, steps.beneficiary);
    await beneficiary(page, 'Lost Response Synthetic', '100.00', 'SYN-005');
    await expect(page.getByText(/operation could not be confirmed/)).toBeVisible();
    await page.getByRole('button', { name: 'Refresh for Review' }).click();
    await expect(page.getByRole('rowheader', { name: 'Lost Response Synthetic' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    expect(backend.writes).toHaveLength(1);
  });

  test('enforces read and write permissions for application, beneficiary and contract', async ({ page }) => {
    await investmentSession(page, [
      'READ_CLIENT',
      'READ_INVESTMENT_APPLICATION'
    ]);
    const backend = await contractingBackend(page);
    backend.seed();
    backend.complete();
    await page.goto(customer(7, appId));
    await expect(page.locator('.draft-banner').getByText('Application Draft', { exact: true })).toBeVisible();
    await expect(page.getByText('You do not have permission to submit investment applications.')).toBeVisible();
    await step(page, steps.beneficiary);
    await expect(page.getByRole('button', { name: 'Add Beneficiary' })).toHaveCount(0);
    await step(page, steps.contract);
    await expect(page.getByRole('button', { name: 'Prepare Contract Record' })).toHaveCount(0);
    await step(page, steps.readiness);
    await expect(page.getByRole('button', { name: 'Check Prerequisites' })).toHaveCount(0);
    expect(backend.writes).toHaveLength(0);
  });

  for (const width of [
    390,
    768,
    1280,
    1920
  ]) {
    test(`fits a ${width}px viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 880 });
      await investmentSession(page);
      const backend = await contractingBackend(page);
      backend.seed();
      backend.complete();
      backend.insufficientFunds = true;
      await page.goto(customer(7, appId));
      const stepper = page.getByRole('tablist', { name: 'Investment Contracting' });
      await expect(stepper).toHaveAttribute('aria-orientation', width < 960 ? 'vertical' : 'horizontal');
      await step(page, steps.readiness);
      await expect(
        page.getByRole('tabpanel', { name: /Readiness & Status/ }).getByText(/insufficient withdrawable funds/)
      ).toBeVisible();
      const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(horizontalOverflow).toBe(false);
      if (width === 390) {
        await step(page, steps.summary);
        await capture(page, '08-mobile-390.png');
        await page.evaluate(() => document.body.classList.add('dark-theme'));
        await expect(page.locator('body')).toHaveClass(/dark-theme/);
        await capture(page, '09-mobile-dark.png');
      }
    });
  }
});
