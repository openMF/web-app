/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';
import type {
  EconomicActivity,
  EconomicActivityTemplate,
  EconomicActivityUpdate,
  RiskResult
} from '../../../src/app/clients/clients-view/economic-activity/economic-activity.models';
import type {
  CatalogMetadata,
  IndustryClass,
  Occupation
} from '../../../src/app/shared/economic-classification/economic-classification.models';

// WEB-1571 FE-02: the client Economic Activity tab against stubbed savings-plugin responses.

const scian = { code: 'SCIAN_MX', version: '2023' };
const sinco = { code: 'SINCO_MX', version: '2019' };
const metadata = (code: string, version: string): CatalogMetadata => ({
  code,
  activeVersion: version,
  activeEntries: 1000,
  defaultRiskLevel: 'MEDIUM',
  versions: [{ version, active: true, activeEntries: 1000, revision: 1, updatedOn: '2026-01-01T00:00:00Z' }]
});
const engineer: Occupation = {
  id: 2271,
  code: '2271',
  name: 'Ingenieros en sistemas y en informática',
  majorGroup: '2',
  riskLevel: 'LOW',
  riskLevelConfigured: true,
  active: true,
  catalog: sinco
};
const gas: IndustryClass = {
  id: 211112,
  code: '211112',
  name: 'Extracción de gas natural no asociado',
  economicGroup: 'SECUNDARIA',
  riskLevel: 'HIGH',
  riskLevelConfigured: true,
  active: true,
  catalog: scian,
  path: [
    { id: 21, level: 'SECTOR', code: '21', displayCode: '21', name: 'Minería' },
    { id: 211, level: 'SUBSECTOR', code: '211', displayCode: '211', name: 'Extracción de petróleo y gas' }
  ]
};
const cars: IndustryClass = {
  ...gas,
  id: 336110,
  code: '336110',
  name: 'Fabricación de automóviles y camionetas',
  riskLevel: 'LOW',
  path: [
    { id: 31, level: 'SECTOR', code: '31', displayCode: '31–33', name: 'Industrias manufactureras' },
    { id: 336, level: 'SUBSECTOR', code: '336', displayCode: '336', name: 'Fabricación de equipo de transporte' }
  ]
};
const compatible = {
  status: 'COMPATIBLE',
  ok: true,
  acknowledged: false,
  message: null,
  acknowledgement: null
} as const;
const incompatible = { ...compatible, status: 'INCOMPATIBLE', ok: false } as const;
const saved: EconomicActivity = {
  clientId: 7,
  version: 3,
  occupation: engineer,
  industryClass: gas,
  employerName: 'Petróleos del Golfo',
  seniorityId: 32,
  workPhone: '5512345678',
  economicDependents: 2,
  congruence: compatible,
  monthlyIncome: 25000,
  sourceOfFunds: 'Salario',
  lastModifiedBy: 1,
  lastModifiedByUsername: 'mifos',
  lastModifiedOn: '2026-12-01T10:00:00Z',
  risk: {
    activityRisk: 'HIGH',
    occupationRisk: 'LOW',
    transactionalRisk: null,
    overallRisk: null,
    ruleUsed: 'MAX',
    transactionalRiskStatus: 'SOURCE_UNAVAILABLE',
    calculatedOn: '2026-12-01T10:00:00Z',
    calculatedBy: 1,
    calculationSource: 'ECONOMIC_ACTIVITY'
  }
};
const template: EconomicActivityTemplate = {
  seniorityOptions: [
    { id: 31, name: 'Menos de 1 año' },
    { id: 32, name: 'De 1 a 10 años' },
    { id: 33, name: 'Más de 10 años' }
  ],
  industryCatalog: metadata(scian.code, scian.version),
  occupationCatalog: metadata(sinco.code, sinco.version),
  congruenceBlocking: false,
  riskPolicy: 'MAX',
  permissions: { read: true, update: true, acknowledge: true },
  capabilities: {
    writeEligible: true,
    catalogAvailable: true,
    transactionalRiskSourceConfigured: false,
    requiresOccupation: true,
    requiresIndustryClass: true,
    updateRequiresApproval: false,
    acknowledgementRequiresApproval: false
  }
};

