/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, test, type Page } from '@playwright/test';
import { Workbook } from 'exceljs';
import { readFile } from 'node:fs/promises';

const currency = { code: 'MXN', decimalPlaces: 2 };
const firstInstallment = {
  period: 1,
  fromDate: [
    2026,
    12,
    1
  ],
  dueDate: [
    2026,
    12,
    31
  ],
  daysInPeriod: 30,
  principalLoanBalanceOutstanding: 625,
  principalDue: 625,
  interestOriginalDue: 125,
  feeChargesDue: 58,
  penaltyChargesDue: 20,
  totalDueForPeriod: 828,
  totalPaidForPeriod: 50,
  totalPaidInAdvanceForPeriod: 50,
  totalPaidLateForPeriod: 0,
  totalWaivedForPeriod: 10,
  totalOutstandingForPeriod: 768
};
const schedule = {
  currency,
  totalPrincipalExpected: 1250,
  totalInterestCharged: 125,
  totalFeeChargesCharged: 58,
  totalPenaltyChargesCharged: 20,
  totalRepaymentExpected: 1453,
  totalRepayment: 675,
  totalPaidInAdvance: 50,
  totalPaidLate: 625,
  totalWaived: 10,
  totalOutstanding: 768,
  periods: [
    { dueDate: [
        2026,
        12,
        1
      ], principalDisbursed: 1250, principalLoanBalanceOutstanding: 1250 },
    firstInstallment,
    {
      period: 2,
      fromDate: [
        2026,
        10,
        15
      ],
      dueDate: [
        2026,
        11,
        15
      ],
      obligationsMetOnDate: [
        2026,
        11,
        18
      ],
      daysInPeriod: 31,
      complete: true,
      principalDue: 625,
      interestOriginalDue: 0,
      feeChargesDue: 0,
      penaltyChargesDue: 0,
      totalPaidForPeriod: 625,
      totalPaidLateForPeriod: 625,
      totalDueForPeriod: 625,
      totalOutstandingForPeriod: 0
    }
  ]
};

const projection = {
  ...schedule,
  totalPrincipalExpected: 625,
  totalFeeChargesCharged: 58,
  totalPenaltyChargesCharged: 0,
  totalRepaymentExpected: 808,
  totalOutstanding: 808,
  totalRepayment: 0,
  totalWaived: 0,
  totalPaidInAdvance: 0,
  totalPaidLate: 0,
  periods: [
    {
      ...firstInstallment,
      penaltyChargesDue: 0,
      totalDueForPeriod: 808,
      totalOutstandingForPeriod: 808,
      totalPaidForPeriod: 0,
      totalPaidInAdvanceForPeriod: 0,
      totalWaivedForPeriod: 0
    }
  ]
};
const recorded = (amount: number, vat: number) => ({ status: 'RECORDED', amount, vat });
const notApplicable = { status: 'NOT_APPLICABLE', amount: null, vat: null };
const vatTotals = {
  ordinaryInterest: { status: 'PROJECTED', amount: 125, vat: 20 },
  fees: recorded(50, 8),
  lateInterest: recorded(10, 2),
  otherPenalties: recorded(8, 0),
  outsideInstallments: notApplicable
};
const vatPeriods = [
  {
    installment: 2,
    fromDate: '2026-10-15',
    dueDate: '2026-11-15',
    completed: true,
    obligationsMetOnDate: '2026-11-18',
    principal: 625,
    nativeTotalDue: 625,
    ordinaryInterest: { status: 'PROJECTED', amount: 0, vat: 0, vatRate: 16 },
    fees: recorded(0, 0),
    lateInterest: notApplicable,
    otherPenalties: notApplicable
  },
  {
    installment: 1,
    fromDate: '2026-12-01',
    dueDate: '2026-12-31',
    completed: false,
    principal: 625,
    nativeTotalDue: 828,
    ordinaryInterest: { status: 'PROJECTED', amount: 125, vat: 20, vatRate: 16 },
    fees: recorded(50, 8),
    lateInterest: recorded(10, 2),
    otherPenalties: recorded(8, 0)
  }
];

