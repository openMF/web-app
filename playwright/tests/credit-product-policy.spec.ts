/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, expect, test } from '@playwright/test';
import {
  auditEntry,
  configuration,
  creditPolicy,
  publicationReadiness,
  publishedVersion,
  readiness,
  references,
  template,
  versionSummary
} from '../../src/app/products/loan-products/credit-product-policy/credit-product-policy.fixtures';

/**
 * WEB-1555 FE-01, mocked backend: every Fineract and Savings Plugin request is answered here with synthetic data shaped
 * like the plugin's credit product policy records. It proves the UI contract (requests, revisions, gating, read-only
 * and permission handling), not the plugin itself.
 */
const BUSINESS_DATE = '2026-12-11';
const READ = 'READ_CREDIT_PRODUCT_POLICY';
const UPDATE = 'UPDATE_CREDIT_PRODUCT_POLICY';
const PUBLISH = 'PUBLISH_CREDIT_PRODUCT_POLICY';
const policyUrl = '/#/products/loan-products/7/credit-policy?productType=loan';

interface Write {
  method: string;
  path: string;
  body: string;
}

/** Plugin JSON carries decimals as numbers; the fixtures keep them as exact strings. */
function pluginJson(value: unknown): string {
  return JSON.stringify(value).replace(/"(\w+)":"(-?\d+(?:\.\d+)?)"/g, '"$1":$2');
}

async function session(page: Page, permissions: string[]) {
  await page.clock.setFixedTime(new Date(`${BUSINESS_DATE}T12:00:00`));
  await page.addInitScript(
    ({ permissions, businessDate }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          username: 'synthetic-administrator',
          userId: 1,
          officeId: 1,
          officeName: 'Synthetic office',
          roles: [],
          permissions,
          base64EncodedAuthenticationKey: 'c3ludGhldGljOnN5bnRoZXRpYw==',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXTenantIdentifier', 'default');
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
      localStorage.setItem('mifosXServerDate', businessDate);
    },
    { permissions, businessDate: BUSINESS_DATE }
  );
  // CI serves the app with RBAC disabled; these scenarios need permissions enforced.
  await page.route('**/assets/env.js', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\nwindow.env.productionModeEnableRBAC = true;'
    });
  });
}

/** A draft saved before the plugin added these members: they are absent, not null. */
function draftWithoutQuotationFields() {
  const policy: Record<string, any> = creditPolicy();
  delete policy['tirConvention'];
  delete policy['creditLineLimits'];
  delete policy['collateral']['ltvExposureBasis'];
  policy['fees'].forEach((fee: Record<string, unknown>) => delete fee['vatAmountMode']);
  return policy as ReturnType<typeof creditPolicy>;
}

