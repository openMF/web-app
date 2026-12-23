/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

const state = { id: '01', name: 'Estado de prueba' };
const otherState = { id: '02', name: 'Segundo estado' };
const municipality = { id: '01001', name: 'Villa de Télamos', representativePostalCode: '00123' };
const city = { id: '01001001', name: 'Localidad de prueba', postalCodes: [
    '00123',
    '00456'
  ] };
const settlements = Array.from({ length: 9 }, (_, index) => ({
  id: `01001001${String(index + 1).padStart(4, '0')}`,
  cityId: city.id,
  name: index < 2 ? 'Jardín de prueba' : `Colonia ${index + 1}`,
  type: index === 1 ? 'Ranchería' : 'Colonia',
  postalCode: '00123'
}));
const residential = {
  addressId: 11,
  addressTypeId: 81,
  addressType: 'Residential',
  street: 'Calle de la muestra',
  city: 'Localidad anterior',
  postalCode: '00122',
  addressLine1: '27',
  isPrimary: true,
  isCorrespondence: true,
  isActive: true,
  countryId: 20,
  createdOn: [
    2026,
    5,
    8
  ],
  latitude: 0,
  longitude: 0
};

async function mockAddressApis(
  page: Page,
  options: {
    version?: number;
    locale?: string;
    dark?: boolean;
    initialAddress?: typeof residential & { exteriorNumber: string; townVillage: string };
    cascadeCities?: (typeof city)[];
  } = {}
) {
  let addresses = [options.initialAddress ?? residential];
  let addressWrites = 0;
  const municipalityRequests: string[] = [];
  const payloads: Record<string, unknown>[] = [];
  await page.addInitScript(
    ({ locale, dark }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'fixture',
          permissions: ['ALL_FUNCTIONS'],
          roles: [],
          userId: 1,
          username: 'Synthetic reviewer',
          officeId: 1,
          officeName: 'Synthetic office',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXServerDate', '2026-12-08');
      localStorage.setItem('mifosXLanguage', JSON.stringify({ code: locale.slice(0, 2), name: locale }));
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark));
    },
    { locale: options.locale ?? 'en-US', dark: options.dark ?? false }
  );
  const origin = new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4314').origin;
  const assetOrigins = new Set([
    origin,
    'https://fonts.googleapis.com',
    'https://fonts.gstatic.com'
  ]);
  await page.route('**/*', (route) =>
    assetOrigins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort()
  );
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, enableClientAddressLocation: false };'
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v\d+/, '');
    if (path === '/client/7/addresses') {
      if (request.method() === 'GET') {
        await route.fulfill({ json: addresses });
        return;
      }
      const payload = request.postDataJSON();
      payloads.push(payload);
      addressWrites++;
      const verified = settlements.find((item) => item.id === payload.geoSettlementId);
      if (payload.isCorrespondence) addresses = addresses.map((a) => ({ ...a, isCorrespondence: false }));
      const saved = {
        ...payload,
        addressId: 22,
        addressTypeId: Number(url.searchParams.get('type')),
        addressType: 'Work',
        isVerified: !!verified,
        verificationSource: verified ? 'SEPOMEX' : null,
        settlementName: verified?.name ?? payload.settlementName,
        city: city.name
      };
      addresses = [
        ...addresses,
        saved
      ];
      await route.fulfill({ json: { resourceId: 22 } });
      return;
    }
    let json: unknown = [];
    if (path === '/clients/7')
      json = {
        id: 7,
        displayName: 'Olivia de Prueba',
        accountNo: 'C000007',
        officeId: 1,
        officeName: 'Synthetic office',
        groups: [],
        active: true,
        status: { id: 300, value: 'Active' },
        legalForm: { id: 1 }
      };
    else if (path === '/clients/template') json = { isAddressEnabled: true };
    else if (path === '/client/addresses/template')
      json = {
        geographicAddressVersion: options.version,
        addressTypeIdOptions: [
          { id: 81, name: 'Residential' },
          { id: 92, name: 'Work' },
          { id: 93, name: 'Fiscal' }
        ],
        countriesWithCatalog: [{ id: 'MX', countryId: 20 }],
        countryIdOptions: [
          { id: 20, name: 'México' },
          { id: 42, name: 'Canada' }
        ],
        stateProvinceIdOptions: [{ id: 2, name: 'Synthetic province' }]
      };
    else if (path === '/fieldconfiguration/ADDRESS') json = [
        'addressType',
        'street',
        'addressLine1',
        'city',
        'countyDistrict',
        'postalCode',
        'stateProvinceId',
        'townVillage',
        'countryId',
        'isActive'
      ].map((field) => ({ field, isEnabled: true, isMandatory: field === 'city' || field === 'postalCode' }));
    else if (path === '/geo/countries') json = [{ id: 'MX', name: 'México', hasCatalog: true }];
    else if (path === '/geo/countries/MX/states') json = { items: [
          state,
          otherState
        ], total: 2 };
    else if (path === '/geo/states/01/municipalities') {
      const query = url.searchParams.get('q');
      municipalityRequests.push(query);
      json = { items: [municipality], matches: 1, total: 1 };
    } else if (path === '/geo/states/02/municipalities') {
      json = { items: [], matches: 0, total: 0 };
    } else if (path === '/geo/municipalities/01001/cities') json = options.cascadeCities ?? [city];
    else if (path === '/geo/cities/01001001/settlements') json = settlements.slice(0, 3);
    else if (path === '/geo/postal-codes/00123')
      json = { postalCode: '00123', state, municipality, cities: [city], settlements };
    else if (path.startsWith('/geo/postal-codes/')) {
      await route.fulfill({
        status: 404,
        json: { globalisationMessageCode: 'error.msg.address.postal.code.not.found' }
      });
      return;
    } else if (path.includes('/configurations')) json = { enabled: true, value: 0 };
    else if (path.endsWith('/notifications')) json = { pageItems: [], totalFilteredRecords: 0 };
    else if (path.endsWith('/images')) {
      await route.fulfill({ status: 404, json: {} });
      return;
    } else if (path.includes('/actuator/')) json = { status: 'UP' };
    else if (path.endsWith('/businessdate')) json = { businessDate: '2026-12-08' };
    await route.fulfill({ json });
  });
  await page.goto('/#/clients/7/address');
  return {
    get addressWrites() {
      return addressWrites;
    },
    payloads,
    municipalityRequests
  };
}

