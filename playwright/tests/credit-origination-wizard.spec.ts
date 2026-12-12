/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator, Page, test } from '@playwright/test';
import {
  configuration,
  publicationReadiness,
  publishedVersion,
  template
} from '../../src/app/products/loan-products/credit-product-policy/credit-product-policy.fixtures';
import {
  accounts,
  businessDate,
  costPreview,
  financingPreview,
  loanProduct,
  pluginJson,
  schedulePreview
} from '../../src/app/loans/credit-origination/credit-quotation.fixtures';
import type {
  AmortizationRequest,
  FinancingRequest
} from '../../src/app/loans/credit-origination/credit-quotation.model';

const createUrl = '/#/clients/42/loans-accounts/create';
const version = publishedVersion({
  version: 1,
  status: 'EFFECTIVE',
  effectiveFrom: '2026-02-01',
  policyHash: 'policy-a'
});
const months = { id: 2, code: 'repaymentFrequency.periodFrequencyType.months', value: 'Months' };
const equalInstallments = { id: 1, code: 'amortizationType.equal.installments', value: 'Equal installments' };
const decliningBalance = { id: 0, code: 'interestType.declining.balance', value: 'Declining balance' };
const sameAsRepayment = {
  id: 1,
  code: 'interestCalculationPeriodType.same.as.repayment.period',
  value: 'Same as repayment period'
};
const annual = { id: 3, code: 'interestRateFrequency.periodFrequencyType.years', value: 'Per year' };

async function mockBackend(page: Page, policyStatus = 200) {
  await page.addInitScript((today) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        username: 'synthetic-loan-officer',
        userId: 1,
        officeId: 1,
        officeName: 'Synthetic office',
        roles: [],
        permissions: ['ALL_FUNCTIONS'],
        base64EncodedAuthenticationKey: 'c3ludGhldGljOnN5bnRoZXRpYw==',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXTenantIdentifier', 'default');
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXServerDate', today);
  }, businessDate);
  const requests = {
    financing: [] as FinancingRequest[],
    amortization: [] as AmortizationRequest[],
    cost: [] as AmortizationRequest[],
    nativeWrites: [] as string[],
    scheduleConflict: false,
    collateralUnavailable: false
  };
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split('/api/v1')[1] ?? url.pathname;
    const respond = (value: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: pluginJson(value) });
    const body = () =>
      JSON.parse(request.postData() ?? '{}', (key, value) => ([
          'quotationAmount',
          'downPaymentAmount',
          'downPaymentPercentage',
          'annualInterestRate'
        ].includes(key) && value != null ? String(value) : value));
    if (path === '/loanproducts/basic-details') {
      return respond([
        loanProduct,
        { ...loanProduct, id: 8, name: 'Standard term loan', shortName: 'STD' }
      ]);
    }
    if (path === '/credit-product-policies/7' && policyStatus !== 200) return respond({}, policyStatus);
    if (path === '/credit-product-policies/7') return respond(configuration());
    if (path === '/credit-product-policies/8')
      return respond(
        configuration({
          loanProductId: 8,
          status: 'UNCONFIGURED',
          policy: null,
          effectiveVersion: null,
          latestVersion: null
        })
      );
    if (path === '/credit-product-policies/template') return respond(template());
    if (path === '/credit-product-policies/7/effective') return respond(version);
    if (path === '/credit-product-policies/7/readiness') return respond(publicationReadiness());
    if (path === '/clients/42/accounts') return respond(accounts);
    if (path === '/clients/42')
      return respond({
        id: 42,
        legalForm: { id: 1 },
        displayName: 'Andrea Rivera',
        firstname: 'Andrea',
        lastname: 'Rivera',
        accountNo: 'C-042',
        officeId: 1,
        officeName: 'Synthetic office',
        active: true,
        status: { id: 300, code: 'clientStatusType.active', value: 'Active', active: true },
        timeline: {}
      });
    if (path === '/loans/template') {
      const productId = Number(url.searchParams.get('productId'));
      return respond({
        clientId: 42,
        clientName: 'Andrea Rivera',
        timeline: { submittedOnDate: [
            2026,
            12,
            11
          ], expectedDisbursementDate: [
            2026,
            12,
            11
          ] },
        ...(productId && {
          product: { id: productId, allowAttributeOverrides: {}, enableDownPayment: false },
          currency: { ...loanProduct.currency, decimalPlaces: 2 },
          principal: 100000,
          termFrequency: 12,
          termPeriodFrequencyType: months,
          numberOfRepayments: 12,
          repaymentEvery: 1,
          repaymentFrequencyType: months,
          amortizationType: equalInstallments,
          interestType: decliningBalance,
          interestCalculationPeriodType: sameAsRepayment,
          interestRateFrequencyType: annual,
          interestRatePerPeriod: 20,
          loanScheduleType: { id: 0, code: 'CUMULATIVE', value: 'Cumulative' },
          termFrequencyTypeOptions: [months],
          repaymentFrequencyNthDayTypeOptions: [],
          repaymentFrequencyDaysOfWeekTypeOptions: [],
          amortizationTypeOptions: [equalInstallments],
          interestTypeOptions: [decliningBalance],
          interestCalculationPeriodTypeOptions: [sameAsRepayment],
          interestRateFrequencyTypeOptions: [annual],
          transactionProcessingStrategyOptions: [],
          clientActiveLoanOptions: [],
          loanOfficerOptions: [],
          loanPurposeOptions: [],
          fundOptions: [],
          accountLinkingOptions: [],
          chargeOptions: [],
          datatables: []
        })
      });
    }
    if (path === '/credit-quotations/financing-preview') {
      const input: FinancingRequest = body();
      requests.financing.push(input);
      if (requests.collateralUnavailable) {
        return respond(financingPreview({ ...input, collateralSavingsAccountIds: [] }));
      }
      return respond(financingPreview(input));
    }
    if (path === '/credit-quotations/amortization-preview') {
      const input: AmortizationRequest = body();
      requests.amortization.push(input);
      if (requests.scheduleConflict) {
        requests.scheduleConflict = false;
        return respond({ userMessageGlobalisationCode: 'error.msg.credit.financing.preview.changed' }, 409);
      }
      const expected = financingPreview(input.financing).previewHash;
      expect(input.financingPreviewHash).toBe(expected);
      return respond(schedulePreview(input));
    }
    if (path === '/credit-quotations/cost-preview') {
      const input: AmortizationRequest = body();
      requests.cost.push(input);
      return respond(costPreview(input));
    }
    if (request.method() !== 'GET') {
      requests.nativeWrites.push(path);
      return respond({}, 403);
    }
    if (path === '/notifications') return respond({ totalFilteredRecords: 0, pageItems: [] });
    if (path.startsWith('/configurations/name/')) return respond({ enabled: false });
    return respond([]);
  });
  return requests;
}

