/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test as base, expect, Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const test = base.extend<{ checkerPermissions: string[]; checkerLanguage: string }>({
  checkerPermissions: [
    ['ALL_FUNCTIONS'],
    { option: true }
  ],
  checkerLanguage: [
    'en',
    { option: true }
  ]
});
/** Checks every synthetic action without ALL_FUNCTIONS or CHECKER_SUPER_USER, so, as in Fineract, their own request stays locked. */
const plainChecker = [
  'ALL_FUNCTIONS_READ',
  'UPDATE_CLIENT_CHECKER',
  'CREATE_CLIENT_CHECKER',
  'DISBURSE_LOAN_CHECKER',
  'DELETE_CLIENT_CHECKER',
  'UPDATE_LOAN_CHECKER',
  'ACTIVATE_CLIENT_CHECKER'
];
let rows: any[];
/** Synthetic `legalForm` of each client, as `GET /clients/{id}?fields=id,legalForm` returns it. */
const legalForms: Record<number, { id: number; code: string; value: string } | null> = {
  52: { id: 1, code: 'legalFormType.person', value: 'Person' },
  53: { id: 2, code: 'legalFormType.entity', value: 'Entity' },
  54: { id: 1, code: 'legalFormType.person', value: 'Person' },
  55: null,
  57: { id: 1, code: 'legalFormType.person', value: 'Person' },
  58: { id: 2, code: 'legalFormType.entity', value: 'Entity' }
};
/** commandAsJson of specific requests; the others keep the generic synthetic payloads. */
let payloads: Record<number, string>;
let clientReads: URL[];
let unexpectedWrites: string[];
let listFailure: boolean;
let busyWrite: Promise<void> | undefined;
let writes: { id: number; command: string }[];
let reads: URL[];
let partial = false;
const evidence = '../WEB-1472-evidence';
const evidence1692 = process.env.CHECKER_EVIDENCE_DIR || '../WEB-1692-evidence';
test.beforeEach(async ({ page, checkerPermissions, checkerLanguage }) => {
  partial = false;
  writes = [];
  reads = [];
  payloads = {};
  clientReads = [];
  unexpectedWrites = [];
  listFailure = false;
  busyWrite = undefined;
  rows = [
    'UPDATE',
    'CREATE',
    'DISBURSE',
    'DELETE',
    'UPDATE',
    'CREATE',
    'ACTIVATE'
  ].map((actionName, i) => ({
    id: 2187 - i,
    actionName,
    entityName: i === 2 || i === 4 ? 'LOAN' : 'CLIENT',
    resourceId: 52 + i,
    clientId: 52 + i,
    clientName: [
      'Synthetic Rosario Saldaña',
      'Synthetic Fiamma Chavarria',
      'Synthetic Loan Client',
      'Synthetic Document Client',
      'Synthetic Own Request',
      'Synthetic Laura Vázquez',
      'Synthetic Pedro Sánchez'
    ][i],
    loanAccountNo: i === 2 ? '000000049' : undefined,
    maker: i === 4 ? 'reviewer' : i % 2 ? 'laura' : 'juan',
    madeOnDate: 1795000000 - i * 3600,
    processingResult: 'awaiting.approval'
  }));
  await page.addInitScript(
    ([
      permissions,
      language
    ]) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions,
          roles: [],
          userId: 1472,
          username: 'reviewer',
          officeId: 1,
          officeName: 'Synthetic Central',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem(
        'mifosXLanguage',
        JSON.stringify({ name: language === 'es' ? 'Español' : 'English', code: language })
      );
      localStorage.setItem('mifosXServerDate', '2026-11-18');
      // Global error alerts are snackbars that dismiss themselves, so record each one as it opens.
      (window as any).checkerAlerts = [];
      new MutationObserver((mutations) =>
        mutations.forEach((mutation) =>
          mutation.addedNodes.forEach((node) => {
            const alert = 'mat-snack-bar-container, simple-snack-bar';
            if (node instanceof Element && (node.matches(alert) || node.querySelector(alert)))
              (window as any).checkerAlerts.push(node.textContent);
          })
        )
      ).observe(document, { childList: true, subtree: true });
    },
    [
      checkerPermissions,
      checkerLanguage
    ] as const
  );
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: 'window.env = { productionModeEnableRBAC: true };' })
  );
  // Catch every backend write, including unexpected financial requests.
  await page.route('**/fineract-provider/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (/\/makercheckers\/\d+$/.test(path) && req.method() !== 'GET') {
      const id = Number(path.split('/').pop()),
        command = req.method() === 'DELETE' ? 'delete' : url.searchParams.get('command')!;
      writes.push({ id, command });
      if (busyWrite) await busyWrite;
      if (partial && id === 2186) return route.fulfill({ status: 400, json: { errors: [] } });
      if (partial && id === 2185) return route.fulfill({ json: {} });
      rows = rows.filter((row) => row.id !== id);
      return route.fulfill({ json: { commandId: id, resourceId: id } });
    }
    if (path.endsWith('/v2/clients/search') && req.method() === 'POST')
      return route.fulfill({
        json: { content: [{ id: 52, displayName: 'Synthetic Rosario Saldaña', accountNumber: '000000052' }] }
      });
    if (req.method() !== 'GET') {
      unexpectedWrites.push(path);
      return route.fulfill({ status: 403, json: { errors: [] } });
    }
    if (path.endsWith('/makercheckers/searchtemplate'))
      return route.fulfill({
        json: {
          appUsers: [
            { id: 1, username: 'juan' },
            { id: 2, username: 'laura' }
          ],
          actionNames: [
            'UPDATE',
            'CREATE',
            'DELETE',
            'DISBURSE',
            'ACTIVATE'
          ],
          entityNames: [
            'CLIENT',
            'LOAN'
          ]
        }
      });
    if (path.endsWith('/makercheckers')) {
      reads.push(url);
      if (listFailure) return route.fulfill({ status: 503, json: { errors: [] } });
      let filtered = rows;
      for (const key of [
        'actionName',
        'entityName',
        'resourceId',
        'clientId'
      ]) if (url.searchParams.has(key)) filtered = filtered.filter((r) => String(r[key]) === url.searchParams.get(key));
      if (url.searchParams.has('makerId'))
        filtered = filtered.filter((r) => r.maker === (url.searchParams.get('makerId') === '1' ? 'juan' : 'laura'));
      if (url.searchParams.get('includeJson') === 'true') {
        filtered = filtered.map((row) => ({ ...row, commandAsJson: payloads[row.id] ?? '{"mobileNo":"55"}' }));
      }
      return route.fulfill({ json: filtered });
    }
    if (/\/audits\/\d+$/.test(path)) {
      if (
        !checkerPermissions.some((permission) => [
            'ALL_FUNCTIONS',
            'ALL_FUNCTIONS_READ'
          ].includes(permission))
      )
        return route.fulfill({ status: 403, json: { errors: [] } });
      const row = rows.find((r) => r.id === Number(path.split('/').pop()));
      return route.fulfill({
        json: {
          ...row,
          commandAsJson:
            payloads[row?.id] ??
            JSON.stringify(
              row?.id === 2187
                ? { mobileNo: '55 3318 0021', emailAddress: 'synthetic@example.test' }
                : {
                    nested: {
                      access_token: 'never-display-secret',
                      items: [{ password: 'never-display-password', amount: '90000.001' }]
                    }
                  }
            )
        }
      });
    }
    const client = /\/clients\/(\d+)$/.exec(path);
    if (client) {
      clientReads.push(url);
      const id = Number(client[1]);
      // Fineract denies client reads without a client read permission; client 56 is outside the checker's office.
      if (
        id === 56 ||
        !checkerPermissions.some((permission) => [
            'ALL_FUNCTIONS',
            'ALL_FUNCTIONS_READ',
            'READ_CLIENT'
          ].includes(permission))
      )
        return route.fulfill({
          status: 403,
          json: { errors: [{ userMessageGlobalisationCode: 'error.msg.not.authorized' }] }
        });
      return route.fulfill({ json: { id, legalForm: legalForms[id] } });
    }
    if (path.includes('/clients/search'))
      return route.fulfill({
        json: { content: [{ id: 52, displayName: 'Synthetic Rosario Saldaña', accountNumber: '000000052' }] }
      });
    let data: any = [];
    if (path.endsWith('/notifications')) data = { pageItems: [], totalFilteredRecords: 0 };
    else if (path.endsWith('/businessdate')) data = { businessDate: '2026-11-18' };
    else if (path.includes('/configurations')) data = { value: 0, enabled: false };
    else if (path.includes('/actuator/')) data = { status: 'UP' };
    return route.fulfill({ json: data });
  });
});
async function open(page: Page, count = 7) {
  await page.goto('/#/checker-inbox-and-tasks/checker-inbox');
  await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(count, { timeout: 15000 });
}
/** The type-of-person label of one request row, including its screen-reader prefix. */
function personType(page: Page, id: number) {
  return page
    .locator('mifosx-checker-inbox tbody tr')
    .filter({ has: page.locator('td.mat-column-id', { hasText: new RegExp(`^#${id}$`) }) })
    .locator('.person-type');
}
async function alerts(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).checkerAlerts);
}
/**
 * Approve, Reject and Delete in the inbox toolbar are present and cannot be used. While a confirmation is open,
 * the dialog marks the page aria-hidden once its focus trap settles, so the lookup includes hidden elements.
 */
