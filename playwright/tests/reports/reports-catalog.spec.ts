/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { ReportsCatalogPage } from '../../pages/reports/reports-catalog.page';
import { RunReportPage } from '../../pages/reports/run-report.page';

/**
 * Reports catalogue: the list every report is run from.
 *
 * The specs use the Table reports Fineract installs in every tenant, so
 * they need no test data and leave none behind.
 *
 * This file is the same in openMF/web-app and openMF/mifos-x-web-app-react.
 * Change it in both.
 */

/** A Table report every tenant has. */
const TABLE_REPORT = 'Client Listing';

/** A second report every tenant has, which a search for TABLE_REPORT must hide. */
const OTHER_REPORT = 'Active Loans - Summary';

test.describe('Reports catalogue', () => {
  test('lists the reports of the tenant @smoke', async ({ page, fineractApi }) => {
    const reports = await fineractApi.getReports();
    const catalog = new ReportsCatalogPage(page);

    await catalog.navigate();

    // The catalogue pages its rows, so a report is looked up by search,
    // not by scrolling a page that may not hold it.
    await catalog.search(TABLE_REPORT);
    await expect(catalog.reportRow(TABLE_REPORT)).toBeVisible();
    await expect(catalog.engineChip('Table')).toContainText(
      String(reports.filter((report) => report.reportType === 'Table').length)
    );
  });

  test('opens the run screen of a report from the catalogue @smoke', async ({ page, fineractApi }) => {
    const report = (await fineractApi.getReports()).find((candidate) => candidate.reportName === TABLE_REPORT);
    if (!report) {
      throw new Error(`the tenant has no report named ${TABLE_REPORT}`);
    }
    const catalog = new ReportsCatalogPage(page);
    const runReport = new RunReportPage(page, { name: report.reportName, type: report.reportType, id: report.id });

    await catalog.navigate();
    await catalog.search(TABLE_REPORT);
    await catalog.openReport(TABLE_REPORT);

    await runReport.waitForLoad();
    await expect(runReport.heading).toContainText(TABLE_REPORT);
    await expect(runReport.runReportButton).toBeVisible();
  });

  test('search keeps only the reports whose name matches', async ({ page }) => {
    const catalog = new ReportsCatalogPage(page);

    await catalog.navigate();
    await catalog.search(TABLE_REPORT);

    await expect(catalog.reportRow(TABLE_REPORT)).toBeVisible();
    await expect(catalog.reportRow(OTHER_REPORT)).toHaveCount(0);
    for (const name of await catalog.visibleReportNames()) {
      expect(name.toLowerCase()).toContain(TABLE_REPORT.toLowerCase());
    }
  });

  test('a search that matches nothing shows the empty state', async ({ page }) => {
    const catalog = new ReportsCatalogPage(page);

    await catalog.navigate();
    await catalog.search(`no-such-report-${Date.now()}`);

    await expect(catalog.reportRows).toHaveCount(0);
    await expect(catalog.emptyState).toBeVisible();
  });

  test('the engine filter keeps only the reports of that engine', async ({ page }) => {
    const catalog = new ReportsCatalogPage(page);

    await catalog.navigate();
    await catalog.filterByEngine('SMS');

    const engines = await catalog.visibleReportEngines();
    expect(engines.length).toBeGreaterThan(0);
    for (const engine of engines) {
      expect(engine.toUpperCase()).toBe('SMS');
    }
    await expect(catalog.reportRow(TABLE_REPORT)).toHaveCount(0);
  });
});