async function selectProduct(page: Page, name = 'Auto MXN') {
  await page.goto(createUrl);
  await page.getByRole('combobox', { name: 'Product Name' }).click();
  await page.getByRole('option', { name: new RegExp(name) }).click();
}

async function completeFinancing(page: Page) {
  const details = page.getByRole('tabpanel', { name: 'Credit Details' });
  await details.getByRole('textbox', { name: 'Quotation amount' }).fill('512500');
  await expect(details.getByText('Select a verified collateral account.')).toBeVisible();
  await expect(details.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

  await page.getByRole('combobox', { name: 'Credit to renew' }).click();
  await page.getByRole('option', { name: /L-091/ }).click();
  await page.getByRole('combobox', { name: 'Liquid collateral accounts' }).click();
  await page.getByRole('option', { name: /S-081/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
}

async function captureStage(page: Page, anchor: Locator, path: string) {
  await anchor.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path, animations: 'disabled' });
}

test.describe('WEB-1555 credit origination wizard with a mocked Savings Plugin', () => {
  test.use({ viewport: { width: 1366, height: 1120 }, storageState: { cookies: [], origins: [] } });

  test('quotes all three stages, reprices charges and keeps execution unavailable', async ({ page }, testInfo) => {
    const requests = await mockBackend(page);
    await selectProduct(page);
    await expect(page.getByText('Andrea Rivera', { exact: true }).last()).toBeVisible();
    await completeFinancing(page);
    const details = page.locator('mifosx-credit-origination-step[stage="details"]');
    await expect(details.getByText('401,160.00 MXN').first()).toBeVisible();
    await expect(details.getByText('400,000.00 MXN').first()).toBeVisible();
    await expect(details.getByText('50,000.00 MXN').last()).toBeVisible();
    expect(requests.financing.at(-1)).toMatchObject({ renewalLoanId: 91, collateralSavingsAccountIds: [81] });
    await captureStage(
      page,
      page.getByRole('tab', { name: 'Credit Details' }),
      testInfo.outputPath('01-credit-details.png')
    );

    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('radio', { name: /Fixed payments/ })).toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Annual interest rate' })).toHaveValue('20.5');
    await page.getByRole('radio', { name: /Decreasing payments/ }).click();
    await expect(page.getByText('Fixed principal per installment')).toBeVisible();
    expect(requests.amortization.at(-1)).toMatchObject({
      amortizationType: 'PD',
      graceMode: 'INTEREST_ONLY',
      annualInterestRate: '20.5',
      principalGracePeriods: 1
    });
    await captureStage(
      page,
      page.getByRole('tab', { name: 'Credit Conditions' }),
      testInfo.outputPath('02-credit-conditions.png')
    );

    await page.getByRole('button', { name: 'Review Charges' }).click();
    await expect(page.getByRole('heading', { name: 'Cost preview' })).toBeVisible();
    await expect(page.getByText('Collected with repayments')).toBeVisible();
    await expect(page.getByText('A required fee accounting mapping is unverified.')).toBeVisible();
    await expect(page.getByText('6,560.00 MXN')).toBeVisible();

    await page.getByRole('combobox', { name: 'Financing treatment' }).click();
    await page.getByRole('option', { name: 'Paid separately' }).click();
    await expect.poll(() => requests.cost.length).toBe(2);
    expect(requests.cost.at(-1)?.financing.fees).toEqual([
      { code: 'OPENING', treatment: 'PAID_SEPARATELY' },
      { code: 'GPS_RENEWAL', treatment: 'PAID_SEPARATELY' }
    ]);
    expect(requests.cost.at(-1)?.financingPreviewHash).toBe(financingPreview(requests.financing.at(-1)).previewHash);
    const charges = page.locator('mifosx-credit-origination-step[stage="charges"]');
    await expect(charges.getByText('1,960.00 MXN').first()).toBeVisible();
    await expect(charges.getByText('Financial execution is unavailable in this quotation wizard.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0);
    expect(requests.nativeWrites).toEqual([]);
    await captureStage(
      page,
      page.getByRole('tab', { name: 'Charges & Costs' }),
      testInfo.outputPath('03-charges-and-costs.png')
    );

    await charges.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('radio', { name: /Decreasing payments/ })).toBeChecked();
    await page
      .locator('mifosx-credit-origination-step[stage="conditions"]')
      .getByRole('button', { name: 'Back', exact: true })
      .click();
    await expect(page.getByRole('textbox', { name: 'Quotation amount' })).toHaveValue('512500');
  });

  test('recalculates after a preview conflict and does not reuse outdated evidence', async ({ page }) => {
    const requests = await mockBackend(page);
    requests.scheduleConflict = true;
    await selectProduct(page);
    await completeFinancing(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(
      page
        .getByRole('tabpanel', { name: 'Credit Conditions' })
        .getByText('The policy or preview evidence changed. Recalculate with current information.')
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review Charges' })).toBeDisabled();
    await page
      .locator('mifosx-credit-origination-step[stage="conditions"]')
      .getByRole('button', { name: 'Recalculate' })
      .click();
    await expect(page.getByRole('textbox', { name: 'Quotation amount' })).toHaveValue('512500');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Review Charges' })).toBeEnabled();
    expect(requests.amortization).toHaveLength(2);
    expect(requests.cost).toHaveLength(0);
  });

  test('shows lost financing evidence in charges and returns directly to details', async ({ page }) => {
    const requests = await mockBackend(page);
    await selectProduct(page);
    await completeFinancing(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Review Charges' }).click();
    await expect(page.getByRole('heading', { name: 'Cost preview' })).toBeVisible();

    requests.collateralUnavailable = true;
    await page.getByRole('combobox', { name: 'Financing treatment' }).click();
    await page.getByRole('option', { name: 'Paid separately' }).click();
    const charges = page.getByRole('tabpanel', { name: 'Charges & Costs' });
    await expect(charges.getByText('Select a verified collateral account.')).toBeVisible();
    expect(requests.cost).toHaveLength(1);

    await charges.getByRole('button', { name: 'Back', exact: true }).click();
    const details = page.getByRole('tabpanel', { name: 'Credit Details' });
    await expect(details.getByRole('textbox', { name: 'Quotation amount' })).toHaveValue('512500');
    await expect(details.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  });

  test('supports keyboard amortization selection on a narrow screen in dark mode', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('mifosXThemeDarkEnabled', 'true'));
    await mockBackend(page);
    await selectProduct(page);
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
    await completeFinancing(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    const fixed = page.getByRole('radio', { name: /Fixed payments/ });
    await fixed.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: /Decreasing payments/ })).toBeChecked();
    await expect(page.getByText('Fixed principal per installment')).toBeVisible();
    const conditions = page.getByRole('tabpanel', { name: 'Credit Conditions' });
    expect(await conditions.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
    await captureStage(page, conditions.getByRole('radiogroup'), testInfo.outputPath('04-dark-mobile-conditions.png'));
  });

  test('shows the native details for a standard product and blocks a denied policy read', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));
    const requests = await mockBackend(page, 403);
    await selectProduct(page, 'Standard term loan');
    await expect(page.getByRole('textbox', { name: 'Submitted on' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'DETAILS' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'TERMS' })).toBeVisible();
    expect(pageErrors).toEqual([]);
    await expect(page.getByRole('textbox', { name: 'Quotation amount' })).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Product Name' }).click();
    await page.getByRole('option', { name: /Auto MXN/ }).click();
    await expect(page.getByText('Permission is required to read or calculate this quotation.')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Submitted on' })).toHaveCount(0);
    expect(requests.financing).toHaveLength(0);
    expect(requests.nativeWrites).toEqual([]);
  });
});