async function expectDecisionsDisabled(page: Page) {
  for (const name of [
    'Approve',
    'Reject',
    'Delete'
  ]) await expect(
      page.locator('.selection-toolbar').getByRole('button', { name, exact: true, includeHidden: true })
    ).toBeDisabled();
}
if (process.env.CHECKER_BASELINE) {
  test('before screenshot', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1200 });
    await open(page);
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/before-1920.png`, fullPage: true });
  });
} else {
  for (const width of [
    390,
    768,
    1280,
    1920
  ])
    test(`responsive inbox ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1200 });
      await open(page);
      await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
      await expect(page.locator('.detail-panel')).toContainText('Synthetic Rosario');
      await expect(page.locator('.detail-panel')).toContainText('Requested changes');
      await expect(page.locator('.detail-panel')).not.toContainText('Previous:');
      await expect(page.locator('.request-json')).toHaveCount(0);
      await page.getByRole('checkbox', { name: 'Select request 2187', exact: true }).check();
      await expect(page.locator('.selection-toolbar')).toContainText('1 selected');
      // ALL_FUNCTIONS makes the reviewer a checker super user, who may check their own request as in Fineract.
      await expect(page.getByRole('checkbox', { name: 'Select request 2183', exact: true })).toHaveCount(1);
      expect(writes).toHaveLength(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const rgb = await page
        .locator('.selection-toolbar .approve-action')
        .evaluate((el) => getComputedStyle(el).backgroundColor.match(/\d+/g)!.map(Number));
      expect(rgb[2]).toBeGreaterThan(rgb[1]);
      await expect(page.locator('.selection-toolbar .approve-action')).toHaveCSS('color', 'rgb(255, 255, 255)');
      if (width === 1920)
        await page
          .locator('mifosx-toolbar button')
          .filter({ has: page.locator('fa-icon[icon="chevron-right"]') })
          .count()
          .then(async (count) => {
            if (count)
              await page
                .locator('mifosx-toolbar button')
                .filter({ has: page.locator('fa-icon[icon="chevron-right"]') })
                .click();
          });
      if (width === 1920) {
        const badge = await page.locator('.checker-pending-count').boundingBox();
        const item = await page
          .locator('mat-list-item')
          .filter({ has: page.locator('.checker-pending-count') })
          .boundingBox();
        expect(badge!.x + badge!.width).toBeLessThanOrEqual(item!.x + item!.width);
      }
      await expect
        .poll(async () => {
          const rgb = await page
            .locator('mat-checkbox')
            .filter({ has: page.getByRole('checkbox', { name: 'Deselect request 2187', exact: true }) })
            .locator('.mdc-checkbox__background')
            .evaluate((el) => getComputedStyle(el).backgroundColor.match(/\d+/g)!.map(Number));
          return rgb[2] > rgb[1];
        })
        .toBe(true);
      await page.locator('mifosx-checker-inbox').evaluate((el) => {
        let p = el.parentElement;
        while (p) {
          p.scrollTop = 0;
          p = p.parentElement;
        }
      });
      await mkdir(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/after-${width}.png`, fullPage: true });
    });
}

test.afterEach(async () => {
  expect(unexpectedWrites).toEqual([]);
});

if (!process.env.CHECKER_BASELINE) {
  test('filters automatically, preserves authoritative badges and resets all controls', async ({ page }) => {
    await open(page);
    await expect(page.locator('.queue-count')).toHaveText('7');
    await page.getByRole('combobox', { name: 'Made by', exact: true }).click();
    await page.getByRole('option', { name: 'juan', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(3);
    expect(reads.at(-1)!.searchParams.get('makerId')).toBe('1');
    await expect(page.locator('.queue-count')).toHaveText('7');
    await page.getByRole('combobox', { name: 'Action', exact: true }).click();
    await page.getByRole('option', { name: 'UPDATE', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(1);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(7);
    const resource = page.getByRole('textbox', { name: 'Resource ID', exact: true });
    await resource.fill('5');
    await expect.poll(() => reads.at(-1)?.searchParams.get('resourceId')).toBe('5');
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(0);
    await resource.fill('52');
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Review request 2187', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(resource).toHaveValue('');
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(7);
    const search = page.getByRole('combobox', { name: 'Search customer, account or resource ID', exact: true });
    await search.fill('000000049');
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(1);
    await search.fill('Rosario');
    await page.getByRole('option').filter({ hasText: 'Synthetic Rosario' }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(1);
    expect(reads.at(-1)!.searchParams.get('clientId')).toBe('52');
    expect(reads.at(-1)!.searchParams.has('q')).toBe(false);
    expect(writes).toHaveLength(0);
  });

  test('validates date ranges and sends the existing date serializer and entity filter', async ({ page }) => {
    await open(page);
    const dateTrigger = page.getByRole('button', { name: 'Date', exact: true });
    await dateTrigger.click();
    await expect(page.getByRole('textbox', { name: 'From date', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: 'To date', exact: true })).toBeFocused();
    await page.getByRole('textbox', { name: 'From date', exact: true }).fill('20/11/2026');
    await page.getByRole('textbox', { name: 'To date', exact: true }).fill('18/11/2026');
    await expect(page.locator('.error-message')).toContainText('Enter valid dates');
    await page.getByRole('textbox', { name: 'To date', exact: true }).fill('24/11/2026');
    await expect.poll(() => reads.at(-1)!.searchParams.get('makerDateTimeFrom')).toBe('20 November 2026');
    await expect.poll(() => reads.at(-1)!.searchParams.get('makerDateTimeTo')).toBe('24 November 2026');
    await page.keyboard.press('Escape');
    await expect(dateTrigger).toBeFocused();
    await page.getByRole('combobox', { name: 'Entity', exact: true }).click();
    await page.getByRole('option', { name: 'LOAN', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(2);
  });

  test('confirms one approval, prevents duplicate writes and refreshes both counts', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    await page.locator('.detail-panel').getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('#2187');
    expect(writes).toHaveLength(0);
    let release!: () => void;
    busyWrite = new Promise((resolve) => (release = resolve));
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect.poll(() => writes.length).toBe(1);
    await expect(page.locator('mifosx-checker-inbox')).toContainText('Processing 1');
    release();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(6);
    await expect(page.locator('.queue-count')).toHaveText('6');
    await expect(page.locator('.checker-pending-count')).toHaveText('6');
    expect(writes).toEqual([{ id: 2187, command: 'approve' }]);
  });

  test('rejects without accepting an unpersisted comment and confirms delete separately', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Rejection comment', exact: true })).toBeDisabled();
    await page.locator('.detail-panel').getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('cannot save or send');
    expect(writes).toHaveLength(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(writes).toHaveLength(0);
    await page.locator('.detail-panel').getByRole('button', { name: 'Reject', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(6);
    await page.getByRole('button', { name: 'Review request 2186', exact: true }).click();
    await page.getByRole('button', { name: 'Delete request', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('audit');
    expect(writes).toEqual([{ id: 2187, command: 'reject' }]);
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(5);
    expect(writes.at(-1)).toEqual({ id: 2186, command: 'delete' });
  });

  test.describe('checker without super user rights', () => {
    test.use({ checkerPermissions: plainChecker });
    test('select all excludes own requests and reports mixed results without retry', async ({ page }) => {
      partial = true;
      await open(page);
      await page.getByRole('checkbox', { name: 'Select all eligible requests', exact: true }).check();
      await expect(page.locator('.selection-toolbar')).toContainText('6 selected');
      await page.locator('.selection-toolbar').getByRole('button', { name: 'Approve', exact: true }).click();
      expect(writes).toHaveLength(0);
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(page.locator('mifosx-checker-inbox')).toContainText('4 succeeded, 1 failed');
      await expect(page.locator('mifosx-checker-inbox')).toContainText('Outcome unknown for request IDs: 2185');
      await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(3);
      expect(writes).toHaveLength(6);
      expect(new Set(writes.map((write) => write.id)).size).toBe(6);
      expect(writes.some((write) => write.id === 2183)).toBe(false);
    });

    test('locks own individual decisions, redacts nested JSON and supports keyboard review', async ({ page }) => {
      await open(page);
      const button = page.getByRole('button', { name: 'Review request 2183', exact: true });
      await button.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.detail-panel')).toBeFocused();
      await expect(page.locator('.detail-panel')).toContainText('cannot approve or reject your own request');
      await expect(page.locator('.detail-panel').getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
      await expect(page.locator('.detail-panel').getByRole('button', { name: 'Reject', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'View request JSON', exact: true }).click();
      await expect(page.locator('.request-json')).toContainText('[REDACTED]');
      await expect(page.locator('mifosx-checker-inbox')).not.toContainText('never-display');
      expect(writes).toHaveLength(0);
    });

    test('legacy request links open the same safe inline review workflow', async ({ page }) => {
      await page.goto('/#/checker-inbox-and-tasks/checker-inbox/2183/view');
      await expect(page.locator('.detail-panel')).toContainText('Synthetic Own Request');
      await expect(page.locator('.detail-panel').getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
      expect(writes).toHaveLength(0);
      await page.getByRole('button', { name: 'Close details', exact: true }).click();
      await expect(
        page.getByRole('combobox', { name: 'Search customer, account or resource ID', exact: true })
      ).toBeFocused();
    });
  });

  test('handles malformed detail and list errors without enabling stale actions', async ({ page }) => {
    await open(page);
    await page.route('**/audits/2187', (route) =>
      route.fulfill({ json: { ...rows[0], commandAsJson: '{"password":"never-display-secret"' } })
    );
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    await expect(page.locator('.detail-panel')).toContainText('cannot be safely displayed');
    await expect(page.locator('.detail-panel')).not.toContainText('never-display-secret');
    listFailure = true;
    await page.getByRole('button', { name: 'Refresh inbox', exact: true }).click();
    await expect(page.locator('mifosx-checker-inbox')).toContainText('Unable to load checker inbox');
    // The failed read leaves the total unknown: never the earlier 7 and never 0.
    await expect(page.locator('.queue-count')).toHaveText('–');
    await expect(page.locator('.queue-count')).toHaveAttribute('aria-label', 'Pending count unavailable');
    await expectDecisionsDisabled(page);
    expect(writes).toHaveLength(0);
  });

  test('cancels stale detail responses, preserves the newest selection and hides JSON by default', async ({ page }) => {
    await open(page);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let handled!: () => void;
    const responseHandled = new Promise<void>((resolve) => (handled = resolve));
    await page.route('**/audits/2187', async (route) => {
      await held;
      try {
        await route.fulfill({ json: { ...rows[0], commandAsJson: '{"emailAddress":"stale@example.test"}' } });
      } catch {
        // Switching requests can cancel the intercepted request before fulfillment.
      } finally {
        handled();
      }
    });
    const isStaleRequest = (request: import('@playwright/test').Request) =>
      new URL(request.url()).pathname.endsWith('/audits/2187');
    const settled = Promise.race([
      page.waitForEvent('requestfinished', { predicate: isStaleRequest }),
      page.waitForEvent('requestfailed', { predicate: isStaleRequest })
    ]);
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    await expect(page.locator('.detail-panel')).toContainText('Loading request details');
    const current = page.getByRole('button', { name: 'Review request 2186', exact: true });
    await current.click();
    release();
    await Promise.all([
      settled,
      responseHandled
    ]);
    const panel = page.locator('.detail-panel');
    await expect(panel).toContainText('Synthetic Fiamma');
    await expect(panel).not.toContainText('stale@example.test');
    await expect(page.locator('.request-json')).toHaveCount(0);
    await page.getByRole('button', { name: 'Close details', exact: true }).click();
    await expect(current).toBeFocused();
  });

  test('dark mode keeps blue decisions and readable surfaces', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Switch to dark theme', exact: true }).click();
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    const rgb = await page
      .locator('.detail-panel .approve-action')
      .evaluate((el) => getComputedStyle(el).backgroundColor.match(/\d+/g)!.map(Number));
    expect(rgb[2]).toBeGreaterThan(rgb[1]);
    await page.screenshot({ path: `${evidence}/after-dark.png`, fullPage: true });
  });

  test('shows individual and legal entity types from each client legal form, read once per client', async ({
    page
  }) => {
    await open(page);
    await expect(personType(page, 2187)).toHaveText('Type of person: Individual');
    await expect(personType(page, 2186)).toHaveText('Type of person: Legal Entity');
    await expect(personType(page, 2181)).toHaveText('Type of person: Legal Entity');
    const panel = page.locator('.detail-panel .person-type-list');
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    await expect(panel).toHaveText(/Current type of person\s*Individual/);
    await page.getByRole('button', { name: 'Review request 2186', exact: true }).click();
    await expect(panel).toHaveText(/Current type of person\s*Legal Entity/);
    await expect(panel).not.toContainText('Requested');
    expect(clientReads.map((url) => Number(url.pathname.split('/').pop())).sort()).toEqual([
      52,
      53,
      54,
      55,
      56,
      57,
      58
    ]);
    expect(clientReads.every((url) => url.searchParams.get('fields') === 'id,legalForm')).toBe(true);
    expect(writes).toHaveLength(0);
  });

  test('shows the submitted type of a pending client creation and unknown, denied and non-customer requests', async ({
    page
  }) => {
    rows.unshift(
      {
        id: 2190,
        actionName: 'CREATE',
        entityName: 'CLIENT',
        maker: 'juan',
        madeOnDate: 1795003600,
        processingResult: 'awaiting.approval'
      },
      {
        id: 2189,
        actionName: 'CREATE',
        entityName: 'ACCOUNTINGRULE',
        resourceId: 4,
        maker: 'laura',
        madeOnDate: 1795001800,
        processingResult: 'awaiting.approval'
      }
    );
    payloads[2190] = JSON.stringify({ fullname: 'Synthetic Holdings SA', legalFormId: 2, officeId: 1, locale: 'en' });
    await open(page, 9);
    await expect(personType(page, 2190)).toHaveText('Type of person: Requested: Legal Entity');
    await expect(personType(page, 2189)).toHaveText('Type of person: Not applicable');
    await expect(personType(page, 2184)).toHaveText('Type of person: Unknown');
    await expect(personType(page, 2183)).toHaveText('Type of person: Unavailable');
    await expect(page.locator('mifosx-checker-inbox table')).not.toContainText('Synthetic Holdings');
    // The pending client has no client ID: one checker-scoped payload read, and no client read for it.
    expect(
      reads.filter(
        (url) =>
          url.searchParams.get('actionName') === 'CREATE' &&
          url.searchParams.get('entityName') === 'CLIENT' &&
          url.searchParams.get('includeJson') === 'true'
      )
    ).toHaveLength(1);
    expect(clientReads).toHaveLength(7);
    const panel = page.locator('.detail-panel .person-type-list');
    await page.getByRole('button', { name: 'Review request 2190', exact: true }).click();
    await expect(panel).toHaveText(/Requested type of person\s*Legal Entity/);
    await expect(panel).not.toContainText('Current');
    await page.getByRole('button', { name: 'Review request 2189', exact: true }).click();
    await expect(panel).toHaveText(/Type of person\s*Not applicable/);
    await page.getByRole('button', { name: 'Review request 2183', exact: true }).click();
    await expect(panel).toHaveText(/Current type of person\s*Unavailable/);
    expect(await alerts(page)).toEqual([]);
    expect(writes).toHaveLength(0);
  });

  test('filters by type of person without a new query and resets alongside the technical entity filter', async ({
    page
  }) => {
    await open(page);
    await expect(personType(page, 2181)).toHaveText('Type of person: Legal Entity');
    const queries = reads.length;
    const typeFilter = page.getByRole('combobox', { name: 'Type of person', exact: true });
    const requests = page.locator('mifosx-checker-inbox tbody tr');
    await typeFilter.click();
    await page.getByRole('option', { name: 'Individual', exact: true }).click();
    await expect(requests).toHaveCount(3);
    for (const id of [
      2187,
      2185,
      2182
    ]) await expect(page.getByRole('button', { name: `Review request ${id}`, exact: true })).toBeVisible();
    await expect(page.locator('mifosx-checker-inbox')).toContainText(
      '2 customer request(s) without a confirmed type of person are hidden by this filter.'
    );
    await expect(page.locator('.inbox-footer')).toContainText('3 of 7 pending shown');
    await expect(page.locator('.queue-count')).toHaveText('7');
    // Changing the type filter drops the selection and closes the details panel straight away, not only on Reset.
    await page.getByRole('checkbox', { name: 'Select request 2187', exact: true }).check();
    await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
    await expect(page.locator('.selection-toolbar')).toContainText('1 selected');
    await expect(page.locator('.detail-panel')).toContainText('Synthetic Rosario');
    await typeFilter.click();
    await page.getByRole('option', { name: 'Legal Entity', exact: true }).click();
    await expect(page.locator('.selection-toolbar')).toContainText('0 selected');
    await expect(page.locator('.detail-panel')).toHaveCount(0);
    await expect(requests).toHaveCount(2);
    await page.getByRole('checkbox', { name: 'Select all eligible requests', exact: true }).check();
    await expect(page.locator('.selection-toolbar')).toContainText('2 selected');
    expect(reads).toHaveLength(queries);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(requests).toHaveCount(7);
    await expect(typeFilter).toHaveText('All');
    await expect(page.locator('.selection-toolbar')).toContainText('0 selected');
    await page.getByRole('combobox', { name: 'Entity', exact: true }).click();
    await page.getByRole('option', { name: 'LOAN', exact: true }).click();
    await expect(requests).toHaveCount(2);
    expect(reads.at(-1)!.searchParams.get('entityName')).toBe('LOAN');
    expect(reads.flatMap((url) => [...url.searchParams.keys()]).filter((key) => /person|legal/i.test(key))).toEqual([]);
    expect(writes).toHaveLength(0);
  });

  test('filters by keyboard and keeps the type readable in dark theme on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page);
    await page.getByRole('button', { name: 'Switch to dark theme', exact: true }).click();
    const typeFilter = page.getByRole('combobox', { name: 'Type of person', exact: true });
    await typeFilter.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(typeFilter).toHaveText('Legal Entity');
    await expect(typeFilter).toBeFocused();
    await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(2);
    const review = page.getByRole('button', { name: 'Review request 2186', exact: true });
    await review.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.detail-panel')).toBeFocused();
    await expect(page.locator('.detail-panel .person-type-list')).toContainText('Legal Entity');
    const label = personType(page, 2186);
    const [
      color,
      background
    ] = await label.evaluate((element) => {
      let surface: Element | null = element;
      while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)')
        surface = surface.parentElement;
      return [
        getComputedStyle(element).color,
        surface ? getComputedStyle(surface).backgroundColor : ''
      ];
    });
    expect(color).not.toBe(background);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test.describe('Mexican Spanish', () => {
    test.use({ checkerLanguage: 'es' });
    test('labels the type of person and keeps the technical entity filter distinct', async ({ page }) => {
      await open(page);
      await expect(personType(page, 2187)).toHaveText('Tipo de persona: Persona Física');
      await expect(personType(page, 2186)).toHaveText('Tipo de persona: Persona Moral');
      await expect(personType(page, 2184)).toHaveText('Tipo de persona: Desconocido');
      await expect(page.getByRole('combobox', { name: 'Entidad', exact: true })).toBeVisible();
      await page.getByRole('combobox', { name: 'Tipo de persona', exact: true }).click();
      await expect(page.getByRole('option')).toHaveText([
        /\S/,
        'Persona Física',
        'Persona Moral'
      ]);
      await page.getByRole('option', { name: 'Persona Física', exact: true }).click();
      await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(3);
      await page.getByRole('button', { name: /2187/ }).first().click();
      await expect(page.locator('.detail-panel .person-type-list')).toHaveText(
        /Tipo de persona actual\s*Persona Física/
      );
    });
  });

  test.describe('restricted checker', () => {
    test.use({ checkerPermissions: [
        'READ_MAKERCHECKER',
        'UPDATE_CLIENT_CHECKER'
      ] });
    test('can review and approve without general audit permissions', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
      await expect(page.locator('.detail-panel')).toContainText('Mobile Number');
      await page.locator('.detail-panel').getByRole('button', { name: 'Approve', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect.poll(() => writes).toEqual([{ id: 2187, command: 'approve' }]);
      await expect(page.locator('mifosx-checker-inbox tbody tr')).toHaveCount(6);
    });
    test('shows the type as unavailable without client read access and still reviews the request', async ({ page }) => {
      await open(page);
      await expect(personType(page, 2187)).toHaveText('Type of person: Unavailable');
      await page.getByRole('button', { name: 'Review request 2187', exact: true }).click();
      await expect(page.locator('.detail-panel .person-type-list')).toHaveText(/Current type of person\s*Unavailable/);
      await page.locator('.detail-panel').getByRole('button', { name: 'Approve', exact: true }).click();
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect.poll(() => writes).toEqual([{ id: 2187, command: 'approve' }]);
      expect(await alerts(page)).toEqual([]);
    });
    test('gives the missing permission, not the own request, as the lock reason when same maker-checker is on', async ({
      page
    }) => {
      await page.route('**/configurations/**', (route) =>
        route.fulfill({ json: { name: 'enable-same-maker-checker', enabled: true, value: 0 } })
      );
      await open(page);
      // 2183 is the reviewer's own loan request, and this checker has no loan checker permission.
      await page.getByRole('button', { name: 'Review request 2183', exact: true }).click();
      await expect(page.locator('.detail-panel .notice')).toHaveText(
        'Maker identity or checker permission is unavailable. This request cannot be selected.'
      );
    });
    test('enforces action permissions on both individual and bulk controls', async ({ page }) => {
      await open(page);
      await expect(page.getByRole('checkbox', { name: 'Select request 2186', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Review request 2186', exact: true }).click();
      await expect(page.locator('.detail-panel').getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
      await page.getByRole('checkbox', { name: 'Select all eligible requests', exact: true }).check();
      await expect(page.locator('.selection-toolbar')).toContainText('1 selected');
      expect(writes).toHaveLength(0);
    });
  });

  test.describe('WEB-1692 decision toolbar and fresh inbox (mocked backend)', () => {
    const toolbar = (page: Page) => page.locator('.selection-toolbar');
    const requests = (page: Page) => page.locator('mifosx-checker-inbox tbody tr');

    test('offers disabled decisions on an empty inbox, then approves, rejects and deletes requests found by Refresh', async ({
      page
    }) => {
      const submitted = rows;
      rows = [];
      await page.goto('/#/checker-inbox-and-tasks/checker-inbox');
      await expect(page.locator('.empty-state')).toContainText('No checker inbox data available for this account', {
        timeout: 15000
      });
      await expect(page.locator('.empty-state')).toContainText('appear here while they await a decision');
      await expect(page.locator('.queue-count')).toHaveText('0');
      await expect(page.locator('.inbox-footer')).toContainText('0 pending');
      await expect(toolbar(page)).toContainText('0 selected');
      await expect(toolbar(page)).toContainText('Select at least one eligible pending request');
      await expectDecisionsDisabled(page);
      await mkdir(evidence1692, { recursive: true });
      await page.screenshot({ path: `${evidence1692}/after-empty-inbox.png`, fullPage: true });

      // Other users submit requests for a second approval; Refresh reads them from the maker-checker API.
      rows = submitted;
      await page.getByRole('button', { name: 'Refresh inbox', exact: true }).click();
      await expect(requests(page)).toHaveCount(7);
      await expect(page.locator('.queue-count')).toHaveText('7');
      await expect(page.locator('.inbox-footer')).toContainText('7 pending');
      await expect(requests(page).first().locator('.mat-column-status')).toHaveText('Pending');
      await expectDecisionsDisabled(page);
      await page.screenshot({ path: `${evidence1692}/after-pending-no-selection.png`, fullPage: true });

      await page.getByRole('checkbox', { name: 'Select request 2187', exact: true }).check();
      await expect(toolbar(page)).toContainText('1 selected');
      for (const name of [
        'Approve',
        'Reject',
        'Delete'
      ]) await expect(toolbar(page).getByRole('button', { name, exact: true })).toBeEnabled();
      await page.screenshot({ path: `${evidence1692}/after-selected.png`, fullPage: true });
      await toolbar(page).getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText('#2187');
      // The open confirmation locks the toolbar, so a second decision cannot start.
      await expectDecisionsDisabled(page);
      expect(writes).toEqual([]);
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(requests(page)).toHaveCount(6);
      await expect(page.getByRole('button', { name: 'Review request 2187', exact: true })).toHaveCount(0);
      await expect(page.locator('.queue-count')).toHaveText('6');

      await page.getByRole('checkbox', { name: 'Select request 2186', exact: true }).check();
      await toolbar(page).getByRole('button', { name: 'Reject', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText('#2186');
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(requests(page)).toHaveCount(5);

      await page.getByRole('checkbox', { name: 'Select request 2185', exact: true }).check();
      await toolbar(page).getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText(
        'Only the pending maker-checker request is deleted, not the customer, account or financial record it concerns.'
      );
      await page.screenshot({ path: `${evidence1692}/after-delete-confirmation.png`, fullPage: true });
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(requests(page)).toHaveCount(4);
      await expect(page.locator('.queue-count')).toHaveText('4');
      await expect(page.locator('.inbox-footer')).toContainText('4 pending');
      expect(writes).toEqual([
        { id: 2187, command: 'approve' },
        { id: 2186, command: 'reject' },
        { id: 2185, command: 'delete' }
      ]);
      expect(await alerts(page)).toEqual([]);
    });

    test('refuses a decision on a request another checker processed while the confirmation was open', async ({
      page
    }) => {
      await open(page);
      await page.getByRole('checkbox', { name: 'Select request 2187', exact: true }).check();
      await toolbar(page).getByRole('button', { name: 'Approve', exact: true }).click();
      rows = rows.filter((row) => row.id !== 2187);
      await page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(page.locator('mifosx-checker-inbox')).toContainText('0 succeeded, 1 failed');
      await expect(requests(page)).toHaveCount(6);
      expect(writes).toEqual([]);
    });

    test('reads the inbox fresh with the HTTP cache enabled, so Refresh shows a newly submitted request', async ({
      page
    }) => {
      // Registered after the shared route, so this env.js answer wins.
      await page.route('**/assets/env.js', (route) =>
        route.fulfill({
          contentType: 'application/javascript',
          body: "window.env = { productionModeEnableRBAC: true, httpCacheEnabled: 'true', httpCacheTtlSeconds: '300' };"
        })
      );
      const submitted = rows;
      rows = [];
      await page.goto('/#/checker-inbox-and-tasks/checker-inbox');
      await expect(page.locator('.empty-state')).toContainText('No checker inbox data available for this account', {
        timeout: 15000
      });
      const before = reads.length;
      rows = submitted;
      await page.getByRole('button', { name: 'Refresh inbox', exact: true }).click();
      await expect(requests(page)).toHaveCount(7);
      await expect(page.locator('.queue-count')).toHaveText('7');
      expect(reads.length).toBeGreaterThan(before);
    });

    test.describe('checker limited to client updates', () => {
      test.use({ checkerPermissions: [
          'ALL_FUNCTIONS_READ',
          'UPDATE_CLIENT_CHECKER'
        ] });
      test('keeps requests outside the checker permission out of every decision', async ({ page }) => {
        await open(page);
        await expectDecisionsDisabled(page);
        await expect(page.getByRole('checkbox', { name: 'Select request 2186', exact: true })).toHaveCount(0);
        await page.getByRole('checkbox', { name: 'Select all eligible requests', exact: true }).check();
        await expect(toolbar(page)).toContainText('1 selected');
        await toolbar(page).getByRole('button', { name: 'Reject', exact: true }).click();
        await expect(page.getByRole('dialog')).toContainText('Reject 1 pending request(s): #2187');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        expect(writes).toEqual([]);
      });
    });

    test.describe('user without checker permissions', () => {
      test.use({ checkerPermissions: ['ALL_FUNCTIONS_READ'] });
      test('sees the pending list without any decision control', async ({ page }) => {
        await open(page);
        await expect(toolbar(page)).toHaveCount(0);
        await expect(page.locator('mifosx-checker-inbox')).toContainText(
          'You do not have permission to action the checker items in this list.'
        );
        await expect(page.getByRole('checkbox', { name: /^Select request/ })).toHaveCount(0);
        expect(writes).toEqual([]);
      });
    });
  });
}
