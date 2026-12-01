/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AccountManagementAccess } from 'app/clients/clients-view/account-management/account-management-access.service';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { serializeInvestmentJson } from '../investment-json';
import { InvestmentSimulatorService, outcomeUncertain, simulationError } from './investment-simulator.service';
import {
  simulationIdFixture,
  simulationRequestFixture,
  simulationResultFixture,
  simulationTemplateFixture
} from './investment-simulator.fixtures';
import { FundingState } from './investment-simulator.models';

const root = '/v1/investment-products/simulations';
describe('InvestmentSimulatorService', () => {
  let service: InvestmentSimulatorService;
  let http: HttpTestingController;
  const accountAccess = { has: jest.fn((_permission: string) => true) };
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AccountManagementAccess, useValue: accountAccess }
      ]
    });
    service = TestBed.inject(InvestmentSimulatorService);
    http = TestBed.inject(HttpTestingController);
    accountAccess.has.mockReturnValue(true);
  });
  afterEach(() => http.verify());

  it('uses the verified BE-03 routes with local error handling', () => {
    service.getSimulationTemplate().subscribe((template) => expect(template).toEqual(simulationTemplateFixture));
    const template = http.expectOne(root + '/template');
    expect(template.request.method).toBe('GET');
    expect(template.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    template.flush(serializeInvestmentJson(simulationTemplateFixture));

    service.validateSimulation(simulationRequestFixture()).subscribe();
    expect(http.expectOne(root + '/validate').request.method).toBe('POST');
    service.getSimulation(simulationIdFixture).subscribe();
    expect(http.expectOne(root + '/' + simulationIdFixture).request.method).toBe('GET');
  });

  it('serializes the strict request with exact numeric decimals and no extra fields', () => {
    service.createSimulation(simulationRequestFixture({ investmentAmount: '999999999999.99' })).subscribe();
    const request = http.expectOne(root);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBe(
      '{"productId":41,"investmentAmount":999999999999.99,"termDays":90,"startDate":"2026-11-19",' +
        '"capitalizationEnabled":false,"interestPayoutMode":"AT_MATURITY","automaticReinvestment":false,' +
        '"requestedReinvestmentCount":0,"fundingContext":{"mode":"QUOTE_ONLY"},"requestKey":"fe02-fixture"}'
    );
    request.flush('{}');
  });

  it.each([
    '0.01',
    '1000.00',
    '7.125000'
  ])('keeps %s as an exact JSON number token', (amount) => {
    service.createSimulation(simulationRequestFixture({ investmentAmount: amount })).subscribe();
    const request = http.expectOne(root);
    expect(request.request.body).toContain(`"investmentAmount":${amount},`);
    request.flush('{}');
  });

  it('parses every monetary result field as exact text, including exponent notation', () => {
    let result: ReturnType<typeof simulationResultFixture> | undefined;
    service.createSimulation(simulationRequestFixture()).subscribe((value) => (result = value));
    const body = serializeInvestmentJson(simulationResultFixture())
      .replace('"grossInterest":175.68,"projectedMaturityValue"', '"grossInterest":1.7568E+2,"projectedMaturityValue"')
      .replace(
        '"projectedMaturityValue":10175.68,"finalMaturityDate"',
        '"projectedMaturityValue":10175.680000000000000001,"finalMaturityDate"'
      );
    http.expectOne(root).flush(body);
    expect(body).toContain('"grossInterest":1.7568E+2');
    expect(result!.cycles[0].grossInterest).toBe('175.68');
    expect(result!.grossInterest).toBe('175.68');
    expect(result!.projectedMaturityValue).toBe('10175.680000000000000001');
    expect(result!.request.investmentAmount).toBe('10000.00');
    expect(result!.cycles[0].paymentSchedule[0].interestPayout).toBe('175.68');
    expect(result!.cycles[0].accrualSchedule[1].grossInterest).toBe('152.26');
    expect(result!.cycles[0].rateSelection!.annualRatePercent).toBe('7.125');
  });

  it('pages history within BE-03 bounds and filters by product', () => {
    service.getSimulationHistory(10, 500, 41).subscribe();
    const request = http.expectOne((req) => req.url === root + '/history');
    expect(request.request.params.get('offset')).toBe('10');
    expect(request.request.params.get('limit')).toBe('100');
    expect(request.request.params.get('productId')).toBe('41');
    request.flush('[]');
  });

  it('refuses non-canonical simulation identifiers without a request', () => {
    let error: unknown;
    service.getSimulation('../history').subscribe({ error: (value) => (error = value) });
    expect((error as Error).message).toBe('Investment.invalidResponse');
  });

  it('maps BE-03 failures and identifies uncertain POST outcomes', () => {
    const failure = (status: number) => new HttpErrorResponse({ status });
    expect(simulationError(failure(400))).toBe('Investment.simulator.errors.invalidRequest');
    expect(simulationError(failure(401))).toBe('Investment.authentication');
    expect(simulationError(failure(403))).toBe('Investment.forbidden');
    expect(simulationError(failure(404))).toBe('Investment.simulator.errors.notFound');
    expect(simulationError(failure(409))).toBe('Investment.simulator.errors.conflict');
    expect(simulationError(failure(422))).toBe('Investment.simulator.errors.unsupportedScenario');
    expect(simulationError(failure(503))).toBe('Investment.unavailable');
    expect(outcomeUncertain(failure(0))).toBe(true);
    expect(outcomeUncertain(failure(504))).toBe(true);
    expect(outcomeUncertain(new Error('Investment.invalidResponse'))).toBe(true);
    expect(outcomeUncertain(failure(400))).toBe(false);
    expect(outcomeUncertain(failure(409))).toBe(false);
  });

  describe('Main Account funding context', () => {
    const states = (client: number) => {
      const values: FundingState[] = [];
      service.fundingContext(client).subscribe((value) => values.push(value));
      return values;
    };
    const native = {
      id: 18,
      clientId: 7,
      accountNo: '000000018',
      savingsProductId: 4,
      savingsProductName: 'Main',
      currency: { code: 'USD', decimalPlaces: 2 },
      status: { id: 300 },
      summary: { accountBalance: 5000.25, availableBalance: 4999.999999 }
    };
    const relationship = {
      clientId: 7,
      savingsAccountId: 18,
      savingsProductId: 4,
      policyVersion: 1,
      nativeStatus: 300,
      active: true
    };

    it('reads the customer-scoped relationship, then the native account, preserving exact balances', () => {
      const values = states(7);
      expect(values).toEqual([{ kind: 'LOADING' }]);
      http
        .expectOne('/savings/account-relationships/clients/7/main')
        .flush(JSON.stringify({ clientId: 7, relationships: [relationship] }));
      http.expectOne('/savingsaccounts/18').flush(JSON.stringify(native).replace('4999.999999', '4999.999999'));
      const last = values.at(-1)!;
      expect(last.kind).toBe('AVAILABLE');
      if (last.kind === 'AVAILABLE') {
        expect(last.account.summary?.accountBalance).toBe('5000.25');
        expect(last.account.summary?.availableBalance).toBe('4999.999999');
      }
    });
    it('reports no Main Account distinctly from zero balance or failure', () => {
      const values = states(7);
      http
        .expectOne('/savings/account-relationships/clients/7/main')
        .flush(JSON.stringify({ clientId: 7, relationships: [] }));
      expect(values.at(-1)).toEqual({ kind: 'NO_MAIN_ACCOUNT' });
    });
    it('rejects a relationship or account that belongs to another customer', () => {
      const values = states(7);
      http
        .expectOne('/savings/account-relationships/clients/7/main')
        .flush(JSON.stringify({ clientId: 7, relationships: [relationship] }));
      http.expectOne('/savingsaccounts/18').flush(JSON.stringify({ ...native, clientId: 8 }));
      expect(values.at(-1)).toEqual({ kind: 'UNAVAILABLE', error: 'Investment.simulator.funding.ownershipFailed' });

      const foreign = states(7);
      http
        .expectOne('/savings/account-relationships/clients/7/main')
        .flush(JSON.stringify({ clientId: 8, relationships: [] }));
      expect(foreign.at(-1)).toEqual({ kind: 'UNAVAILABLE', error: 'Investment.simulator.funding.ownershipFailed' });
    });
    it('does not request balances without the required permissions', () => {
      accountAccess.has.mockImplementation((permission: string) => permission !== 'READ_SAVINGS_ACCOUNT_RELATIONSHIP');
      expect(states(7)).toEqual([{ kind: 'PERMISSION_DENIED' }]);

      accountAccess.has.mockImplementation((permission: string) => permission !== 'READ_SAVINGSACCOUNT');
      const values = states(7);
      http
        .expectOne('/savings/account-relationships/clients/7/main')
        .flush(JSON.stringify({ clientId: 7, relationships: [relationship] }));
      expect(values.at(-1)).toEqual({ kind: 'BALANCE_FORBIDDEN' });
    });
    it('maps backend authorization and availability failures', () => {
      const forbidden = states(7);
      http
        .expectOne('/savings/account-relationships/clients/7/main')
        .flush('{}', { status: 403, statusText: 'Forbidden' });
      expect(forbidden.at(-1)).toEqual({ kind: 'PERMISSION_DENIED' });
      const down = states(7);
      http.expectOne('/savings/account-relationships/clients/7/main').flush('{}', { status: 503, statusText: 'Down' });
      expect(down.at(-1)).toEqual({ kind: 'UNAVAILABLE', error: 'AccountManagement.BackendError' });
    });
  });
});