/** A stateful plugin: optimistic revisions, publication and history follow the plugin's contract. */
async function plugin(page: Page, options: { policyStatus?: number; legacyDraft?: boolean } = {}) {
  const draftPolicy = options.legacyDraft ? draftWithoutQuotationFields() : creditPolicy();
  const state = {
    configuration: configuration({ policy: draftPolicy }),
    draftPolicy,
    versions: [versionSummary()],
    audit: [auditEntry()],
    writes: [] as Write[],
    /** A concurrent administrator saves revision 4 before this user's next save. */
    concurrentSave: false
  };
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.split('/api/v1')[1] ?? url.pathname;
    const method = request.method();
    const body = request.postData() ?? '';
    const respond = (value: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: pluginJson(value) });
    const conflict = () =>
      respond(
        {
          httpStatusCode: '409',
          userMessageGlobalisationCode: 'error.msg.credit.product.policy.revision.conflict',
          defaultUserMessage: 'The credit product policy revision changed.',
          errors: []
        },
        409
      );
    if (method !== 'GET') state.writes.push({ method, path, body });
    const policy = /^\/credit-product-policies(\/.*)?$/.exec(path)?.[1];
    if (policy !== undefined && options.policyStatus)
      return respond({ httpStatusCode: String(options.policyStatus), errors: [] }, options.policyStatus);

    const draft = state.configuration;
    if (policy === '/template') return respond(template());
    if (policy === '/7' && method === 'GET') return respond(draft);
    if (policy === '/7' && method === 'PUT') {
      const expected = Number(/"expectedRevision":(\d+)/.exec(body)?.[1]);
      if (state.concurrentSave) {
        state.concurrentSave = false;
        draft.revision += 1;
        state.draftPolicy.displayName = 'Changed by another administrator';
      }
      if (expected !== draft.revision) return conflict();
      const rate = /"defaultAnnualRate":(-?\d+(?:\.\d+)?)/.exec(body)?.[1];
      if (rate) state.draftPolicy.interestRate.defaultAnnualRate = rate;
      draft.revision += 1;
      state.audit.unshift(
        auditEntry({ previousRevision: expected, revision: draft.revision, changedFields: ['interestRate'] })
      );
      return respond(draft);
    }
    if (policy === '/7/validate')
      return respond({
        loanProductId: 7,
        currentRevision: draft.revision,
        policy: draft.policy,
        nativeContext: draft.nativeContext,
        readiness: readiness()
      });
    if (policy === '/7/readiness')
      return respond(
        publicationReadiness({
          revision: draft.revision,
          publishable: draft.latestVersion?.draftRevision !== draft.revision
        })
      );
    if (policy === '/7/publish') {
      const request = JSON.parse(body) as { expectedRevision: number; effectiveFrom: string };
      if (request.expectedRevision !== draft.revision) return conflict();
      const version = publishedVersion({
        draftRevision: draft.revision,
        effectiveFrom: request.effectiveFrom,
        status: 'SCHEDULED',
        policy: structuredClone(state.draftPolicy)
      });
      const summary = versionSummary({
        version: version.version,
        draftRevision: version.draftRevision,
        effectiveFrom: version.effectiveFrom,
        status: 'SCHEDULED',
        policyHash: version.policyHash,
        publishedAtUtc: version.publishedAtUtc
      });
      state.versions.push(summary);
      draft.latestVersion = summary;
      state.audit.unshift(
        auditEntry({
          operation: 'PUBLISH',
          previousRevision: draft.revision,
          revision: draft.revision,
          publishedVersion: 2,
          effectiveFrom: request.effectiveFrom,
          changedFields: []
        })
      );
      return respond(version);
    }
    if (policy === '/7/versions') return respond(state.versions);
    const version = /^\/7\/versions\/(\d+)$/.exec(policy ?? '')?.[1];
    if (version === '1')
      return respond(publishedVersion({ version: 1, status: 'EFFECTIVE', effectiveFrom: '2026-02-01' }));
    if (policy === '/7/effective')
      return respond(publishedVersion({ version: 1, status: 'EFFECTIVE', effectiveFrom: '2026-02-01' }));
    if (policy === '/7/history') return respond(state.audit);

    const catalogs = references();
    if (path === '/charges') return respond(catalogs.charges);
    if (path === '/taxes/group') return respond(catalogs.taxGroups);
    if (path === '/loanproducts') return respond(catalogs.loanProducts);
    if (path === '/savingsproducts') return respond(catalogs.savingsProducts);
    if (path.startsWith('/datatables')) return respond([]);
    if (path === '/notifications') return respond({ totalFilteredRecords: 0, pageItems: [] });
    if (method !== 'GET') return respond({ errors: [] }, 403);
    return respond([]);
  });
  return state;
}

function editor(page: Page) {
  return page.locator('mifosx-credit-product-policy').locator('mifosx-credit-product-policy-form').first();
}

