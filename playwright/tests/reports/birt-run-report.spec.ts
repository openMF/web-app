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
import { ReportsCatalogPage } from '../../pages/reports/reports-catalog.page';
import { RunReportPage } from '../../pages/reports/run-report.page';

/**
 * Running a BIRT report against a Fineract with the reporting plugin
 * (openMF/mifos-reporting-plugin).
 *
 * The plugin registers `Integration_Test_Report`, a report with no
 * parameters whose every output holds the text below, and
 * `Active_Loans_Details`, which needs an office. The e2e Docker stack runs
 * a plain Fineract without the plugin, so this spec is excluded from the
 * default configuration and runs only through `playwright.birt.config.ts`
 * (`npm run playwright:birt`). In CI the BIRT screen is covered by
 * `birt-run-report.contract.spec.ts`, which stubs the report responses.
 *
 * The spec does not skip: a Fineract without the plugin fails the run,
 * with the reason. Since MX-731 the plugin registers
 * `Integration_Test_Report` only when it is started with
 * `MIFOS_BIRT_LIQUIBASE_CONTEXTS=test`.
 *
 * The test IDs in brackets are those of the plugin's test plan
 * (mifos-reporting-plugin#567), so a failure here can be matched with
 * the backend test of the same case.
 */

const STATIC_REPORT = 'Integration_Test_Report';
const STATIC_REPORT_TEXT = 'Integration Test Successful';
const LOANS_REPORT = 'Active_Loans_Details';

/** Every output type the run screen offers for a BIRT report without a client parameter. */
const BIRT_OUTPUT_TYPES = [
  'PDF',
  'HTML',
  'XLS',
  'XLSX',
  'CSV',
  'XML'
];

/** Finds a BIRT report by name, and fails when this Fineract does not have it. */
async function requireBirtReport(fineractApi: FineractApiClient, name: string): Promise<any> {
  const birtReports = (await fineractApi.getReports()).filter((candidate) => candidate.reportType === 'BIRT');
  const report = birtReports.find((candidate) => candidate.reportName === name);
  if (!report && birtReports.length === 0) {
    throw new Error('This Fineract has no BIRT reports: the BIRT plugin is not installed');
  }
  if (!report) {
    const hint = name === STATIC_REPORT ? '. Start the plugin with MIFOS_BIRT_LIQUIBASE_CONTEXTS=test (MX-731)' : '';
    throw new Error(`The BIRT plugin is installed, but ${name} is not registered${hint}`);
  }
  return report;
}

async function openBirtReport(page: Page, report: any): Promise<RunReportPage> {
  const runReport = new RunReportPage(page, { name: report.reportName, type: report.reportType, id: report.id });
  await runReport.navigate();
  return runReport;
}

