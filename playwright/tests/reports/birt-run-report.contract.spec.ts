/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type { Page, Request, Route } from '@playwright/test';
import { test, expect } from '../../fixtures/test-fixtures';
import { RunReportPage } from '../../pages/reports/run-report.page';

/**
 * Reports · BIRT run screen against stubbed report responses.
 *
 * The e2e Docker stack runs a Fineract without the BIRT plugin, so these
 * specs answer the report endpoints in the browser and keep CI covering
 * the BIRT screen. They check what the screen does with each answer:
 *
 *   - a client report (`DefaultClient` parameter) is PDF only;
 *   - a 400 with an `error.msg.birt.client.*` code is shown on the client
 *     field. The screen supports these codes, but the plugin does not send
 *     them yet: it refuses a wrong client with a 400 or 404 without a code;
 *   - any other failure must not be shown as a client error. That is the 403
 *     of a missing permission, and also the 403 the plugin gives for a wrong
 *     request until MX-727 is fixed.
 *
 * Only responses are replaced; the login is real and nothing is written.
 * `birt-run-report.spec.ts` runs the same screen against a real plugin.
 */

const CLIENT_REPORT = { id: 4310, name: 'E2E_BIRT_CLIENT_REPORT', type: 'BIRT' };
const PLAIN_REPORT = { id: 4311, name: 'E2E_BIRT_PLAIN_REPORT', type: 'BIRT' };

/** Label of the client field: `labels.inputs.Client number`, which is "# client" in English. */
const CLIENT_FIELD = '# client';
const INVALID_CLIENT_MESSAGE = 'Enter a whole client number greater than zero.';
const CLIENT_NOT_FOUND_MESSAGE = 'The client was not found in your office. Check the number entered.';

/** Matches the API paths the run screen reads, on a direct or a proxied backend. */
const REPORT_ENDPOINTS = /\/(?:(?:run)?reports(?:\/[^/?]+)?|configurations)(?:[?/]|$)/;

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,OPTIONS',
  'access-control-allow-headers':
    'authorization,content-type,accept,fineract-platform-tenantid,fineract-platform-tfa-token'
};

/** A one-page PDF that pdf.js can render. */
function syntheticPdf(): Buffer {
  const stream = 'BT /F1 12 Tf 32 120 Td (E2E BIRT fixture) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

/** What `/runreports/<name>` answers in one spec. */
type ReportAnswer =
  { kind: 'pdf' } | { kind: 'html'; body: string } | { kind: 'error'; status: number; code: string; message: string };

/**
 * Stubs the run screen's reads for the two synthetic reports:
 *
 *   - `GET /configurations`              → run-report route resolver
 *   - `GET /runreports/FullParameterList` → the report's parameters
 *   - `GET /reports/:id`                 → BIRT parameter names
 *   - `GET /runreports/:name`            → the report itself
 * @returns The report requests the screen sent, in order.
 */
async function stubBirtBackend(page: Page, answer: ReportAnswer): Promise<Request[]> {
  const reportRequests: Request[] = [];

  await page.route(REPORT_ENDPOINTS, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const url = new URL(request.url());
    const path = decodeURIComponent(url.pathname);
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });

    if (path.endsWith('/configurations')) {
      await json({ globalConfiguration: [] });
      return;
    }
    if (path.endsWith('/runreports/FullParameterList')) {
      const isClientReport = url.searchParams.get('R_reportListing')?.includes(CLIENT_REPORT.name);
      // Row layout: name, variable, label, displayType, formatType, default, selectOne, selectAll, parent.
      await json({
        data: isClientReport ? [{ row: [
                  'DefaultClient',
                  'clientId',
                  'Client',
                  'text',
                  'string',
                  'n/a',
                  null,
                  null,
                  null
                ] }] : []
      });
      return;
    }
    if (path.endsWith(`/reports/${CLIENT_REPORT.id}`)) {
      await json({ reportParameters: [{ parameterName: 'DefaultClient', reportParameterName: 'clientId' }] });
      return;
    }
    if (path.endsWith(`/reports/${PLAIN_REPORT.id}`)) {
      await json({ reportParameters: [] });
      return;
    }
    if (path.endsWith(`/runreports/${CLIENT_REPORT.name}`) || path.endsWith(`/runreports/${PLAIN_REPORT.name}`)) {
      reportRequests.push(request);
      if (answer.kind === 'pdf') {
        await route.fulfill({
          status: 200,
          headers: { ...CORS_HEADERS, 'content-type': 'application/pdf' },
          body: syntheticPdf()
        });
      } else if (answer.kind === 'html') {
        await route.fulfill({
          status: 200,
          headers: { ...CORS_HEADERS, 'content-type': 'text/html; charset=utf-8' },
          body: answer.body
        });
      } else {
        await json(
          {
            httpStatusCode: String(answer.status),
            userMessageGlobalisationCode: answer.code,
            defaultUserMessage: answer.message,
            errors: [{ userMessageGlobalisationCode: answer.code, defaultUserMessage: answer.message }]
          },
          answer.status
        );
      }
      return;
    }
    await route.fallback();
  });

  return reportRequests;
}

