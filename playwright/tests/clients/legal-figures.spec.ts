/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';
import type {
  FigureDetail,
  FigureRow,
  RemovalRequest,
  Summary
} from '../../../src/app/clients/clients-view/legal-figures/legal-figures.models';

const businessDate = '2026-12-14';
const row = {
  id: 81,
  version: 3,
  personType: 'NATURAL',
  displayName: 'Ana Morales',
  rfc: 'MOAA800101AB0',
  gender: { id: 7, code: 'FEMALE' },
  roles: [
    'SHAREHOLDER',
    'BENEFICIAL_OWNER',
    'ATTORNEY',
    'LEGAL_REPRESENTATIVE'
  ],
  shareholding: { shares: 25, ownershipPercentage: 50 },
  documentStatus: {
    type: 'IDENTIFICATION',
    statusCode: 'EXPIRING',
    severity: 'WARNING',
    daysRemaining: 12,
    expiryDate: '2026-12-26',
    params: { idType: 'INE' }
  }
} satisfies FigureRow;
const detail: FigureDetail = {
  id: row.id,
  companyId: 7,
  version: 3,
  status: 'ACTIVE',
  personType: row.personType,
  identity: { displayName: row.displayName, rfc: row.rfc, gender: row.gender },
  roles: row.roles,
  shareholding: { ...row.shareholding, totalShares: 50, industryClassId: 75, occupationId: 64 },
  controlCriteria: [{ code: 'CAPITAL_25', derived: true }],
  powerOfAttorney: { deedNumber: '018,452', volume: '2', registrationDate: '2019-07-20', status: 'VALID' },
  documentStatus: { documents: [row.documentStatus] },
  history: {
    createdOn: '2025-01-10T10:12:00Z',
    createdBy: { id: 1, displayName: 'Synthetic officer' },
    totalEntries: 31,
    changeCount: 30
  }
};
const totals: Summary = {
  companyId: 7,
  businessDate,
  totalActiveFigures: 105,
  roleCounts: {
    shareholders: 101,
    beneficialOwners: 1,
    attorneys: 2,
    legalRepresentatives: 1,
    boardMembers: 1,
    executives: 1
  },
  figuresWithLegalPower: 2,
  figuresWithGovernanceRole: 1,
  capital: {
    status: 'KNOWN',
    totalShares: 50,
    assignedShares: 45,
    unassignedShares: 5,
    assignedPercentage: 90,
    unassignedPercentage: 10
  },
  positions: [],
  shareholdingDistribution: [
    { figureId: 81, displayName: row.displayName, personType: 'NATURAL', shares: 25, ownershipPercentage: 50 }
  ],
  otherShareholders: { count: 100, shares: 20, ownershipPercentage: 40 },
  hasBeneficialOwner: true,
  complianceSignals: {
    hasBeneficialOwner: true,
    capitalStatus: 'KNOWN',
    capitalFullyAssigned: false,
    expiredIdentifications: 0,
    expiringIdentifications: 1,
    naturalFiguresWithoutIdentification: 0,
    revokedPowers: 0
  }
};

type ResponseMode = 'stale' | 'pending' | 'committed' | 'disconnect';
interface Options {
  enabled?: boolean;
  entity?: boolean;
  permissions?: string[];
  templateCanRemove?: boolean;
  workspaceError?: number;
  unknownCapital?: boolean;
  removed?: boolean;
  writes?: ResponseMode[];
  failRefresh?: boolean;
  dark?: boolean;
}