async function mockLoanAccounts(page: Page, dark = false, language = 'en') {
  await page.addInitScript(
    ({ dark, language }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-test-key',
          permissions: ['ALL_FUNCTIONS'],
          roles: [],
          userId: 1,
          username: 'Synthetic tester',
          officeId: 1
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem(
        'mifosXLanguage',
        JSON.stringify({ name: language === 'en' ? 'English' : 'Español', code: language })
      );
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark));
      localStorage.setItem('mifosXServerBusinessDateEnabled', 'true');
      localStorage.setItem('mifosXServerDate', '2026-12-21');
    },
    { dark, language }
  );
  const requests: string[] = [];
  await page.route('**/fineract-provider/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    requests.push(pathname);
    const vatId = pathname.match(/\/loans\/(159[1-5])\/repayment-schedule\/vat-breakdown$/)?.[1];
    if (vatId === '1592') return route.fulfill({ status: 404, json: {} });
    if (vatId === '1594') return route.fulfill({ status: 403, json: {} });
    if (vatId === '1595') {
      return route.fulfill({
        json: {
          loanId: 1595,
          currencyCode: 'MXN',
          currencyDigits: 2,
          dataAvailability: 'COMPLETE',
          periods: [
            { ...vatPeriods[1], nativeTotalDue: 808, lateInterest: notApplicable, otherPenalties: notApplicable }
          ],
          totals: {
            ...vatTotals,
            lateInterest: notApplicable,
            otherPenalties: notApplicable,
            nativeTotalDue: 808,
            totalDueWithProjectedVat: 828
          }
        }
      });
    }
    if (vatId) {
      const periods =
        vatId === '1593'
          ? Array.from({ length: 100 }, (_, index) => ({ ...vatPeriods[1], installment: index + 1 }))
          : vatPeriods;
      return route.fulfill({
        json: {
          loanId: Number(vatId),
          currencyCode: 'MXN',
          currencyDigits: 2,
          dataAvailability: 'COMPLETE',
          periods,
          totals: vatTotals
        }
      });
    }
    const loanId = pathname.match(/\/loans\/(159[1-5])$/)?.[1];
    if (loanId) {
      const projected = loanId === '1592' || loanId === '1595';
      const status = projected
        ? { id: 100, value: 'Pending Approval', pendingApproval: true }
        : { id: 300, value: 'Active', active: true };
      const repaymentSchedule =
        loanId === '1593'
          ? {
              ...schedule,
              periods: Array.from({ length: 100 }, (_, index) => ({ ...firstInstallment, period: index + 1 }))
            }
          : loanId === '1592'
            ? {
                ...projection,
                totalInterestCharged: 0,
                totalFeeChargesCharged: 0,
                totalRepaymentExpected: 625,
                totalOutstanding: 625,
                periods: [
                  {
                    ...projection.periods[0],
                    interestOriginalDue: 0,
                    feeChargesDue: 0,
                    totalDueForPeriod: 625,
                    totalOutstandingForPeriod: 625
                  }
                ]
              }
            : projected
              ? projection
              : schedule;
      return route.fulfill({
        json: {
          id: Number(loanId),
          accountNo: `TEST-${loanId}`,
          loanProductId: 1,
          loanProductName: 'Synthetic term loan',
          clientId: 1,
          clientName: 'Synthetic borrower',
          status,
          currency,
          summary: { totalOutstanding: 768, totalOverdue: 0 },
          timeline: {},
          transactions: [],
          repaymentSchedule
        }
      });
    }
    if (pathname.includes('/configurations')) return route.fulfill({ json: { enabled: true } });
    if (pathname.includes('/businessdate/'))
      return route.fulfill({ json: [{ type: { value: 'BUSINESS_DATE' }, date: [
              2026,
              12,
              21
            ] }] });
    if (pathname.includes('/actuator/')) return route.fulfill({ json: { status: 'UP' } });
    if (pathname.endsWith('/notifications')) return route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    return route.fulfill({ json: [] });
  });
  return requests;
}