async function openReport(page: Page, report: typeof CLIENT_REPORT): Promise<RunReportPage> {
  const runReport = new RunReportPage(page, report);
  await runReport.navigate();
  return runReport;
}

test.describe('Reports · BIRT run screen (stubbed plugin)', () => {
  test('a client report offers PDF only, already selected', async ({ page }) => {
    await stubBirtBackend(page, { kind: 'pdf' });
    const runReport = await openReport(page, CLIENT_REPORT);

    await expect(runReport.outputTypeTiles).toHaveCount(1);
    await expect(runReport.outputTypeTile('PDF')).toHaveClass(/active/);
    await expect(runReport.parameterField(CLIENT_FIELD)).toBeVisible();
    // The client number is the only thing left to fill in.
    await expect(runReport.runReportButton).toBeDisabled();
  });

  for (const value of [
    'abc',
    '0',
    '-5',
    '1.5'
  ]) {
    test(`rejects the client number "${value}" before anything is sent [PRM-07]`, async ({ page }) => {
      const requests = await stubBirtBackend(page, { kind: 'pdf' });
      const runReport = await openReport(page, CLIENT_REPORT);

      await runReport.fillParameter(CLIENT_FIELD, value);

      await expect(runReport.parameterError(CLIENT_FIELD)).toContainText(INVALID_CLIENT_MESSAGE);
      await expect(runReport.runReportButton).toBeDisabled();
      expect(requests).toHaveLength(0);
    });
  }

  test('sends the client number as R_clientId with output-type PDF and shows the PDF', async ({ page }) => {
    const requests = await stubBirtBackend(page, { kind: 'pdf' });
    const runReport = await openReport(page, CLIENT_REPORT);

    await runReport.fillParameter(CLIENT_FIELD, '42');
    await runReport.runReport();

    await expect(runReport.birtPdfPreview).toBeVisible();
    await expect(runReport.birtPdfDownloadLink).toHaveAttribute('download', `${CLIENT_REPORT.name}.pdf`);
    expect(requests).toHaveLength(1);
    const query = new URL(requests[0].url()).searchParams;
    expect(query.get('R_clientId')).toBe('42');
    expect(query.get('output-type')).toBe('PDF');
    expect(query.get('tenantIdentifier')).toBeTruthy();
  });

  test('shows a client the plugin cannot find on the client field', async ({ page }) => {
    await stubBirtBackend(page, {
      kind: 'error',
      status: 400,
      code: 'error.msg.birt.client.not.found',
      message: 'Client not found'
    });
    const runReport = await openReport(page, CLIENT_REPORT);

    await runReport.fillParameter(CLIENT_FIELD, '999999');
    await runReport.runReport();

    // The form comes back with the number still in it and the reason on the field.
    await expect(runReport.parameterError(CLIENT_FIELD)).toContainText(CLIENT_NOT_FOUND_MESSAGE);
    await expect(runReport.parameterField(CLIENT_FIELD).locator('input')).toHaveValue('999999');
    await expect(runReport.birtPdfPreview).toHaveCount(0);
  });

  test('does not call a refused request an invalid client [SEC-04]', async ({ page }) => {
    await stubBirtBackend(page, {
      kind: 'error',
      status: 403,
      code: 'error.msg.not.authorized.to.read.report',
      message: 'User has no authority to read the report'
    });
    const runReport = await openReport(page, CLIENT_REPORT);

    await runReport.fillParameter(CLIENT_FIELD, '42');
    await runReport.runReport();

    await expect(runReport.runReportButton).toBeVisible();
    await expect(runReport.parameterError(CLIENT_FIELD)).toHaveCount(0);
    await expect(runReport.birtPdfPreview).toHaveCount(0);
  });

  test('a report without a client parameter offers every output type', async ({ page }) => {
    await stubBirtBackend(page, { kind: 'pdf' });
    const runReport = await openReport(page, PLAIN_REPORT);

    for (const outputType of [
      'PDF',
      'HTML',
      'XLS',
      'XLSX',
      'CSV',
      'XML'
    ]) {
      await expect(runReport.outputTypeTile(outputType)).toBeVisible();
    }
    await expect(runReport.runReportButton).toBeDisabled();
  });

  test('keeps the scripts of HTML output away from the application', async ({ page }) => {
    const marker = 'BIRT_XSS_EXECUTED';
    await stubBirtBackend(page, {
      kind: 'html',
      body: `<!doctype html><html><body><p>BIRT output</p><script>
        document.body.setAttribute('data-payload', 'executed');
        parent.document.title = '${marker}';
      </script></body></html>`
    });
    const runReport = await openReport(page, PLAIN_REPORT);

    await runReport.selectOutputType('HTML');
    await runReport.runReport();
    await runReport.waitForBirtOutput();

    await expect(runReport.birtOutput.locator('body')).toHaveAttribute('data-payload', 'executed');
    await expect(runReport.birtFrame).toHaveAttribute('sandbox', 'allow-scripts');
    await expect(page).not.toHaveTitle(marker);
  });
});