async function openWorkspace(page: Page, options: Options = {}) {
  const requests = {
    summary: 0,
    template: 0,
    impact: 0,
    history: [] as number[],
    list: [] as URLSearchParams[],
    writes: [] as { body: RemovalRequest; key: string }[]
  };
  let committed = false;
  let refreshFailed = false;
  let releaseOldSearch: () => void;
  const oldSearch = new Promise<void>((resolve) => {
    releaseOldSearch = resolve;
  });

  await page.addInitScript(
    ({ permissions, dark }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions,
          roles: [],
          userId: 1,
          username: 'Synthetic reviewer',
          officeId: 1,
          officeName: 'Synthetic office',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXServerDate', '2026-12-14');
      localStorage.setItem('mifosXLanguage', JSON.stringify({ code: 'en', name: 'en-US' }));
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark));
    },
    { permissions: options.permissions ?? ['ALL_FUNCTIONS'], dark: options.dark ?? false }
  );

  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.env = { productionModeEnableRBAC: true, enableLegalFigures: ${options.enabled !== false} };`
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v\d+/, '');
    const match = path.match(/^\/clients\/(7|8)\/legal-figures(.*)$/);
    if (!match) {
      let json: unknown = [];
      if (/^\/clients\/[78]$/.test(path)) {
        json = {
          id: Number(path.slice(-1)),
          displayName: 'Synthetic company',
          accountNo: 'C000007',
          officeId: 1,
          officeName: 'Synthetic office',
          groups: [],
          active: true,
          status: { id: 300, value: 'Active', code: 'clientStatusType.active' },
          legalForm: { id: options.entity === false ? 1 : 2 },
          timeline: {}
        };
      } else if (path.endsWith('/accounts')) {
        json = {};
      } else if (path.includes('/configurations')) {
        json = { enabled: false, value: 0 };
      } else if (path.endsWith('/notifications')) {
        json = { pageItems: [], totalFilteredRecords: 0 };
      } else if (path.endsWith('/images')) {
        await route.fulfill({ status: 404, json: {} });
        return;
      } else if (path.includes('/actuator/')) {
        json = { status: 'UP' };
      }
      await route.fulfill({ json });
      return;
    }
    if (options.workspaceError) {
      await route.fulfill({ status: options.workspaceError, json: {} });
      return;
    }
    const [
      ,
      companyId,
      suffix
    ] = match;
    if (suffix === '/summary') {
      requests.summary++;
      if (committed && options.failRefresh && !refreshFailed) {
        refreshFailed = true;
        await route.fulfill({ status: 503, json: {} });
        return;
      }
      const unknown = options.unknownCapital || companyId === '8';
      await route.fulfill({
        json: {
          ...totals,
          companyId: Number(companyId),
          totalActiveFigures: committed ? 104 : totals.totalActiveFigures,
          ...(unknown
            ? {
                hasBeneficialOwner: false,
                roleCounts: { ...totals.roleCounts, beneficialOwners: 0 },
                capital: {
                  status: 'UNKNOWN',
                  assignedShares: 45,
                  totalShares: null,
                  unassignedShares: null,
                  assignedPercentage: null,
                  unassignedPercentage: null
                }
              }
            : {})
        }
      });
    } else if (suffix === '') {
      requests.list.push(url.searchParams);
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      const q = url.searchParams.get('q');
      if (q === 'obsolete') await oldSearch;
      const pageItems =
        committed || q === 'obsolete' || companyId === '8'
          ? []
          : [offset ? { ...row, id: 82, displayName: 'On the second page' } : row];
      await route.fulfill({
        json: { offset, limit, pageItems, totalFilteredRecords: committed ? 104 : q === 'obsolete' ? 0 : 105 }
      });
    } else if (suffix === '/template') {
      requests.template++;
      await route.fulfill({
        json: {
          permissions: { canRemove: options.templateCanRemove !== false },
          removalReasonOptions: [
            { id: 91, code: 'RESIGNATION' },
            { id: 92, code: 'OTHER', requiresText: true }
          ]
        }
      });
    } else if (suffix.endsWith('/history')) {
      const offset = Number(url.searchParams.get('offset'));
      requests.history.push(offset);
      await route.fulfill({
        json: {
          offset,
          limit: 20,
          totalFilteredRecords: 31,
          pageItems: [
            {
              id: offset + 1,
              createdOn: '2025-01-10T10:12:00Z',
              action: 'UPDATED',
              actor: { displayName: 'Synthetic officer' },
              changes: [{ field: 'identity.rfc', before: 'NEVER_SHOW_THIS', after: 'NEVER_SHOW_THIS', redacted: true }],
              migration: { runId: 1, sources: ['test_legacy:8'] }
            }
          ]
        }
      });
    } else if (suffix.endsWith('/removal-impact')) {
      requests.impact++;
      await route.fulfill({
        json: {
          figureId: row.id,
          companyId: 7,
          displayName: row.displayName,
          personType: row.personType,
          version: requests.impact > 1 ? 4 : 3,
          roleCount: 4,
          rolesRemoved: row.roles,
          sharesReleased: 25,
          releasedOwnershipPercentage: 50,
          beneficialOwnersBefore: 1,
          beneficialOwnersAfter: 0,
          lastRepresentative: true,
          confirmationRequired: true,
          businessDate
        }
      });
    } else if (request.method() === 'DELETE') {
      requests.writes.push({ body: request.postDataJSON(), key: request.headers()['idempotency-key'] });
      const mode = options.writes?.[requests.writes.length - 1] ?? 'committed';
      if (mode === 'disconnect') {
        await route.abort('failed');
      } else if (mode === 'stale') {
        await route.fulfill({
          status: 409,
          json: { userMessageGlobalisationCode: 'error.msg.legal.figure.version.stale' }
        });
      } else if (mode === 'pending') {
        await route.fulfill({ json: { commandId: 421, resourceId: row.id, rollbackTransaction: true } });
      } else {
        committed = true;
        await route.fulfill({ json: { resourceId: row.id, changes: { version: 4 } } });
      }
    } else {
      await route.fulfill({ json: { ...detail, status: options.removed ? 'REMOVED' : 'ACTIVE' } });
    }
  });

  await page.goto('/#/clients/7/legal-figures' + (options.removed ? '?legalFigure=81' : ''));
  return { requests, releaseOldSearch: () => releaseOldSearch() };
}

test('requires the rollout flag, corporate legal form and read permission', async ({ browser }) => {
  for (const options of [
    { enabled: false },
    { entity: false },
    { permissions: ['DELETE_LEGALFIGURE'] }
  ]) {
    const context = await browser.newContext();
    const restricted = await context.newPage();
    try {
      const { requests } = await openWorkspace(restricted, options);
      await expect(restricted).toHaveURL(/\/clients\/7\/general$/);
      await expect(restricted.getByRole('tab', { name: 'Legal Figures' })).toHaveCount(0);
      expect(requests.summary).toBe(0);
    } finally {
      await context.close();
    }
  }
});

test('distinguishes a missing backend resource from an authorization denial', async ({ page }) => {
  await openWorkspace(page, { workspaceError: 404 });
  await expect(
    page.getByRole('alert').filter({ hasText: 'Legal Figures is unavailable on this server.' })
  ).toBeVisible();
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await openWorkspace(page, { workspaceError: 403 });
  await expect(
    page.getByRole('alert').filter({ hasText: 'You do not have permission for this legal figures operation.' })
  ).toBeVisible();
});

test('renders authoritative totals and uses server-side filtering, pagination and cancellable search', async ({
  page
}) => {
  const { requests, releaseOldSearch } = await openWorkspace(page);
  await expect(page.getByRole('tab', { name: 'Legal Figures (105)' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Legal Figures' }).getByRole('heading', { level: 3 })).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'With legal authority 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Board and executives 1' })).toBeVisible();
  await expect(page.getByText(/Other shareholders \(100\).*40%/)).toBeVisible();
  await expect(page.getByText('Unassigned capital: 10% (5 shares)')).toBeVisible();
  await expect(page.getByText('INE · Days until expiry: 12')).toBeVisible();
  await page.getByRole('button', { name: 'With legal authority 2' }).click();
  await expect.poll(() => requests.list.at(-1)?.get('role')).toBe('LEGAL_POWER');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('On the second page')).toBeVisible();
  expect(requests.list.at(-1)?.get('offset')).toBe('20');

  const search = page.getByRole('searchbox');
  await search.fill('obsolete');
  await expect.poll(() => requests.list.at(-1)?.get('q')).toBe('obsolete');
  const canceled = page.waitForEvent(
    'requestfailed',
    (request) => new URL(request.url()).searchParams.get('q') === 'obsolete'
  );
  await search.fill(row.rfc);
  await canceled;
  releaseOldSearch();
  await expect.poll(() => requests.list.at(-1)?.get('q')).toBe(row.rfc);
  expect(requests.list.at(-1)?.get('offset')).toBe('0');
  await expect(page.getByRole('button', { name: 'View Ana Morales' })).toBeVisible();
  expect(requests.summary).toBe(1);
});

test('opens detail with focus trapping and lazily renders protected, paged history', async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 580 });
  const { requests } = await openWorkspace(page, { permissions: ['READ_LEGALFIGURE'] });
  const view = page.getByRole('button', { name: 'View Ana Morales' });
  await view.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('heading', { name: 'Ana Morales' })).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Shareholding' })).toBeVisible();
  await expect(drawer.getByText('Catalog label unavailable')).toHaveCount(2);
  await expect(drawer.getByRole('heading', { name: 'Identification' })).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  expect(requests.template).toBe(0);
  expect(requests.history).toEqual([]);
  await drawer.getByRole('button', { name: /History/ }).click();
  await expect(drawer.getByText('Protected value')).toBeVisible();
  await expect(drawer.getByText('NEVER_SHOW_THIS')).toHaveCount(0);
  await expect(drawer.getByText('test_legacy:8')).toBeVisible();
  await drawer.getByRole('button', { name: 'Next page' }).click();
  await expect
    .poll(() => requests.history)
    .toEqual([
      0,
      20
    ]);
  for (let index = 0; index < 6; index++) {
    await page.keyboard.press('Tab');
    await expect(drawer.locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(view).toBeFocused();
});

test('supports a historical figure link and unknown capital without offering mutation', async ({ page }) => {
  await openWorkspace(page, { removed: true, unknownCapital: true });
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('heading', { name: 'Removed' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Total shares unknown')).toHaveCount(2);
  await expect(page.locator('.ownership-bar')).toHaveCount(0);
  await expect(page.getByText('No beneficial owner recorded')).toBeVisible();
  await expect(page.getByText(/Other shareholders \(100\)/)).toBeVisible();
});

test('honors template restrictions even for a user with DELETE permission', async ({ page }) => {
  const { requests } = await openWorkspace(page, { templateCanRemove: false });
  await expect.poll(() => requests.template).toBe(1);
  await expect(page.getByRole('button', { name: 'Remove Ana Morales' })).toHaveCount(0);
  await page.getByRole('button', { name: 'View Ana Morales' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Remove' })).toHaveCount(0);
});

test('requires a reason, Other text and renewed last-representative confirmation for a stale version', async ({
  page
}) => {
  const { requests } = await openWorkspace(page, { writes: [
      'stale',
      'pending'
    ] });
  await page.getByRole('button', { name: 'Remove Ana Morales' }).click();
  const drawer = page.getByRole('dialog');
  const remove = drawer.getByRole('button', { name: 'Remove legal figure' });
  const confirm = drawer.getByRole('checkbox');
  await expect(drawer.getByText('Shares to be released: 25 (50% of capital).', { exact: false })).toBeVisible();
  await expect(remove).toBeDisabled();
  await drawer.getByRole('combobox', { name: 'Removal reason' }).click();
  await page.getByRole('option', { name: 'Other', exact: true }).click();
  await confirm.check();
  await expect(remove).toBeDisabled();
  await drawer.getByRole('textbox', { name: 'Note' }).fill('Synthetic note');
  await expect(remove).toBeEnabled();
  await remove.click();
  await expect(
    drawer.getByText('The figure changed. Review the updated impact before confirming again.')
  ).toBeVisible();
  await expect(confirm).not.toBeChecked();
  await expect(remove).toBeDisabled();
  expect(requests.impact).toBe(2);
  await confirm.check();
  await remove.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByText('Removal submitted for approval.')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Legal Figures (105)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View Ana Morales' })).toBeVisible();
  expect(requests.writes.map((write) => write.body)).toEqual(
    [
      3,
      4
    ].map((version) => ({
      version,
      reasonId: 92,
      note: 'Synthetic note',
      confirmLastRepresentative: true
    }))
  );
  expect(requests.writes[0].key).not.toBe(requests.writes[1].key);
  expect(requests.summary).toBe(1);
});

test('refreshes targeted reads after committed removal and reports a refresh failure separately', async ({ page }) => {
  const { requests } = await openWorkspace(page, { failRefresh: true });
  await page.getByRole('button', { name: 'With legal authority 2' }).click();
  await page.getByRole('button', { name: 'Remove Ana Morales' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('combobox', { name: 'Removal reason' }).click();
  await page.getByRole('option', { name: 'Resignation' }).click();
  await drawer.getByRole('checkbox').check();
  await drawer.getByRole('button', { name: 'Remove legal figure' }).click();
  await expect(page.getByText('Legal figure removed.')).toBeVisible();
  await expect(page.getByText('Removal succeeded. The workspace could not be refreshed.')).toBeVisible();
  expect(requests.list.at(-1)?.get('role')).toBe('LEGAL_POWER');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('tab', { name: 'Legal Figures (104)' })).toBeVisible();
  expect(requests.writes).toHaveLength(1);
});

test('fits a dark mobile viewport and retries an uncertain command with the same body and key', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { requests } = await openWorkspace(page, { dark: true, writes: [
      'disconnect',
      'committed'
    ] });
  await expect(page.locator('body')).toHaveClass(/dark-theme/);
  await page.getByRole('button', { name: 'Remove Ana Morales' }).click();
  const drawer = page.getByRole('dialog');
  const bounds = await drawer.boundingBox();
  expect(bounds?.width).toBeLessThanOrEqual(390);
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  await drawer.getByRole('combobox', { name: 'Removal reason' }).click();
  await page.getByRole('option', { name: 'Resignation' }).click();
  await drawer.getByRole('checkbox').check();
  await drawer.getByRole('button', { name: 'Remove legal figure' }).click();
  await expect(drawer.getByText(/The removal outcome is unknown/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Close', exact: true }).first().click();
  await page.getByRole('button', { name: 'View Ana Morales' }).click();
  await drawer.getByRole('button', { name: 'Retry the same removal' }).click();
  await expect(page.getByText('Legal figure removed.')).toBeVisible();
  expect(requests.writes).toHaveLength(2);
  expect(requests.writes[0]).toEqual(requests.writes[1]);
});
