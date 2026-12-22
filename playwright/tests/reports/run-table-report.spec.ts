/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/test-fixtures';
import type { FineractApiClient } from '../../fixtures/fineract-api';
import { createActiveTestClient } from '../../factories';
import { RunReportPage } from '../../pages/reports/run-report.page';

/**
 * Running a Table report: the parameters form, the results table and the
 * spreadsheet export.
 *
 * `Client Listing` is installed in every tenant and takes one parameter,
 * the office. A client is created first, so the office has at least one
 * row on a fresh tenant too.
 *
 * Not shared with openMF/mifos-x-web-app-react yet: its run screen does
 * not show results (see its `tests/reports/known-defects-reports.spec.ts`).
 */

const REPORT_NAME = 'Client Listing';
const OFFICE_PARAMETER = 'Office';

test.describe('Reports · run a Table report', () => {
  async function openClientListing(
    page: Page,
    fineractApi: FineractApiClient
  ): Promise<{ runReport: RunReportPage; officeName: string }> {
    const report = (await fineractApi.getReports()).find((candidate) => candidate.reportName === REPORT_NAME);
    if (!report) {
      throw new Error(`the tenant has no report named ${REPORT_NAME}`);
    }
    const officeId = await fineractApi.getFirstOfficeId();
    const office = (await fineractApi.getOffices()).find((candidate) => candidate.id === officeId);
    if (!office?.name) {
      throw new Error(`office ${officeId} has no name`);
    }

    const runReport = new RunReportPage(page, { name: report.reportName, type: report.reportType, id: report.id });
    await runReport.navigate();
    return { runReport, officeName: office.name };
  }

  test('keeps Run Report disabled until the required office is chosen', async ({ page, fineractApi }) => {
    const { runReport, officeName } = await openClientListing(page, fineractApi);

    await expect(runReport.runReportButton).toBeDisabled();
    // A Table report has no output type: its results are always a table.
    await expect(runReport.outputTypeTiles).toHaveCount(0);

    await runReport.selectParameter(OFFICE_PARAMETER, officeName);
    await expect(runReport.runReportButton).toBeEnabled();
  });

  test('runs the report and shows the rows of the chosen office @smoke', async ({
    page,
    fineractApi,
    apiSetup,
    cleanupGuard
  }) => {
    await createActiveTestClient(apiSetup, cleanupGuard);
    const { runReport, officeName } = await openClientListing(page, fineractApi);

    await runReport.selectParameter(OFFICE_PARAMETER, officeName);
    await runReport.runReport();

    await expect(runReport.resultsTable).toBeVisible();
    await expect(runReport.resultRows.first()).toBeVisible();
    // The first column of Client Listing is the office of the client.
    const offices = await runReport.resultRows.locator('td:first-child').allInnerTexts();
    expect(offices.length).toBeGreaterThan(0);
    for (const office of offices) {
      expect(office.trim()).toBe(officeName);
    }
  });

  test('Run and Download Report saves the rows as an Excel file', async ({
    page,
    fineractApi,
    apiSetup,
    cleanupGuard
  }) => {
    await createActiveTestClient(apiSetup, cleanupGuard);
    const { runReport, officeName } = await openClientListing(page, fineractApi);

    await runReport.selectParameter(OFFICE_PARAMETER, officeName);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /Run and Download Report/ }).click();

    expect((await download).suggestedFilename()).toBe(`${REPORT_NAME}.xlsx`);
  });
});