test.describe('Unified credit configuration (WEB-1555) — mocked plugin', () => {
  // The synthetic session is seeded per test; no real login state is needed.
  test.use({ viewport: { width: 1366, height: 900 }, storageState: { cookies: [], origins: [] } });

  test('opens from the loan product tabs and shows the draft with its native product', async ({ page }) => {
    await session(page, [
      READ,
      UPDATE,
      PUBLISH
    ]);
    await plugin(page);
    await page.goto(policyUrl);
    const tab = page.getByTestId('credit-policy-tab');
    await expect(tab).toHaveText('Unified Credit Configuration');
    await expect(tab).toHaveClass(/mdc-tab--active/);
    await expect(page.getByTestId('credit-policy-revision')).toHaveText('3');
    await expect(page.getByTestId('credit-policy-latest-version')).toHaveText(
      'Version 1 · Effective · from 2026-02-01'
    );
    await expect(page.getByTestId('credit-policy-native')).toContainText('Auto MXN (AMX) · #7');
    await expect(editor(page).getByLabel('Annual interest rate')).toHaveValue('20.5');
    // Exact decimals: the 13-digit amount is shown exactly as the plugin sent it.
    await expect(editor(page).getByLabel('Maximum amount')).toHaveValue('9999999999999.99');
    await expect(editor(page).getByTestId('credit-policy-tax-rate')).toHaveText('16.000000%');
  });

  test('edits, validates and saves a draft with the expected revision', async ({ page }) => {
    await session(page, [
      READ,
      UPDATE,
      PUBLISH
    ]);
    const backend = await plugin(page);
    await page.goto(policyUrl);
    await editor(page).getByLabel('Annual interest rate').fill('21.123456');

    await page.getByTestId('credit-policy-validate').click();
    await expect(page.getByTestId('credit-policy-notice')).toHaveText(
      'Validation finished. Nothing was saved; the result below applies to the current form.'
    );
    await expect(page.getByTestId('credit-policy-validation-configuration')).toContainText(
      'No configuration blockers.'
    );
    await expect(page.getByTestId('credit-policy-validation-execution')).toContainText(
      'PF/PD schedule parity not implemented natively'
    );
    await expect(page.getByTestId('credit-policy-publish-blocked')).toHaveText('Save your changes before publishing.');

    await page.getByTestId('credit-policy-save').click();
    await expect(page.getByTestId('credit-policy-notice')).toHaveText('Draft revision 4 saved.');
    await expect(page.getByTestId('credit-policy-revision')).toHaveText('4');
    const [
      validate,
      save
    ] = backend.writes;
    expect(validate.path).toBe('/credit-product-policies/7/validate');
    expect(save).toMatchObject({ method: 'PUT', path: '/credit-product-policies/7' });
    expect(save.body).toContain('"expectedRevision":3');
    expect(save.body).toContain('"defaultAnnualRate":21.123456');
    expect(save.body).toContain('"maximumAmount":9999999999999.99');
    // The PUT replaces the whole policy: editing the rate keeps every field quotations depend on.
    expect(save.body).toContain('"tirConvention":"DATED_ACTUAL_365_FIXED"');
    expect(save.body).toContain('"ltvExposureBasis":"TOTAL_FINANCED_PRINCIPAL"');
    expect(save.body).toContain('"vatAmountMode":"TAX_EXCLUSIVE"');
    expect(save.body).toContain('"creditLineLimits":[{"creditLine":"AUTO","maximumFinancedPrincipal":750000.00}');
    await expect(page.getByTestId('credit-policy-audit')).toContainText('Revision 3 → 4');
  });

  test('sets the TIR convention, credit-line cap, LTV basis and fee VAT mode that quotations need', async ({
    page
  }) => {
    await session(page, [
      READ,
      UPDATE,
      PUBLISH
    ]);
    const backend = await plugin(page, { legacyDraft: true });
    await page.goto(policyUrl);
    const form = editor(page);
    await expect(form.getByTestId('credit-policy-tir-convention-hint')).toHaveText(
      'Without an approved convention, quotations show TIR as awaiting methodology approval.'
    );
    await expect(form.getByText('No credit line limits. The native principal range applies.')).toBeVisible();
    await expect(form.getByText('Without a basis, quotations cannot assess LTV.')).toBeVisible();
    await expect(form.getByText('Required to price this fee and its VAT in quotations.')).toBeVisible();

    await form.getByRole('combobox', { name: 'TIR convention' }).click();
    await page.getByRole('option', { name: 'Dated cash flows, actual/365' }).click();
    await form.getByRole('button', { name: 'Add Credit Line Limit' }).click();
    const limit = form.getByTestId('credit-policy-credit-line-limit-row');
    await limit.getByRole('combobox', { name: 'Credit line' }).click();
    // Only classified credit lines can be capped.
    await expect(page.getByRole('option', { name: 'C.Simple' })).toHaveAttribute('aria-disabled', 'true');
    await page.getByRole('option', { name: 'Auto' }).click();
    await limit.getByLabel('Maximum financed principal').fill('750000.00');
    await form.getByRole('combobox', { name: 'Amount subject to LTV' }).click();
    await page.getByRole('option', { name: 'Total financed principal' }).click();
    const taxableFee = form.getByTestId('credit-policy-fee-row').first();
    await taxableFee.getByRole('combobox', { name: 'VAT in charge amount' }).click();
    await page.getByRole('option', { name: 'VAT is added to the charge amount' }).click();
    await expect(form.getByTestId('credit-policy-fee-row').nth(1)).toContainText('No VAT');

    await page.getByTestId('credit-policy-save').click();
    await expect(page.getByTestId('credit-policy-notice')).toHaveText('Draft revision 4 saved.');
    const save = backend.writes.at(-1);
    expect(save).toMatchObject({ method: 'PUT', path: '/credit-product-policies/7' });
    const policy = JSON.parse(save.body).policy;
    expect(policy.tirConvention).toBe('DATED_ACTUAL_365_FIXED');
    expect(policy.collateral.ltvExposureBasis).toBe('TOTAL_FINANCED_PRINCIPAL');
    expect(policy.fees.map((fee: { vatAmountMode: string | null }) => fee.vatAmountMode)).toEqual([
      'TAX_EXCLUSIVE',
      null
    ]);
    expect(save.body).toContain('"creditLineLimits":[{"creditLine":"AUTO","maximumFinancedPrincipal":750000.00}]');
  });

  test('reports a revision conflict, keeps the edit unsent and reloads the latest revision', async ({ page }) => {
    await session(page, [
      READ,
      UPDATE
    ]);
    const backend = await plugin(page);
    await page.goto(policyUrl);
    await editor(page).getByLabel('Annual interest rate').fill('22');
    backend.concurrentSave = true;
    await page.getByTestId('credit-policy-save').click();
    await expect(page.getByTestId('credit-policy-conflict')).toContainText('nothing was overwritten');
    await expect(page.getByTestId('credit-policy-save')).toBeDisabled();
    expect(backend.draftPolicy.interestRate.defaultAnnualRate).toBe('20.5');
    await page.getByRole('button', { name: 'Reload Latest Revision' }).click();
    await expect(page.getByTestId('credit-policy-revision')).toHaveText('4');
    await expect(page.getByTestId('credit-policy-conflict')).toHaveCount(0);
    await expect(editor(page).getByLabel('Annual interest rate')).toHaveValue('20.5');
  });

  test('publishes the reviewed revision only after confirmation', async ({ page }) => {
    await session(page, [
      READ,
      UPDATE,
      PUBLISH
    ]);
    const backend = await plugin(page);
    await page.goto(policyUrl);
    const publish = page.getByTestId('credit-policy-publish');
    // Readiness of the saved revision is read with the page and can be reviewed again at any time.
    await expect(page.getByTestId('credit-policy-readiness')).toContainText(
      'Publication readiness of draft revision 3'
    );
    await page.getByTestId('credit-policy-readiness-refresh').click();
    await expect(page.getByTestId('credit-policy-readiness-publishable')).toHaveText('Yes');
    await expect(page.getByTestId('credit-policy-readiness-execution')).toContainText(
      'Native charge not collected at disbursement (OPENING)'
    );
    await expect(page.getByTestId('credit-policy-readiness-capabilities')).toContainText('Decreasing payments (PD)');
    await expect(page.getByLabel('Effective from')).toHaveValue(BUSINESS_DATE);
    await page.getByLabel('Effective from').fill('2026-02-01');
    await expect(page.getByTestId('credit-policy-publish-blocked')).toHaveText(
      'Retroactive versions are not allowed; choose the business date or later.'
    );
    await expect(publish).toBeDisabled();
    await page.getByLabel('Effective from').fill('2026-12-15');
    await expect(publish).toBeEnabled();

    await publish.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Publish draft revision 3 as immutable version 2, effective from 2026-12-15');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(backend.writes).toEqual([]);

    await publish.click();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByTestId('credit-policy-notice')).toHaveText(
      'Version 2 published, effective from 2026-12-15 (Scheduled).'
    );
    expect(backend.writes).toEqual([
      {
        method: 'POST',
        path: '/credit-product-policies/7/publish',
        body: '{"expectedRevision":3,"effectiveFrom":"2026-12-15"}'
      }
    ]);
    await expect(page.getByTestId('credit-policy-publish-blocked')).toHaveText(
      'This revision is already published. Save a new revision to publish again.'
    );
    await expect(page.getByTestId('credit-policy-scheduled')).toContainText('1 version(s) scheduled');
    await expect(page.getByTestId('credit-policy-version-2')).toContainText('Scheduled');
  });

  test('shows published versions read-only with their changes and the version in force', async ({ page }) => {
    await session(page, [
      READ,
      UPDATE,
      PUBLISH
    ]);
    await plugin(page);
    await page.goto(policyUrl);
    await expect(page.getByTestId('credit-policy-version-1')).toContainText('From 2026-02-01');
    await page.getByRole('button', { name: 'View Version 1' }).click();
    const detail = page.getByTestId('credit-policy-version-detail');
    await expect(detail).toContainText('Published versions are immutable and shown read-only.');
    await expect(page.getByTestId('credit-policy-version-changes')).toHaveText('First published version.');
    await expect(detail.getByLabel('Annual interest rate')).toBeDisabled();
    await expect(detail.getByRole('button', { name: 'Add Fee' })).toHaveCount(0);
    await detail.getByRole('button', { name: 'Close Version' }).click();
    await expect(detail).toHaveCount(0);

    await page.getByLabel('As of').fill('2026-06-30');
    await page.getByRole('button', { name: 'Check Effective Version' }).click();
    await expect(page.getByTestId('credit-policy-effective-lookup')).toHaveText(
      'Version 1 (from 2026-02-01) is in force on 2026-06-30.'
    );
    await expect(page.getByTestId('credit-policy-audit')).toContainText('Draft updated');
  });

  test('is read-only without update permission and cannot publish without publish permission', async ({ page }) => {
    await session(page, [READ]);
    const backend = await plugin(page);
    await page.goto(policyUrl);
    await expect(page.getByTestId('credit-policy-read-only')).toBeVisible();
    await expect(editor(page).getByLabel('Annual interest rate')).toBeDisabled();
    await expect(page.getByTestId('credit-policy-save')).toHaveCount(0);
    await expect(page.getByTestId('credit-policy-validate')).toHaveCount(0);
    await expect(page.getByTestId('credit-policy-publish')).toHaveCount(0);
    await expect(page.getByTestId('credit-policy-publish-denied')).toHaveText(
      'Publishing requires the PUBLISH_CREDIT_PRODUCT_POLICY permission.'
    );
    expect(backend.writes).toEqual([]);
  });

  test('hides the configuration without read permission and reports a backend denial', async ({ page }) => {
    await session(page, ['READ_LOANPRODUCT']);
    await plugin(page);
    await page.goto(policyUrl);
    await expect(page).toHaveURL(/loan-products\/7\/general\?productType=loan$/);
    await expect(page.locator('a.mat-mdc-tab-link')).toHaveText([
      'General',
      'Asset Owner Settings'
    ]);
    await expect(page.getByTestId('credit-policy-tab')).toHaveCount(0);

    const denied = await page.context().newPage();
    await session(denied, [READ]);
    await plugin(denied, { policyStatus: 403 });
    await denied.goto(policyUrl);
    await expect(denied.getByTestId('credit-policy-state')).toHaveText(
      'You do not have permission to view the unified credit configuration of this product.'
    );
    await expect(denied.getByTestId('credit-policy-save')).toHaveCount(0);
  });
});