type SaveMode = 'committed' | 'pending' | 'stale';
interface Options {
  enabled?: boolean;
  permissions?: string[];
  saves?: SaveMode[];
}

async function openTab(page: Page, options: Options = {}) {
  const seen = {
    previews: [] as URLSearchParams[],
    acknowledgements: [] as unknown[],
    saves: [] as { body: EconomicActivityUpdate; key: string }[],
    activityReads: 0,
    completenessReads: 0,
    catalogReads: [] as string[]
  };
  let activity: EconomicActivity = saved;
  let proposed = false;

  await page.addInitScript(
    (permissions) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions,
          roles: [],
          userId: 1,
          username: 'Synthetic officer',
          officeId: 1,
          officeName: 'Synthetic office',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXServerDate', '2026-12-14');
      localStorage.setItem('mifosXLanguage', JSON.stringify({ code: 'en', name: 'en-US' }));
    },
    options.permissions ?? ['ALL_FUNCTIONS']
  );

  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.env = { productionModeEnableRBAC: true, enableEconomicActivity: ${options.enabled !== false} };`
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v\d+/, '');
    if (path === '/clients/7/economic-activity/template') {
      const granted = options.permissions ?? ['ALL_FUNCTIONS'];
      const update = granted.includes('ALL_FUNCTIONS') || granted.includes('UPDATE_CLIENTECONOMICACTIVITY');
      return route.fulfill({ json: { ...template, permissions: { read: true, update, acknowledge: update } } });
    }
    if (path === '/clients/7/economic-activity' && request.method() === 'GET') {
      seen.activityReads++;
      return route.fulfill({ json: activity });
    }
    if (path === '/clients/7/economic-activity' && request.method() === 'PUT') {
      const body = request.postDataJSON() as EconomicActivityUpdate;
      seen.saves.push({ body, key: request.headers()['idempotency-key'] });
      const mode = options.saves?.[seen.saves.length - 1] ?? 'committed';
      if (mode === 'stale') {
        activity = { ...activity, version: activity.version + 1, lastModifiedByUsername: 'ana' };
        return route.fulfill({
          status: 409,
          json: {
            httpStatusCode: '409',
            userMessageGlobalisationCode: 'error.msg.economic.activity.version.stale',
            defaultUserMessage: 'stale',
            errors: []
          }
        });
      }
      if (mode === 'pending') return route.fulfill({ json: { commandId: 41, rollbackTransaction: true } });
      activity = {
        ...activity,
        version: activity.version + 1,
        industryClass: body.industryClassCode === cars.code ? cars : gas,
        employerName: body.employerName,
        workPhone: body.workPhone,
        economicDependents: body.economicDependents,
        congruence: body.industryClassCode === cars.code ? { ...incompatible, acknowledged: proposed } : compatible,
        lastModifiedByUsername: 'Synthetic officer',
        lastModifiedOn: '2026-12-14T15:30:00Z'
      };
      return route.fulfill({
        json: { commandId: 40, clientId: 7, resourceId: 7, changes: { version: activity.version } }
      });
    }
    if (path === '/clients/7/economic-activity/congruence-acknowledgement') {
      seen.acknowledgements.push(request.postDataJSON());
      proposed = true;
      return route.fulfill({
        json: { commandId: 42, resourceId: 7, changes: { version: activity.version, proposed: true } }
      });
    }
    if (path === '/clients/7/risk-profile') {
      seen.previews.push(url.searchParams);
      const result: RiskResult = {
        clientId: 7,
        preview: true,
        version: activity.version,
        risk: { ...saved.risk!, activityRisk: 'LOW', overallRisk: null },
        congruence: { ...incompatible, acknowledged: proposed }
      };
      return route.fulfill({ json: result });
    }
    if (path === '/clients/7/completeness') {
      seen.completenessReads++;
      return route.fulfill({
        json: { clientId: 7, personType: 'PERSON', percentage: 86, complete: 6, required: 7, fields: [] }
      });
    }
    if (path.startsWith('/industry-catalog') || path.startsWith('/occupations')) {
      seen.catalogReads.push(path);
      if (path.endsWith('/metadata')) {
        return route.fulfill({
          json: path.startsWith('/occupations') ? template.occupationCatalog : template.industryCatalog
        });
      }
      if (path.endsWith('/occupations/search')) {
        return route.fulfill({ json: { catalog: sinco, matchedBy: 'NAME', items: [engineer], truncated: false } });
      }
      if (path.endsWith('/classes/search')) {
        return route.fulfill({ json: { catalog: scian, matchedBy: 'CODE', items: [cars], truncated: false } });
      }
      if (path.endsWith('/classes/popular')) {
        return route.fulfill({ json: { officeId: 1, institutionFallback: false, items: [] } });
      }
      return route.fulfill({ json: [] });
    }
    let json: unknown = [];
    if (path === '/clients/7') {
      json = {
        id: 7,
        displayName: 'Ana López',
        accountNo: 'C000007',
        officeId: 1,
        officeName: 'Synthetic office',
        groups: [],
        active: true,
        status: { id: 300, value: 'Active', code: 'clientStatusType.active' },
        legalForm: { id: 1 },
        timeline: {}
      };
    } else if (path.endsWith('/accounts')) {
      json = {};
    } else if (path.includes('/configurations')) {
      json = { enabled: false, value: 0 };
    } else if (path.endsWith('/notifications')) {
      json = { pageItems: [], totalFilteredRecords: 0 };
    } else if (path.endsWith('/images')) {
      return route.fulfill({ status: 404, json: {} });
    } else if (path.includes('/actuator/')) {
      json = { status: 'UP' };
    }
    return route.fulfill({ json });
  });

  await page.goto('/#/clients/7/economic-activity');
  return seen;
}

/** Serious or critical axe findings inside the element; the axe bundle path comes from WEB1571_AXE_PATH. */
async function seriousViolations(page: Page, selector: string) {
  await expect(page.locator(`${selector} .mat-ripple-element`)).toHaveCount(0);
  return page.evaluate(async (scope) => {
    const axe = (
      window as unknown as {
        axe: { run(selector: string): Promise<{ violations: { impact: string; id: string; nodes: unknown[] }[] }> };
      }
    ).axe;
    const results = await axe.run(scope);
    return results.violations
      .filter(({ impact }) => impact === 'serious' || impact === 'critical')
      .map(({ id, nodes }) => `${id} (${nodes.length})`);
  }, selector);
}

async function chooseCars(page: Page) {
  await page.getByRole('button', { name: 'Change activity' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Choose economic activity' });
  const search = dialog.locator('#industry-class-search');
  await search.fill('336110');
  await expect(dialog.locator('#industry-class-results [role="option"]').first()).toContainText('336110');
  await search.press('ArrowDown');
  await search.press('Enter');
  await dialog.getByRole('button', { name: 'Use this activity' }).click();
  await expect(dialog).toHaveCount(0);
}

test('shows the saved activity, the file completeness and the committed risk without extra reads', async ({ page }) => {
  const seen = await openTab(page);

  await expect(page.getByRole('heading', { name: 'Economic activity', level: 2 })).toBeVisible();
  await expect(page.locator('mifosx-client-file-completeness')).toContainText('Client file');
  await expect(page.locator('mifosx-client-file-completeness')).toContainText('86 %');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '86');
  for (const name of [
    'Occupation',
    'Economic activity',
    'Work information'
  ]) {
    await expect(page.getByRole('heading', { name, level: 3 }).first()).toBeVisible();
  }
  await expect(page.locator('[data-testid="summary-activity"]')).toContainText('Extracción de gas natural no asociado');
  await expect(page.locator('[data-testid="summary-income"]')).toContainText('25,000');
  await expect(page.locator('mifosx-risk-effect-card')).toContainText('Saved');
  await expect(page.locator('mifosx-risk-effect-card')).toContainText(
    'The transactional profile source is not configured.'
  );
  await expect(page.locator('mifosx-risk-effect-card')).toContainText('Risk unavailable');
  await expect(page.locator('mifosx-risk-effect-card .row.overall')).toContainText('Risk unavailable');
  await expect(page.locator('mifosx-risk-effect-card .row.overall')).not.toContainText('Low risk');
  await expect(page.locator('input[mifosxGroupedPhone]')).toHaveValue('551 234 5678');
  await expect(page.locator('[data-testid="economic-activity-audit"]')).toContainText('Last change:');
  await expect(page.locator('[data-testid="economic-activity-audit"]')).toContainText('mifos');
  await expect(page.locator('[data-testid="economic-activity-save"]')).toBeDisabled();

  expect(seen.catalogReads).toEqual([]);
  expect(seen.completenessReads).toBe(1);
  await page.getByRole('tab', { name: /General/ }).click();
  await page.getByRole('tab', { name: 'Economic activity' }).click();
  await expect(page.locator('[data-testid="summary-activity"]')).toBeVisible();
  expect(seen.completenessReads).toBe(1);
});

test('previews the draft pair, confirms it and saves at the same version', async ({ page }) => {
  const seen = await openTab(page);
  await expect(page.locator('[data-testid="summary-activity"]')).toBeVisible();

  await chooseCars(page);
  await expect(page.locator('mifosx-risk-effect-card')).toContainText('Preview, not saved');
  await expect(page.locator('[data-testid="summary-activity"]')).toContainText('Fabricación de automóviles');
  await expect(page.locator('mifosx-risk-effect-card .row.overall')).toContainText('Risk unavailable');
  expect(seen.previews).toHaveLength(1);
  expect(seen.previews[0].get('industryClassCode')).toBe('336110');
  expect(seen.previews[0].get('occupationId')).toBe('2271');

  const review = page.locator('mifosx-congruence-alert');
  await expect(review).toContainText('Review the congruence');
  await review.getByRole('button', { name: 'It is correct' }).click();
  await expect(page.getByTestId('economic-activity-notice')).toContainText('Pair confirmed. Save the changes');
  await expect(review).toContainText('Incompatible pair confirmed as correct.');
  expect(seen.acknowledgements).toEqual([{ expectedVersion: 3, occupationId: 2271, industryClassCode: '336110' }]);

  await page.getByLabel('Employer').fill('Autos del Bajío');
  await page.locator('input[mifosxGroupedPhone]').fill('(55) 9876-5432');
  await page.getByRole('spinbutton', { name: 'Economic dependents' }).press('ArrowUp');
  await page.getByTestId('economic-activity-save').click();

  await expect(page.getByTestId('economic-activity-notice')).toContainText('The economic activity was saved.');
  expect(seen.saves).toHaveLength(1);
  expect(seen.saves[0].body).toEqual({
    expectedVersion: 3,
    occupationId: 2271,
    industryClassCode: '336110',
    employerName: 'Autos del Bajío',
    seniorityId: 32,
    workPhone: '5598765432',
    economicDependents: 3
  });
  expect(seen.saves[0].key).toMatch(/^[0-9a-f]{32}$/);
  await expect.poll(() => seen.completenessReads).toBe(2);
  await expect(page.getByTestId('economic-activity-audit')).toContainText('Synthetic officer');
  await expect(page.getByTestId('economic-activity-save')).toBeDisabled();
});

test('keeps the draft after a conflict and shows a change waiting for approval as pending', async ({ page }) => {
  const seen = await openTab(page, { saves: [
      'stale',
      'pending'
    ] });
  await page.getByLabel('Employer').fill('Nueva empresa');
  await page.getByTestId('economic-activity-save').click();

  await expect(page.getByTestId('economic-activity-notice')).toContainText(
    'Someone else changed this economic activity'
  );
  await expect(page.getByLabel('Employer')).toHaveValue('Nueva empresa');
  await expect(page.getByTestId('economic-activity-audit')).toContainText('ana');
  expect(seen.saves).toHaveLength(1);

  await page.getByTestId('economic-activity-save').click();
  await expect(page.getByTestId('economic-activity-notice')).toContainText('The change was sent for approval.');
  expect(seen.saves[1].body.expectedVersion).toBe(4);
  await expect(page.getByLabel('Employer')).toHaveValue('Petróleos del Golfo');
  await expect(page.getByText('A change of the economic activity is waiting for approval.')).toBeVisible();
});

test('asks before leaving unsaved changes and restores the saved values on Cancel', async ({ page }) => {
  await openTab(page);
  await page.getByLabel('Employer').fill('Borrador');
  await page.getByRole('tab', { name: /General/ }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button').first().click();
  await expect(page).toHaveURL(/economic-activity/);
  await expect(page.getByLabel('Employer')).toHaveValue('Borrador');

  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(page.getByLabel('Employer')).toHaveValue('Petróleos del Golfo');
});

test('stacks the columns below 1280 px and keeps the footer in reach', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await openTab(page);
  const main = await page.locator('.main-column').boundingBox();
  const side = await page.locator('.side-column').boundingBox();
  expect(side!.y).toBeGreaterThan(main!.y + main!.height - 1);
  await expect(page.locator('.footer')).toHaveCSS('position', 'sticky');

  await page.setViewportSize({ width: 1440, height: 900 });
  const wideMain = await page.locator('.main-column').boundingBox();
  const wideSide = await page.locator('.side-column').boundingBox();
  expect(wideSide!.x).toBeGreaterThan(wideMain!.x + wideMain!.width - 1);
  expect(wideMain!.width / (wideMain!.width + wideSide!.width)).toBeGreaterThan(0.65);
});

test('is read only without the update permission', async ({ page }) => {
  await openTab(page, { permissions: [
      'READ_CLIENTECONOMICACTIVITY',
      'READ_CLIENT'
    ] });
  await expect(page.locator('[data-testid="summary-activity"]')).toBeVisible();
  await expect(page.getByTestId('economic-activity-save')).toHaveCount(0);
});

test('stays hidden while the rollout flag is off', async ({ page }) => {
  await openTab(page, { enabled: false });
  await expect(page).toHaveURL(/\/clients\/7\/general/);
  await expect(page.getByRole('tab', { name: 'Economic activity' })).toHaveCount(0);
  await expect(page.locator('mifosx-client-file-completeness')).toHaveCount(0);
});

test('has no serious accessibility findings in the tab, the congruence review or the picker', async ({ page }) => {
  test.skip(!process.env.WEB1571_AXE_PATH, 'Set WEB1571_AXE_PATH to an axe-core bundle to run the scan.');
  await openTab(page, { saves: ['stale'] });
  await expect(page.locator('[data-testid="summary-activity"]')).toBeVisible();
  await page.addScriptTag({ path: process.env.WEB1571_AXE_PATH });
  const tab = 'mifosx-client-economic-activity-tab';
  expect(await seriousViolations(page, tab)).toEqual([]);

  await page.getByRole('button', { name: 'Change activity' }).first().click();
  await page.getByRole('dialog', { name: 'Choose economic activity' }).locator('#industry-class-search').fill('336110');
  await expect(page.locator('#industry-class-results [role="option"]').first()).toContainText('336110');
  expect(await seriousViolations(page, 'mifosx-industry-class-picker-dialog')).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await chooseCars(page);
  await expect(page.locator('mifosx-congruence-alert')).toContainText('Review the congruence');
  await expect(page.locator('mifosx-risk-effect-card .row.overall')).toContainText('Risk unavailable');
  expect(await seriousViolations(page, tab)).toEqual([]);

  await page.getByTestId('economic-activity-save').click();
  await expect(page.getByTestId('economic-activity-notice')).toContainText(
    'Someone else changed this economic activity'
  );
  expect(await seriousViolations(page, tab)).toEqual([]);

  await page.getByRole('combobox', { name: /Occupation/ }).fill('ingeniero');
  await expect(page.locator('.occupation-autocomplete-panel mark').first()).toHaveText(/ingeniero/i);
  expect(await seriousViolations(page, '.occupation-autocomplete-panel')).toEqual([]);
});
