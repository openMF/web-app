/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, test } from '@playwright/test';
import { parseInvestmentJson } from '../../src/app/products/investment-products/investment-json';
import {
  AccountingAssessment,
  CancellationPreview,
  NonRenewalAssessment,
  ReconciliationReport,
  TaxAssessment
} from '../../src/app/products/investment-products/investment-management/investment-servicing.models';

const root = '/fineract-provider/api/v1';
const clientId = Number(process.env.INVESTMENT_MANAGEMENT_CLIENT_ID);
const applicationId = process.env.INVESTMENT_MANAGEMENT_APPLICATION_ID ?? '';
const exactDate = /^\d{4}-\d{2}-\d{2}$/;

test('Reads BE-09 and BE-10 through the live plugin without financial commands', async ({ request, baseURL }) => {
  test.skip(
    process.env.INVESTMENT_SERVICING_LIVE !== '1' ||
      !clientId ||
      !/^[0-9a-f-]{36}$/.test(applicationId) ||
      !process.env.E2E_USERNAME ||
      !process.env.E2E_PASSWORD ||
      !exactDate.test(process.env.INVESTMENT_TAX_FROM ?? '') ||
      !exactDate.test(process.env.INVESTMENT_TAX_THROUGH ?? ''),
    'Requires the BE-09/10 local proxy, scoped credentials, verified client/application IDs and a diagnostic date range.'
  );
  expect([
    'localhost',
    '127.0.0.1'
  ]).toContain(new URL(baseURL!).hostname);
  const tenant = process.env.INVESTMENT_LIVE_TENANT ?? 'default';
  const tenantHeader = { 'Fineract-Platform-TenantId': tenant };
  const login = await request.post(root + '/authentication', {
    headers: tenantHeader,
    data: { username: process.env.E2E_USERNAME, password: process.env.E2E_PASSWORD }
  });
  expect(login.status()).toBe(200);
  const credentials = await login.json();
  const headers = { ...tenantHeader, Authorization: 'Basic ' + credentials.base64EncodedAuthenticationKey };
  const path = root + '/investment-applications/' + applicationId;
  const get = async <T>(suffix = '', params?: Record<string, string>): Promise<T> => {
    const response = await request.get(path + suffix, { headers, params });
    expect(response.status(), suffix).toBe(200);
    return parseInvestmentJson<T>(await response.text());
  };
  const application = await get<{ applicationId: string; request: { clientId: number } }>();
  expect(application.applicationId).toBe(applicationId);
  expect(application.request.clientId).toBe(clientId);
  const [
    preview,
    renewal,
    report,
    accounting,
    tax
  ] = await Promise.all([
    get<CancellationPreview>('/cancellation/preview'),
    get<NonRenewalAssessment>('/cancellation/non-renewal'),
    get<ReconciliationReport>('/reconciliation'),
    get<AccountingAssessment>('/accounting'),
    get<TaxAssessment>('/tax', { from: process.env.INVESTMENT_TAX_FROM!, through: process.env.INVESTMENT_TAX_THROUGH! })
  ]);
  for (const assessment of [
    preview,
    renewal,
    report,
    accounting,
    tax
  ]) {
    expect(assessment.applicationId).toBe(applicationId);
    expect(Array.isArray(assessment.blockers)).toBe(true);
  }
  for (const value of [
    preview.currentCyclePrincipal,
    preview.interestPenalty,
    preview.estimatedNetSettlement
  ]) {
    if (value != null) expect(typeof value).toBe('string');
  }
  const audit = await get<{ applicationId: string; tenant: string; subject: string }[]>('/cancellation/history', {
    nonRenewal: 'false',
    after: '0',
    limit: '20'
  });
  expect(Array.isArray(audit)).toBe(true);
  for (const observation of audit) {
    expect(observation).toMatchObject({ applicationId, tenant, subject: 'EARLY_CANCELLATION' });
  }
});
