/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Reports: a Table report runs against the backend, shows its rows and
 * exports them as a CSV file.
 *
 * The report is "Client Listing", a stock Fineract report with one
 * parameter, the office. The test creates its own office with one
 * client, so the result is exactly one row whatever else is in the
 * database. Fineract has no delete for offices, so the office stays.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import fs from 'fs';

import { test, expect } from '../../fixtures/test-fixtures';
import { createActiveTestClient } from '../../factories/client.factory';
import { generateE2EName } from '../../utils/naming';
import { ReportsCatalogPage } from '../../pages/reports/reports-catalog.page';
import { RunReportPage } from '../../pages/reports/run-report.page';

const REPORT_NAME = 'Client Listing';

test.describe('Reports · Table report', () => {
  test('runs a Table report and exports it as CSV @smoke', async ({ page, fineractApi, apiSetup, cleanupGuard }) => {
    const report = (await fineractApi.getReports()).find((candidate) => candidate.reportName === REPORT_NAME);
    expect(report, `the stock report ${REPORT_NAME}`).toBeDefined();
    expect(report.reportType).toBe('Table');

    const headOffice = (await fineractApi.getOffices()).find((office) => office.parentId === undefined);
    const officeName = generateE2EName('office');
    const office = await fineractApi.createOffice({
      name: officeName,
      parentId: headOffice.id,
      openingDate: '01 January 2020',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    const client = await createActiveTestClient(apiSetup, cleanupGuard, { officeId: office.resourceId });

    const catalogPage = new ReportsCatalogPage(page);
    const runPage = new RunReportPage(page, { name: REPORT_NAME, type: report.reportType, id: report.id });

    await catalogPage.navigate();
    await catalogPage.openReport(REPORT_NAME);
    await runPage.waitForLoad();
    await runPage.selectParameter('Office', officeName);
    await runPage.runReport();

    // One client in the office, one row in the result.
    await expect(runPage.resultRows).toHaveCount(1);
    await expect(runPage.resultRow(client.displayName)).toContainText(officeName);

    const download = await runPage.exportCsv('client-listing.csv');
    expect(download.suggestedFilename()).toBe('client-listing.csv');

    const lines = fs
      .readFileSync(await download.path(), 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '');
    expect(lines, 'a header line and one data line').toHaveLength(2);
    expect(lines[0]).toContain('Client Account No.');
    expect(lines[1]).toContain(client.displayName);
    expect(lines[1]).toContain(officeName);
  });
});
