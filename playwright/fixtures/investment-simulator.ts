/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, Route } from '@playwright/test';
import { investmentBackend } from './investment-products';
import {
  parseInvestmentJson,
  serializeInvestmentJson
} from '../../src/app/products/investment-products/investment-json';
import {
  capitalizingConfigurationFixture,
  cedeConfigurationFixture,
  noteConfigurationFixture,
  partialResultFixture,
  simulationHistoryFixture,
  simulationResultFixture,
  simulationTemplateFixture
} from '../../src/app/products/investment-products/investment-simulator/investment-simulator.fixtures';
import { rateFixture } from '../../src/app/products/investment-products/investment-product.fixtures';
import { MainAccountCandidate } from '../../src/app/clients/clients-view/account-management/account-management.model';
import { SimulationRequest } from '../../src/app/products/investment-products/investment-simulator/investment-simulator.models';

/** An active account of customer 7 that may become the Main Account. */
export const eligibleAccount: MainAccountCandidate = {
  savingsAccountId: 18,
  accountNo: '000000018',
  savingsProductId: 4,
  productName: 'Synthetic Main',
  currencyCode: 'USD',
  status: 'ACTIVE',
  accountBalance: '50000.00',
  availableBalance: '50000.00',
  linked: false,
  linkable: true,
  requiresAdoption: true,
  linkBlockers: [],
  fundingBlockers: []
};

/**
 * Synthetic BE-03, customer and Main Account contracts layered over the FE-01 investment fixture.
 * Responses are deterministic display data, never evidence of backend financial correctness.
 */
export async function simulatorBackend(page: Page) {
  const base = await investmentBackend(page);
  const state = {
    simulationUnavailable: false,
    /** Next POST status to return instead of a result, e.g. 502 for an uncertain outcome. */
    failNext: 0,
    /** Resolve to release a held simulation response. */
    hold: null as Promise<void> | null,
    balance: '50000.00' as string | null,
    /** Client IDs with a linked Main Account. */
    mainAccountClients: new Set([7]),
    /** Savings accounts of customers without a Main Account, as the backend assessed them. */
    candidates: [] as MainAccountCandidate[],
    linkingPermitted: true,
    requests: [] as SimulationRequest[],
    writes: [] as { method: string; path: string }[]
  };
  const configurations: Record<number, unknown> = {
    41: noteConfigurationFixture,
    42: cedeConfigurationFixture,
    44: capitalizingConfigurationFixture
  };
  const effectiveRate = { ...rateFixture, version: 3, status: 'APPROVED_EFFECTIVE', effectiveDate: '2026-11-19' };
  const client = (id: number) => ({
    id,
    accountNo: `00000000${id}`,
    displayName: id === 7 ? 'Synthetic Customer Seven' : 'Synthetic Customer Eight',
    status: { id: 300, code: 'clientStatusType.active', value: 'Active' },
    active: true,
    officeId: 1,
    officeName: 'Synthetic office',
    groups: [],
    legalForm: { id: 1 },
    timeline: { activatedOnDate: [
        2026,
        1,
        1
      ] }
  });
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: serializeInvestmentJson(body) });
  const raw = (route: Route, body: string, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body });

  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split('/api/v1')[1] ?? '';
    if (request.method() !== 'GET') state.writes.push({ method: request.method(), path });
    const simulations = '/investment-products/simulations';
    if (path.startsWith(simulations)) {
      if (state.simulationUnavailable) return raw(route, '{}', 404);
      if (path === simulations + '/template') return json(route, simulationTemplateFixture);
      if (path === simulations + '/history') return json(route, simulationHistoryFixture);
      if (path === simulations && request.method() === 'POST') {
        const body = parseInvestmentJson<SimulationRequest>(request.postData()!);
        state.requests.push(body);
        if (state.hold) await state.hold;
        if (state.failNext) {
          const status = state.failNext;
          state.failNext = 0;
          return raw(route, '{"errors":[]}', status);
        }
        const type = body.productId === 42 ? 'CEDE' : 'PROMISSORY_NOTE';
        const result = body.requestedReinvestmentCount > 0 ? partialResultFixture(body) : simulationResultFixture(body);
        return json(route, { ...result, investmentType: type });
      }
      if (/^\/investment-products\/simulations\/[0-9a-f-]{36}$/.test(path))
        return json(route, simulationResultFixture(undefined, { createdAtUtc: '2026-11-18T09:00:00Z' }));
    }
    if (path === '/fixeddepositproducts')
      return json(route, [
        { id: 41, name: 'Synthetic Investment', currency: { code: 'USD' } },
        { id: 42, name: 'Synthetic CEDE', currency: { code: 'USD' } },
        { id: 43, name: 'Synthetic unconfigured native product', currency: { code: 'USD' } },
        { id: 44, name: 'Synthetic capitalizing note', currency: { code: 'USD' } }
      ]);
    const configuration = /^\/investment-products\/configuration\/(\d+)$/.exec(path);
    if (configuration && configurations[Number(configuration[1])])
      return json(route, configurations[Number(configuration[1])]);
    if (/^\/investment-products\/(41|42|44)\/rates$/.test(path)) return json(route, effectiveRate);
    const clientPath = /^\/clients\/(\d+)$/.exec(path);
    if (clientPath) return json(route, client(Number(clientPath[1])));
    if (/^\/clients\/\d+\/images/.test(path)) return raw(route, '{}', 404);
    const candidates = /^\/savings\/account-relationships\/clients\/(\d+)\/main\/candidates$/.exec(path);
    if (candidates) {
      const id = Number(candidates[1]);
      return json(route, {
        clientId: id,
        mainAccountId: state.mainAccountClients.has(id) ? 18 : null,
        linkingPermitted: state.linkingPermitted,
        balancesPermitted: true,
        accounts: state.candidates.map((account) =>
          state.mainAccountClients.has(id) && account.savingsAccountId === 18
            ? { ...account, linked: true, linkable: false }
            : account
        )
      });
    }
    const main = /^\/savings\/account-relationships\/clients\/(\d+)\/main$/.exec(path);
    if (main) {
      const id = Number(main[1]);
      if (request.method() === 'PUT') {
        const { savingsAccountId } = request.postDataJSON();
        if (!state.candidates.some((account) => account.savingsAccountId === savingsAccountId && account.linkable))
          return raw(route, '{"errors":[]}', 409);
        state.mainAccountClients.add(id);
      }
      const relationship = {
        clientId: id,
        savingsAccountId: 18,
        savingsProductId: 4,
        policyVersion: 1,
        nativeStatus: 300,
        active: true
      };
      if (request.method() === 'PUT') return json(route, relationship);
      return json(route, {
        clientId: id,
        relationships: state.mainAccountClients.has(id) ? [relationship] : []
      });
    }
    if (path === '/savingsaccounts/18') {
      if (state.balance == null) return raw(route, '{}', 503);
      return raw(
        route,
        `{"id":18,"clientId":7,"accountNo":"000000018","savingsProductId":4,"savingsProductName":"Synthetic Main",` +
          `"currency":{"code":"USD","decimalPlaces":2},"status":{"id":300},` +
          `"summary":{"accountBalance":${state.balance},"totalInterestPosted":0}}`
      );
    }
    return route.fallback();
  });
  return Object.assign(state, { base });
}