test('uses authoritative VAT by installment while keeping native amounts on desktop', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const requests = await mockLoanAccounts(page);
  await page.goto('/#/loans/1591/repayment-schedule');
  const table = page.locator('#repaymentSchedule');
  await expect(table.getByRole('columnheader', { name: /· VAT$/ })).toHaveCount(3);
  await expect(table.getByRole('columnheader', { name: 'Penalties', exact: true })).toBeVisible();
  const installments = table.locator('tbody tr');
  await expect(installments).toHaveCount(3);
  const first = installments.nth(1);
  await expect(first).toHaveClass(/schedule-current/);
  await expect(first.locator('.mat-column-paiddate')).toHaveText('Partial');
  await expect(first.locator('.mat-column-inadvance')).toHaveText('50.00');
  await expect(first.locator('.mat-column-due')).toHaveText('828.00');
  await expect(first.locator('.mat-column-penalties')).toHaveText('8.00');
  await expect(first.locator('.mat-column-interest')).toHaveText('125.00');
  await expect(first.locator('.mat-column-interestVat')).toContainText('20.00');
  await expect(first.locator('.mat-column-fees')).toHaveText('50.00');
  await expect(first.locator('.mat-column-feeVat')).toContainText('8.00');
  await expect(first.locator('.mat-column-lateInterest')).toHaveText('10.00');
  await expect(first.locator('.mat-column-lateInterestVat')).toContainText('2.00');
  await expect(first.getByText('125.00')).toHaveAttribute('tabindex', '0');
  await expect(first.getByText('125.00')).toHaveAccessibleDescription(/recovered deferred interest/);
  await expect(installments.nth(2).locator('.mat-column-interestVat')).toContainText('0.00');
  await expect(installments.nth(2).locator('.mat-column-lateInterest .breakdown-marker')).toHaveText('—');
  await expect(table.locator('tfoot .mat-column-interestVat')).toContainText('20.00');
  await expect(table.locator('tfoot .mat-column-feeVat')).toContainText('8.00');
  await expect(table.locator('tfoot .mat-column-lateInterestVat')).toContainText('2.00');
  await expect(installments.nth(2).locator('.mat-column-interest')).toHaveText('0.00');
  await expect(installments.nth(2).locator('.mat-column-paiddate')).toContainText('Paid');
  await expect(installments.nth(2).locator('.mat-column-late')).toHaveText('625.00');
  await expect(table.locator('tfoot .mat-column-waived')).toHaveText('10.00');
  await expect(table.locator('tfoot .mat-column-outstanding')).toHaveText('768.00');
  const container = page.locator('.schedule-scroll');
  expect(await container.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  expect(requests.filter((path) => path.endsWith('/loans/1591'))).toHaveLength(1);
  expect(requests.filter((path) => path.endsWith('/loans/1591/repayment-schedule/vat-breakdown'))).toHaveLength(1);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), fullPage: true });

  const loanResponse = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/loans/1592'));
  await page.evaluate(() => {
    location.hash = '/loans/1592/repayment-schedule';
  });
  await loanResponse;
  await expect(table.locator('tbody .mat-column-due')).toHaveText('625.00');
  await expect(table.locator('tbody .mat-column-interest')).toHaveText('0.00');
  await expect(table.locator('tbody .mat-column-lateInterest .breakdown-marker')).toHaveText('—');
  await expect(table.locator('tbody .mat-column-lateInterestVat .breakdown-marker')).toHaveText('—');
  await expect(table.locator('tbody .mat-column-interestVat .breakdown-marker')).toHaveText('…');
  await expect(table.locator('.mat-column-waived')).toHaveCount(0);

  await page.evaluate(() => {
    location.hash = '/loans/1594/repayment-schedule';
  });
  await expect(page.getByText('You do not have permission to view the VAT breakdown.')).toBeVisible();
  await expect(installments.nth(1).locator('.mat-column-fees')).toHaveText('58.00');
  await expect(installments.nth(1).locator('.mat-column-lateInterest .breakdown-marker')).toHaveText('…');

  await page.evaluate(() => {
    location.hash = '/loans/1595/repayment-schedule';
  });
  await expect(table.locator('tbody .mat-column-interestVat')).toContainText('20.00');
  await expect(table.locator('tbody .mat-column-feeVat')).toContainText('8.00');
  await expect(table.locator('tbody .mat-column-lateInterest .breakdown-marker')).toHaveText('—');
  await expect(table.locator('tbody .mat-column-due')).toHaveText('808.00');
  await expect(table.locator('tfoot .mat-column-due')).toHaveText('808.00');
});

test('contains horizontal scroll and keeps the last amount keyboard reachable on mobile in dark mode', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockLoanAccounts(page, true);
  await page.goto('/#/loans/1591/repayment-schedule');
  const container = page.getByRole('region', { name: 'Repayment Schedule' });
  await expect(container).toBeVisible();
  await expect(page.locator('.dark-theme').first()).toBeAttached();
  expect(await container.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
  await page.locator('mifosx-repayment-schedule-tab').screenshot({ path: testInfo.outputPath('mobile-dark.png') });
  await container.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => container.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  const outstanding = container.getByRole('columnheader', { name: 'Outstanding' });
  await outstanding.scrollIntoViewIfNeeded();
  await expect(outstanding).toBeInViewport();
});