// Tagged @birt: these tests need a Fineract with the BIRT plugin.
test.describe('Reports · run a BIRT report', { tag: '@birt' }, () => {
  let staticReport: any;

  test.beforeEach(async ({ fineractApi }) => {
    staticReport = await requireBirtReport(fineractApi, STATIC_REPORT);
  });

  test('the catalogue lists the BIRT reports under their own engine @smoke', async ({ page }) => {
    const catalog = new ReportsCatalogPage(page);

    await catalog.navigate();
    await catalog.filterByEngine('BIRT');

    await expect(catalog.reportRow(STATIC_REPORT)).toBeVisible();
    // The row labels the engine with its translated name, which ends in
    // "Eclipse BIRT" in English.
    for (const engine of await catalog.visibleReportEngines()) {
      expect(engine.toUpperCase()).toContain('BIRT');
    }
  });

  test('offers every output type and keeps Run Report disabled until one is chosen', async ({ page }) => {
    const runReport = await openBirtReport(page, staticReport);

    await expect(runReport.heading).toContainText(STATIC_REPORT);
    await expect(runReport.heading).toContainText('BIRT');
    for (const outputType of BIRT_OUTPUT_TYPES) {
      await expect(runReport.outputTypeTile(outputType)).toBeVisible();
    }
    await expect(runReport.runReportButton).toBeDisabled();

    await runReport.selectOutputType('HTML');
    await expect(runReport.runReportButton).toBeEnabled();
  });

  test('shows HTML output in a sandboxed frame [FMT-02] @smoke', async ({ page }) => {
    const runReport = await openBirtReport(page, staticReport);

    await runReport.selectOutputType('HTML');
    await runReport.runReport();
    await runReport.waitForBirtOutput();

    await expect(runReport.birtOutput.locator('body')).toContainText(STATIC_REPORT_TEXT);
    // The report's scripts run on an opaque origin and cannot reach the application.
    await expect(runReport.birtFrame).toHaveAttribute('sandbox', 'allow-scripts');
    await expect(runReport.birtFrame).not.toHaveAttribute('src', /.+/);
  });

  test('previews PDF output and offers it as a download [FMT-01] @smoke', async ({ page }) => {
    const runReport = await openBirtReport(page, staticReport);

    await runReport.selectOutputType('PDF');
    await runReport.runReport();

    await expect(runReport.birtPdfPreview).toBeVisible();
    await expect(runReport.birtPdfDownloadLink).toHaveAttribute('download', `${STATIC_REPORT}.pdf`);

    const download = page.waitForEvent('download');
    await runReport.birtPdfDownloadLink.click();
    const file = await (await download).createReadStream();
    const head = await new Promise<string>((resolve, reject) => {
      file.once('data', (chunk) => resolve(chunk.toString('latin1', 0, 5)));
      file.once('error', reject);
    });
    expect(head).toBe('%PDF-');
  });

  for (const { outputType, testCase } of [
    { outputType: 'CSV', testCase: 'FMT-04' },
    { outputType: 'XLS', testCase: 'FMT-05' },
    { outputType: 'XLSX', testCase: 'FMT-06' }
  ]) {
    test(`offers ${outputType} output as a download instead of a preview [${testCase}]`, async ({ page }) => {
      const runReport = await openBirtReport(page, staticReport);

      await runReport.selectOutputType(outputType);
      await runReport.runReport();

      await expect(runReport.birtDownloadLink).toBeVisible();
      await expect(runReport.birtDownloadLink).toHaveAttribute(
        'download',
        `${STATIC_REPORT}.${outputType.toLowerCase()}`
      );
      await expect(runReport.birtFrame).toHaveCount(0);

      const download = page.waitForEvent('download');
      await runReport.birtDownloadLink.click();
      expect((await download).suggestedFilename()).toBe(`${STATIC_REPORT}.${outputType.toLowerCase()}`);
    });
  }

  // The text is a fixed label of the report design, not data. It shows that the
  // browser saved the report and not an empty file or an error. Report data is
  // checked by the plugin's own tests.
  test('the CSV download is the report, not an empty file or an error [FMT-04]', async ({ page }) => {
    const runReport = await openBirtReport(page, staticReport);

    await runReport.selectOutputType('CSV');
    await runReport.runReport();

    const download = page.waitForEvent('download');
    await runReport.birtDownloadLink.click();
    const path = await (await download).path();
    const { readFile } = await import('node:fs/promises');
    expect(await readFile(path, 'utf8')).toContain(STATIC_REPORT_TEXT);
  });

  // Known defect MX-725: XML is offered, but the plugin has no XML emitter and
  // answers 500. When it is fixed this test passes and Playwright reports that
  // as a failure: then remove the test.fail call and the tag.
  test('offers XML output as a download [FMT-07]', { tag: '@known-defect' }, async ({ page }) => {
    const runReport = await openBirtReport(page, staticReport);

    await runReport.selectOutputType('XML');
    await runReport.runReport();

    // Marked here and not at the top, so that a failure of the steps above is
    // not taken for the defect.
    test.fail(true, 'MX-725: the plugin answers output-type=XML with 500.');
    await expect(runReport.birtDownloadLink).toBeVisible({ timeout: 15000 });
  });

  test('a report with parameters runs only once they are chosen [PRM-06]', async ({ page, fineractApi }) => {
    const loansReport = await requireBirtReport(fineractApi, LOANS_REPORT);
    const runReport = await openBirtReport(page, loansReport);

    await runReport.selectOutputType('CSV');
    // The office has no default, so the form is still invalid.
    await expect(runReport.runReportButton).toBeDisabled();

    const officeId = await fineractApi.getFirstOfficeId();
    const office = (await fineractApi.getOffices()).find((candidate) => candidate.id === officeId);
    await runReport.selectParameter('Office', office.name);
    // Currency, fund and loan purpose are required as well.
    await expect(runReport.runReportButton).toBeDisabled();
    await runReport.selectFirstOptionOfEmptyParameters();
    await expect(runReport.runReportButton).toBeEnabled();

    await runReport.runReport();
    await expect(runReport.birtDownloadLink).toBeVisible();
    await expect(runReport.birtDownloadLink).toHaveAttribute('download', `${LOANS_REPORT}.csv`);
  });
});