async function scanDrawer(page: Page) {
  if (!process.env.WEB1570_AXE_PATH) return;
  await page.addScriptTag({ path: process.env.WEB1570_AXE_PATH });
  await expect(page.locator('.customer-address-drawer .mat-ripple-element')).toHaveCount(0);
  const violations = await page.evaluate(async () => {
    const axe = (
      window as unknown as { axe: { run(selector: string): Promise<{ violations: { impact: string; id: string }[] }> } }
    ).axe;
    const results = await axe.run('.customer-address-drawer');
    return results.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  });
  expect(violations).toEqual([]);
}

test('legacy workspace remains available without the native geographic capability', async ({ page }, info) => {
  await mockAddressApis(page);
  const tab = page.locator('mifosx-address-tab');
  await tab.getByText('Residential', { exact: true }).click();
  await expect(tab).toContainText('Calle de la muestra');
  await page.screenshot({ path: info.outputPath('before-legacy-address.png') });
  await tab.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('dialog').getByLabel('Street', { exact: true })).toHaveValue('Calle de la muestra');
});

test('postal mode preserves leading zeros, searches settlement duplicates and refreshes authoritative status', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  const cascadeCity = { id: '01001002', name: 'Otra localidad', postalCodes: ['00456'] };
  const api = await mockAddressApis(page, { version: 1, cascadeCities: [
      city,
      cascadeCity
    ] });
  const tab = page.locator('mifosx-address-tab');
  await expect(tab.getByRole('heading', { name: 'Calle de la muestra · 27' })).toBeVisible();
  const trigger = tab.getByRole('button', { name: /Add address/i });
  await trigger.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Add address' });
  await expect(drawer.getByText('Already registered')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Save address' })).toBeDisabled();
  await drawer.getByRole('radio', { name: 'Work', exact: true }).press('Space');
  await drawer.getByRole('textbox', { name: 'Postal Code' }).pressSequentially('00123');
  await expect(drawer.getByText('Found', { exact: true })).toBeVisible();
  await expect(drawer.getByText(city.name, { exact: true })).toBeVisible();
  const settlementSearch = drawer.getByRole('combobox', { name: 'Find a settlement' });
  await settlementSearch.pressSequentially('jardin');
  const ranch = page.getByRole('option', { name: 'Jardín de prueba · Ranchería' });
  await expect(ranch).toBeVisible();
  const ranchId = await ranch.getAttribute('id');
  for (
    let steps = 0;
    steps < 3 && (await settlementSearch.getAttribute('aria-activedescendant')) !== ranchId;
    steps++
  ) {
    await settlementSearch.press('ArrowDown');
  }
  await expect(settlementSearch).toHaveAttribute('aria-activedescendant', ranchId);
  await settlementSearch.press('Enter');
  const locality = drawer.getByRole('combobox', { name: 'Locality / city' });
  await drawer.getByRole('radio', { name: 'By state and municipality' }).click();
  await locality.click();
  await expect(page.getByRole('option', { name: cascadeCity.name })).toBeVisible();
  await locality.press('Escape');
  await drawer.getByRole('radio', { name: 'By postal code' }).click();
  await expect(locality).toContainText(city.name);
  await locality.click();
  await expect(page.getByRole('option', { name: city.name })).toBeVisible();
  await expect(page.getByRole('option', { name: cascadeCity.name })).toHaveCount(0);
  await locality.press('Escape');
  await drawer.getByRole('textbox', { name: 'Street', exact: true }).pressSequentially('Calle de prueba');
  await expect(drawer.getByRole('button', { name: 'Save address' })).toBeDisabled();
  await drawer.getByRole('textbox', { name: 'Exterior number' }).pressSequentially('27-B');
  await drawer.getByRole('textbox', { name: 'Interior number' }).pressSequentially('4');
  await expect(drawer.getByText('Calle de prueba 27-B, Unit 4', { exact: true })).toBeVisible();
  await scanDrawer(page);
  await page.screenshot({ path: info.outputPath('after-postal.png') });
  await drawer.getByRole('switch', { name: 'Use as correspondence address' }).press('Space');
  await drawer.getByRole('button', { name: 'Save address' }).press('Space');
  await expect(
    page.getByText('This will replace Residential as the correspondence address.', { exact: false }).last()
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirm', exact: true }).press('Space');
  await expect(tab.getByText('Verified with SEPOMEX')).toBeVisible();
  expect(api.addressWrites).toBe(1);
  expect(api.payloads[0]).toMatchObject({
    postalCode: '00123',
    geoSettlementId: settlements[1].id,
    expectedCorrespondenceAddressId: 11
  });
  await expect(trigger).toBeFocused();
  await page.screenshot({ path: info.outputPath('after-workspace.png') });
});

test('cascading mode resets descendants, scopes the municipality search and supports a free-text settlement', async ({
  page
}, info) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  const api = await mockAddressApis(page, { version: 1, locale: 'es-MX' });
  const tab = page.locator('mifosx-address-tab');
  await expect(tab).toContainText('Domicilios');
  await tab.getByRole('button', { name: /Agregar domicilio/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Agregar domicilio' });
  await drawer.getByText('Trabajo', { exact: true }).click();
  await drawer.getByRole('textbox', { name: /Código Postal/i }).fill('00888');
  await expect(drawer.getByText(/No encontramos ese/)).toBeVisible();
  await drawer.getByRole('button', { name: 'No lo sé, buscar por estado' }).click();
  const stateField = drawer.locator('mat-form-field').filter({ hasText: 'Estado o Provincia' });
  await stateField.getByRole('combobox').click();
  await page.getByRole('option', { name: state.name }).click();
  await expect(drawer.getByRole('combobox', { name: 'Localidad / ciudad' })).toBeDisabled();
  const search = drawer.getByRole('combobox', { name: 'Municipio', exact: true });
  await search.fill('Te');
  const match = page.getByRole('option', { name: /Villa de Télamos/ });
  await expect(match.locator('mark')).toHaveText('Té');
  await expect(match).toContainText('00123');
  await expect(page.getByRole('listbox', { name: 'Municipio' }).getByText('1 coincidencias')).toBeVisible();
  await page.screenshot({ path: info.outputPath('after-municipality.png') });
  await search.press('ArrowDown');
  await expect(search).toHaveAttribute('aria-activedescendant', await match.getAttribute('id'));
  await search.press('Enter');
  await expect(drawer.getByRole('combobox', { name: 'Localidad / ciudad' })).toContainText(city.name);
  await stateField.getByRole('combobox').click();
  await page.getByRole('option', { name: otherState.name }).click();
  await expect(search).toHaveValue('');
  await expect(drawer.getByRole('combobox', { name: 'Localidad / ciudad' })).toBeDisabled();
  await stateField.getByRole('combobox').click();
  await page.getByRole('option', { name: state.name }).click();
  await search.fill('Te');
  await match.click();
  await drawer.getByRole('combobox', { name: /Código Postal/i }).click();
  await page.getByRole('option', { name: '00123' }).click();
  await drawer.getByText('Otra…', { exact: true }).click();
  await drawer.getByRole('textbox', { name: 'Colonia', exact: true }).fill('Barrio no catalogado');
  await drawer.getByRole('textbox', { name: 'Calle', exact: true }).fill('Calle de prueba');
  await drawer.getByRole('textbox', { name: 'Núm. exterior' }).fill('42');
  await expect(drawer.getByText('Calle de prueba 42', { exact: true })).toBeVisible();
  await scanDrawer(page);
  await drawer.getByRole('button', { name: 'Guardar domicilio' }).click();
  await expect(tab.getByText(/Barrio no catalogado/)).toBeVisible();
  await expect(tab.getByText('Verificado con SEPOMEX')).toHaveCount(0);
  expect(api.municipalityRequests).toContain('Te');
  expect(api.payloads[0]).toMatchObject({ postalCode: '00123', settlementName: 'Barrio no catalogado' });
  expect(api.payloads[0]).not.toHaveProperty('geoSettlementId');
});

test('a mobile dark drawer keeps non-Mexican fields and confirms before discarding', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAddressApis(page, { version: 1, dark: true });
  await page.getByRole('button', { name: /Add address/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Add address' });
  expect((await drawer.boundingBox())?.width).toBe(390);
  await drawer.getByRole('combobox', { name: 'Country' }).click();
  await page.getByRole('option', { name: 'Canada' }).click();
  // The country list still receives Escape during its exit animation.
  await expect(page.getByRole('listbox', { includeHidden: true })).toHaveCount(0);
  await expect(drawer.getByText('By postal code')).toHaveCount(0);
  const postalCode = drawer.getByRole('textbox', { name: 'Postal Code' });
  await postalCode.fill('M5V 3A8');
  await expect(postalCode).toHaveValue('M5V 3A8');
  await scanDrawer(page);
  await page.screenshot({ path: info.outputPath('after-mobile-dark.png') });
  await postalCode.press('Escape');
  const confirmation = page.getByRole('dialog', { name: 'Discard changes?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(drawer).toHaveCount(0);
});

test('an existing non-catalog address can save a 100-character town or village', async ({ page }) => {
  const townVillage = 'A'.repeat(100);
  const api = await mockAddressApis(page, {
    version: 1,
    initialAddress: { ...residential, countryId: 42, postalCode: 'M5V 3A8', exteriorNumber: '27', townVillage }
  });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit address' });
  const town = drawer.getByRole('textbox', { name: 'Town / Village' });
  const save = drawer.getByRole('button', { name: 'Save address' });
  await expect(town).toHaveValue(townVillage);
  await expect(save).toBeEnabled();
  await town.fill(townVillage + 'B');
  await expect(save).toBeDisabled();
  await town.fill(townVillage.slice(1) + 'B');
  await save.click();
  await expect(drawer).toHaveCount(0);
  expect(api.payloads[0]).toMatchObject({ addressId: residential.addressId, townVillage: townVillage.slice(1) + 'B' });
  expect(api.payloads[0]).not.toHaveProperty('settlementName');
});