test('exports grouped PDF rows and numeric Excel totals with distinct missing amounts', async ({ page }, testInfo) => {
  await mockLoanAccounts(page);
  await page.goto('/#/loans/1593/repayment-schedule');
  await expect(page.locator('tbody .mat-column-interestVat').first()).toContainText('20.00');
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export to PDF' }).click()
  ]);
  const pdfPath = testInfo.outputPath('repayment-schedule.pdf');
  await pdf.saveAs(pdfPath);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({ data: new Uint8Array(await readFile(pdfPath)), useSystemFonts: true }).promise;
  expect(document.numPages).toBeGreaterThan(1);
  for (const number of [
    1,
    document.numPages
  ]) {
    const pdfPage = await document.getPage(number);
    const content = await pdfPage.getTextContent();
    const textItems = content.items.filter((item) => 'str' in item);
    const text = textItems.map((item) => item.str).join(' ');
    const pageWidth = pdfPage.getViewport({ scale: 1 }).width;
    expect(textItems.every((item) => item.transform[4] >= 0 && item.transform[4] + item.width <= pageWidth + 1)).toBe(
      true
    );
    expect(text).toContain('Ordinary Interest');
    expect(text).toContain('Late Interest');
    expect(text).toContain('Outstanding');
    expect(text.match(/\bVAT\b/g)?.length).toBeGreaterThanOrEqual(3);
    if (number === document.numPages) {
      expect(text).toContain('1,453.00');
      expect(text).toContain('768.00');
    }
  }
  await document.destroy();

  await page.evaluate(() => {
    location.hash = '/loans/1592/repayment-schedule';
  });
  await expect(page.locator('tbody .mat-column-lateInterest .breakdown-marker')).toHaveText('—');
  const [xlsx] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export to Excel' }).click()
  ]);
  const xlsxPath = testInfo.outputPath('repayment-schedule.xlsx');
  await xlsx.saveAs(xlsxPath);
  const workbook = new Workbook();
  await workbook.xlsx.readFile(xlsxPath);
  const sheet = workbook.worksheets[0];
  expect(sheet.getCell('G4').value).toBe('Ordinary Interest');
  expect(sheet.getCell('H5').value).toBe('VAT');
  expect(sheet.getCell('G6').value).toBe(0);
  expect(sheet.getCell('H6').value).toBe('…');
  expect(sheet.getCell('K6').value).toBe('—');
  expect(sheet.getCell('N7').value).toBe(625);
  expect(sheet.getCell('N7').numFmt).toBe('#,##0.00');
});

test('exports localized VAT headings and recorded numeric amounts', async ({ page }, testInfo) => {
  await mockLoanAccounts(page, false, 'es');
  await page.goto('/#/loans/1591/repayment-schedule');
  await expect(page.locator('tbody .mat-column-interestVat').nth(1)).toContainText('20.00');
  const [xlsx] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar a Excel' }).click()
  ]);
  const xlsxPath = testInfo.outputPath('repayment-schedule-es-MX.xlsx');
  await xlsx.saveAs(xlsxPath);
  const workbook = new Workbook();
  await workbook.xlsx.readFile(xlsxPath);
  const sheet = workbook.worksheets[0];
  expect(sheet.getCell('G4').value).toBe('Interés ordinario');
  expect(sheet.getCell('K4').value).toBe('Interés moratorio');
  expect(sheet.getCell('H5').value).toBe('IVA');
  expect(sheet.getCell('H7').value).toBe(20);
  expect(sheet.getCell('I7').value).toBe(50);
  expect(sheet.getCell('J7').value).toBe(8);
  expect(sheet.getCell('L7').value).toBe(2);
  expect(sheet.getCell('N7').value).toBe(828);
  expect(sheet.getCell('H8').value).toBe(0);
  expect(sheet.getCell('L8').value).toBe('—');
  expect(sheet.getCell('S9').value).toBe(768);
});

test('downloads the native PDF while the optional VAT request is pending', async ({ page }) => {
  await mockLoanAccounts(page);
  let releaseVat: () => void;
  const pendingVat = new Promise<void>((resolve) => {
    releaseVat = resolve;
  });
  await page.route('**/loans/1591/repayment-schedule/vat-breakdown', async (route) => {
    await pendingVat;
    await route.fulfill({ status: 404, json: {} });
  });

  try {
    await page.goto('/#/loans/1591/repayment-schedule');
    await expect(page.getByText('Loading VAT breakdown…')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export to Excel' })).toBeEnabled();
    const [pdf] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export to PDF' }).click()
    ]);
    expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const document = await getDocument({ data: new Uint8Array(await readFile(await pdf.path())), useSystemFonts: true })
      .promise;
    const content = await (await document.getPage(1)).getTextContent();
    const text = content.items
      .filter((item) => 'str' in item)
      .map((item) => item.str)
      .join(' ');
    expect(text).toContain('828.00');
    expect(text).toContain('VAT unavailable.');
    expect(text).not.toContain('Loading VAT breakdown');
    await document.destroy();
  } finally {
    releaseVat!();
  }
});

test('expires a rejected Basic Auth session when the VAT endpoint returns 401', async ({ page }) => {
  await mockLoanAccounts(page);
  await page.route('**/loans/1591/repayment-schedule/vat-breakdown', (route) =>
    route.fulfill({ status: 401, json: {} })
  );
  await page.goto('/#/loans/1591/repayment-schedule');
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => sessionStorage.getItem('mifosXCredentials'))).toBeNull();
});
