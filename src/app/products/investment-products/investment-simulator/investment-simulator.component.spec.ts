/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { MatStepper } from '@angular/material/stepper';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { AccountRelationshipsService } from 'app/clients/clients-view/account-management/account-relationships.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { InvestmentAccessService } from '../investment-access.service';
import { InvestmentProductService } from '../investment-product.service';
import { rateTemplateFixture } from '../investment-product.fixtures';
import { RateTemplate } from '../investment-product.models';
import { InvestmentSimulatorComponent, RATE_PREVIEW_DELAY } from './investment-simulator.component';
import { InvestmentSimulatorService } from './investment-simulator.service';
import {
  capitalizingConfigurationFixture,
  cedeConfigurationFixture,
  noteConfigurationFixture,
  partialResultFixture,
  simulationHistoryFixture,
  simulationIdFixture,
  simulationResultFixture,
  simulationTemplateFixture,
  simulatorCatalogFixture
} from './investment-simulator.fixtures';
import { FundingState, SimulationRequest, SimulationResult } from './investment-simulator.models';

const english = require('../../../../assets/translations/en-US.json');
const configurations = new Map([
  [
    41,
    noteConfigurationFixture
  ],
  [
    42,
    cedeConfigurationFixture
  ],
  [
    44,
    capitalizingConfigurationFixture
  ],
  [
    45,
    { ...noteConfigurationFixture, productId: 45 }
  ]
]);
const mainAccount = (balance: string): FundingState => ({
  kind: 'AVAILABLE',
  relationship: {
    clientId: 7,
    savingsAccountId: 18,
    savingsProductId: 4,
    policyVersion: 1,
    nativeStatus: 300,
    active: true
  },
  account: {
    id: 18,
    clientId: 7,
    accountNo: '000000018',
    savingsProductId: 4,
    savingsProductName: 'Main',
    currency: { code: 'USD', decimalPlaces: 2 },
    status: { id: 300 },
    summary: { accountBalance: balance }
  }
});

describe('InvestmentSimulatorComponent', () => {
  let fixture: ComponentFixture<InvestmentSimulatorComponent>;
  let component: InvestmentSimulatorComponent;
  let data: BehaviorSubject<Record<string, unknown>>;
  let route: {
    data: Observable<Record<string, unknown>>;
    snapshot: { paramMap: ReturnType<typeof convertToParamMap> };
  };
  let permissions: Set<string>;
  const announcer = { announce: jest.fn(() => Promise.resolve()) };
  const products = {
    catalog: jest.fn(),
    getInvestmentConfiguration: jest.fn(),
    getRateTemplate: jest.fn(),
    selectRate: jest.fn()
  };
  const simulator = {
    getSimulationTemplate: jest.fn(),
    createSimulation: jest.fn(),
    getSimulation: jest.fn(),
    getSimulationHistory: jest.fn(),
    fundingContext: jest.fn()
  };
  const relationships = { candidates: jest.fn() };
  const access = {
    has: jest.fn(
      (permission: string, includeReadAll = true) =>
        permissions.has('ALL') ||
        permissions.has(permission) ||
        (includeReadAll && permission.startsWith('READ_') && permissions.has('ALL_FUNCTIONS_READ'))
    )
  };

  function setRoute(clientId: string | null, client: Record<string, unknown> | null) {
    route.snapshot.paramMap = convertToParamMap(clientId == null ? {} : { clientId });
    data.next(client ? { clientViewData: client } : {});
  }
  function create() {
    fixture = TestBed.createComponent(InvestmentSimulatorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const control = (name: string) => component.form.get(name)!;
  function choose(product: number, amount?: string, term?: number) {
    control('productId').setValue(product);
    if (amount !== undefined) control('amount').setValue(amount);
    if (term !== undefined) control('termDays').setValue(term);
    fixture.detectChanges();
  }
  const lastRequest = (): SimulationRequest => simulator.createSimulation.mock.calls.at(-1)[0];

  beforeEach(() => {
    jest.clearAllMocks();
    // setup-jest replaces localStorage with bare mocks; the date pipe reads the language setting.
    (localStorage.getItem as jest.Mock).mockImplementation((key: string) =>
      key === 'mifosXLanguage' ? JSON.stringify({ code: 'en-US' }) : null
    );
    permissions = new Set(['ALL']);
    data = new BehaviorSubject<Record<string, unknown>>({
      clientViewData: { id: 7, displayName: 'Synthetic Customer', accountNo: '000000007' }
    });
    route = { data, snapshot: { paramMap: convertToParamMap({ clientId: '7' }) } };
    products.catalog.mockReturnValue(of(simulatorCatalogFixture));
    products.getInvestmentConfiguration.mockImplementation((id: number) => of(configurations.get(id)));
    products.getRateTemplate.mockReturnValue(of(rateTemplateFixture));
    products.selectRate.mockReturnValue(
      of({ annualRatePercent: '7.125', version: 3, status: 'SELECTED_CONFIGURATION_ONLY', blockers: [] })
    );
    simulator.getSimulationTemplate.mockReturnValue(of(simulationTemplateFixture));
    simulator.getSimulationHistory.mockReturnValue(of(simulationHistoryFixture));
    simulator.getSimulation.mockReturnValue(of(simulationResultFixture()));
    simulator.createSimulation.mockImplementation((request: SimulationRequest) => of(simulationResultFixture(request)));
    simulator.fundingContext.mockReturnValue(of(mainAccount('50000.00')));
    relationships.candidates.mockReturnValue(
      of({ clientId: 7, linkingPermitted: true, balancesPermitted: true, accounts: [] })
    );
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        DatePipe,
        provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: InvestmentAccessService, useValue: access },
        { provide: InvestmentProductService, useValue: products },
        { provide: InvestmentSimulatorService, useValue: simulator },
        { provide: AccountRelationshipsService, useValue: relationships },
        { provide: LiveAnnouncer, useValue: announcer }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });

  describe('context and product discovery', () => {
    it('loads the authorized customer, Main Account context and simulation template', () => {
      create();
      expect(component.customer()).toEqual({ id: 7, displayName: 'Synthetic Customer', accountNo: '000000007' });
      expect(simulator.fundingContext).toHaveBeenCalledWith(7);
      expect(component.templateState()).toBe('READY');
      expect(text()).toContain('Investment Simulator');
      expect(text()).toContain('Customer Funding Context');
      expect(text()).toContain('Synthetic Customer');
    });
    it('ignores a route client that the resolver did not authorize', () => {
      data.next({ clientViewData: { id: 8, displayName: 'Other' } });
      create();
      expect(component.customer()).toBeNull();
      expect(component.customerError()).toBe('Investment.simulator.customerUnverified');
      expect(simulator.fundingContext).not.toHaveBeenCalled();
    });
    it('runs quote-only without customer or balance in the standalone route', () => {
      route.snapshot.paramMap = convertToParamMap({});
      data.next({});
      create();
      expect(component.customer()).toBeNull();
      expect(simulator.fundingContext).not.toHaveBeenCalled();
      expect(component.fundingState()).toEqual({ kind: 'NO_CUSTOMER' });
      expect(text()).toContain('Quote-only mode');
      choose(41, '1000.00', 90);
      expect(component.simulateLabel()).toBe('Investment.simulator.generateQuote');
    });
    it('lists only classified products with their real investment type and eligibility', () => {
      create();
      expect(component.classified().map((entry) => entry.native.id)).toEqual([
        41,
        42,
        44,
        45
      ]);
      expect(component.unclassifiedCount()).toBe(1);
      expect(text()).toContain('Promissory Note (Pagaré)');
      expect(text()).toContain('CEDE — Total Investment +60');
      expect(component.eligibility().get(45)).toEqual({ eligible: false, reasons: ['noEffectiveRate'] });
      const disabled = fixture.nativeElement.querySelectorAll('mat-radio-button.mat-mdc-radio-disabled');
      expect(disabled.length).toBe(1);
      expect(text()).toContain('No effective published rate');
    });
    it('says why no product can be simulated and where that is configured', () => {
      products.catalog.mockReturnValue(
        of([
          simulatorCatalogFixture[2],
          { ...simulatorCatalogFixture[4], rateScheduledFrom: '2027-01-01' }
        ])
      );
      create();
      expect(text()).toContain('No Eligible Products');
      expect(text()).toContain('The approved rate takes effect on 2027-01-01.');
      const links = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('mifosx-investment-product-availability a')
      ).map((link) => link.getAttribute('href'));
      expect(links).toEqual([
        '/products/investment-products/45/rates',
        '/products/investment-products'
      ]);
    });
    it('quotes without a Main Account and offers to link one', () => {
      simulator.fundingContext.mockReturnValue(of({ kind: 'NO_MAIN_ACCOUNT' }));
      create();
      expect(relationships.candidates).toHaveBeenCalledWith(7);
      expect(text()).toContain('No account can be linked as Main Account');
      choose(41, '1000.00', 90);
      component.simulate();
      expect(lastRequest().fundingContext).toEqual({ mode: 'QUOTE_ONLY' });
      expect(component.result()).not.toBeNull();
    });
    it('does not offer linking while the Main Account lookup failed', () => {
      simulator.fundingContext.mockReturnValue(of({ kind: 'UNAVAILABLE', error: 'Investment.unavailable' }));
      create();
      expect(relationships.candidates).not.toHaveBeenCalled();
    });
    it('reports an expired session separately from missing permission', () => {
      simulator.getSimulationTemplate.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
      create();
      expect(component.templateState()).toBe('ERROR');
      expect(component.templateError()).toBe('Investment.authentication');
      expect(text()).toContain('Authentication failed. Sign in again.');
    });
    it('marks products ineligible and shows a truthful state when BE-03 is not deployed', () => {
      simulator.getSimulationTemplate.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      create();
      expect(component.templateState()).toBe('UNAVAILABLE');
      expect(component.eligibility().get(41)?.reasons).toContain('simulationUnavailable');
      expect(text()).toContain('Simulation Unavailable');
      choose(41, '1000.00', 90);
      expect(component.readyToSimulate()).toBe(false);
      component.simulate();
      expect(simulator.createSimulation).not.toHaveBeenCalled();
      expect(component.result()).toBeNull();
    });
  });

  describe('Product → Amount → Term order', () => {
    it('keeps later controls disabled until each earlier step is valid', () => {
      create();
      expect(component.phase()).toBe('NO_PRODUCT');
      expect(control('amount').disabled).toBe(true);
      expect(control('termDays').disabled).toBe(true);
      choose(41);
      expect(products.getInvestmentConfiguration).toHaveBeenCalledWith(41);
      expect(products.getRateTemplate).toHaveBeenCalledWith(41);
      expect(component.phase()).toBe('PRODUCT_SELECTED');
      expect(control('amount').enabled).toBe(true);
      expect(control('termDays').disabled).toBe(true);
      control('amount').setValue('50');
      expect(component.amountError()).toBe('belowMinimum');
      expect(control('termDays').disabled).toBe(true);
      control('amount').setValue('1000.00');
      expect(component.phase()).toBe('AMOUNT_VALID');
      expect(control('termDays').enabled).toBe(true);
      control('termDays').setValue(0);
      expect(component.termValid()).toBe(false);
      control('termDays').setValue(90);
      expect(component.phase()).toBe('READY_TO_SIMULATE');
    });
    it('does not select a product automatically or allow an ineligible one', () => {
      create();
      expect(control('productId').value).toBeNull();
      choose(45, '1000.00', 90);
      expect(component.productComplete()).toBe(false);
      expect(control('amount').disabled).toBe(true);
      expect(component.readyToSimulate()).toBe(false);
    });
    it('uses a numeric control for Promissory Note terms and a finite list for CEDE', () => {
      create();
      choose(41, '1000.00');
      expect(component.termOptions()).toBeNull();
      control('termDays').setValue(1825);
      expect(component.termValid()).toBe(true);
      control('termDays').setValue(1826);
      expect(component.termValid()).toBe(false);
      choose(42, '5000.00');
      expect(component.termOptions()).toContain(90);
      expect(component.termOptions()).not.toContain(75);
      control('termDays').setValue(75);
      expect(component.termValid()).toBe(false);
      control('termDays').setValue(90);
      expect(component.termValid()).toBe(true);
    });
    it('limits terms to the projection horizon and clamps renewals only once a term is valid', () => {
      simulator.getSimulationTemplate.mockReturnValue(of({ ...simulationTemplateFixture, maximumHorizonDays: 1000 }));
      create();
      choose(42, '5000.00', 60);
      expect(component.maximumTermDays()).toBe(1000);
      control('automaticReinvestment').setValue(true);
      control('reinvestmentCount').setValue(3);
      control('termDays').setValue(null);
      expect(component.value()).toMatchObject({ automaticReinvestment: true, reinvestmentCount: 3 });
      // 600 days fits the horizon only once, so no renewal is possible.
      control('termDays').setValue(600);
      expect(component.value()).toMatchObject({ automaticReinvestment: false, reinvestmentCount: 1 });
    });
    it('keeps the policy maximum term when the horizon is longer', () => {
      create();
      choose(41, '1000.00');
      expect(component.maximumTermDays()).toBe(1825);
    });
    it('resets amount, term, options and results when the product changes', () => {
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      expect(component.result()).not.toBeNull();
      choose(42);
      expect(component.value().amount).toBe('');
      expect(component.value().termDays).toBeNull();
      expect(component.result()).toBeNull();
      expect(component.rules()?.productId).toBe(42);
    });
    it('invalidates the rate preview, result and request key when the amount or term changes', fakeAsync(() => {
      create();
      choose(41, '1000.00', 90);
      tick(RATE_PREVIEW_DELAY);
      expect(component.preview().status).toBe('READY');
      component.simulate();
      const firstKey = lastRequest().requestKey;
      control('amount').setValue('2000.00');
      expect(component.result()).toBeNull();
      expect(component.preview().status).toBe('LOADING');
      tick(RATE_PREVIEW_DELAY);
      expect(products.selectRate).toHaveBeenLastCalledWith(41, { amount: '2000.00', termDays: 90 });
      component.simulate();
      expect(lastRequest().requestKey).not.toBe(firstKey);
      control('termDays').setValue(120);
      expect(component.result()).toBeNull();
      tick(RATE_PREVIEW_DELAY);
    }));
    it('cancels an obsolete rate preview so it cannot replace a newer one', fakeAsync(() => {
      const first = new Subject<unknown>();
      const second = new Subject<unknown>();
      products.selectRate.mockReturnValueOnce(first).mockReturnValueOnce(second);
      create();
      choose(41, '1000.00', 90);
      tick(RATE_PREVIEW_DELAY);
      control('amount').setValue('2000.00');
      tick(RATE_PREVIEW_DELAY);
      first.next({ annualRatePercent: '1.000', version: 1, status: 'SELECTED_CONFIGURATION_ONLY' });
      expect(component.preview().status).toBe('LOADING');
      second.next({ annualRatePercent: '7.125', version: 3, status: 'SELECTED_CONFIGURATION_ONLY' });
      expect(component.preview()).toMatchObject({ status: 'READY', selection: { annualRatePercent: '7.125' } });
    }));
  });

  describe('options', () => {
    it('applies term-specific reinvestment limits and resets unsupported counts', () => {
      create();
      choose(42, '5000.00', 60);
      expect(component.reinvestmentMaximum()).toBe(3);
      control('automaticReinvestment').setValue(true);
      control('reinvestmentCount').setValue(3);
      expect(component.optionsValid()).toBe(true);
      control('termDays').setValue(90);
      expect(component.reinvestmentMaximum()).toBe(2);
      expect(component.value().reinvestmentCount).toBe(2);
      control('reinvestmentCount').setValue(3);
      expect(component.optionsValid()).toBe(false);
      control('reinvestmentCount').setValue(2);
      component.simulate();
      expect(lastRequest()).toMatchObject({
        automaticReinvestment: true,
        requestedReinvestmentCount: 2,
        interestPayoutMode: 'MONTHLY',
        capitalizationEnabled: false
      });
    });
    it('disables reinvestment when the policy does not allow it', () => {
      create();
      choose(41, '1000.00', 90);
      expect(component.reinvestmentMaximum()).toBe(0);
      expect(control('automaticReinvestment').disabled).toBe(true);
      expect(text()).toContain('Automatic reinvestment is not enabled for this product.');
    });
    it('sends payout and capitalization exactly as the product policy defines them', () => {
      create();
      choose(44, '1000.00', 90);
      control('automaticReinvestment').setValue(true);
      control('reinvestmentCount').setValue(1);
      component.simulate();
      expect(lastRequest()).toMatchObject({ capitalizationEnabled: true, interestPayoutMode: 'CAPITALIZE_ON_RENEWAL' });
    });
  });

  describe('simulation', () => {
    it('builds the exact BE-03 request from backend dates and exact decimal text', () => {
      create();
      choose(41, '999.990', 90);
      expect(component.amountError()).toBeNull();
      component.simulate();
      const request = lastRequest();
      expect(request).toEqual({
        productId: 41,
        investmentAmount: '999.990',
        termDays: 90,
        startDate: '2026-11-19',
        capitalizationEnabled: false,
        interestPayoutMode: 'AT_MATURITY',
        automaticReinvestment: false,
        requestedReinvestmentCount: 0,
        fundingContext: { mode: 'QUOTE_ONLY' },
        requestKey: expect.stringMatching(/^fe02-[0-9a-f]{32}$/)
      });
      expect(component.phase()).toBe('RESULT_AVAILABLE');
    });
    it('simulates without funds when the balance is insufficient or no Main Account exists', () => {
      simulator.fundingContext.mockReturnValue(of(mainAccount('5000.00')));
      create();
      choose(41, '10000.00', 90);
      expect(component.fundingAssessment()).toBe('INSUFFICIENT_FUNDS');
      expect(component.simulateLabel()).toBe('Investment.simulator.simulateWithoutFunds');
      expect(component.readyToSimulate()).toBe(true);
      component.simulate();
      expect(lastRequest().fundingContext).toEqual({ mode: 'QUOTE_ONLY' });
      expect(component.result()).not.toBeNull();

      simulator.fundingContext.mockReturnValue(of({ kind: 'NO_MAIN_ACCOUNT' }));
      component.retryFunding();
      expect(component.fundingAssessment()).toBe('NO_MAIN_ACCOUNT');
      expect(component.simulateLabel()).toBe('Investment.simulator.simulateWithoutFunds');
    });
    it('labels a covered balance as a plain simulation without claiming verified funding', () => {
      create();
      choose(41, '1000.00', 90);
      expect(component.fundingAssessment()).toBe('COVERED_UNVERIFIED');
      expect(component.simulateLabel()).toBe('Investment.simulator.simulate');
      expect(text()).toContain('funding eligibility is not verified');
    });
    it('retries the business date in place and keeps the entered amount and term', () => {
      products.getRateTemplate.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      create();
      choose(41, '1000.00', 90);
      expect(component.startDate()).toBeNull();
      expect(component.readyToSimulate()).toBe(false);
      const retry = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
        (button) => button.textContent?.trim() === 'Retry'
      )!;
      retry.click();
      fixture.detectChanges();
      expect(products.getRateTemplate).toHaveBeenCalledTimes(2);
      expect(component.startDate()).toBe(rateTemplateFixture.businessDate);
      expect(component.value()).toMatchObject({ amount: '1000.00', termDays: 90 });
      expect(component.readyToSimulate()).toBe(true);
    });
    it('blocks the simulation when the tenant business date is unavailable', () => {
      products.getRateTemplate.mockReturnValue(of({ ...rateTemplateFixture, businessDate: null } as RateTemplate));
      create();
      choose(41, '1000.00', 90);
      expect(component.startDateError()).toBe('Investment.simulator.startDateUnavailable');
      expect(component.readyToSimulate()).toBe(false);
      component.simulate();
      expect(simulator.createSimulation).not.toHaveBeenCalled();
      expect(component.error()).toBe('Investment.simulator.incomplete');
    });
    it('submits once while a request is in flight', () => {
      const pending = new Subject<SimulationResult>();
      simulator.createSimulation.mockReturnValue(pending);
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      component.simulate();
      expect(simulator.createSimulation).toHaveBeenCalledTimes(1);
      expect(component.phase()).toBe('SIMULATING');
      fixture.detectChanges();
      const button: HTMLButtonElement = fixture.nativeElement.querySelector('.simulate-action');
      expect(button.disabled).toBe(true);
    });
    it('drops a stale response after the scenario changes', () => {
      const pending = new Subject<SimulationResult>();
      simulator.createSimulation.mockReturnValue(pending);
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      const stale = lastRequest();
      control('amount').setValue('2000.00');
      pending.next(simulationResultFixture(stale));
      expect(component.result()).toBeNull();
      expect(component.simulating()).toBe(false);
    });
    it('discards a response that does not describe the requested scenario', () => {
      simulator.createSimulation.mockImplementation((request: SimulationRequest) =>
        of(simulationResultFixture({ ...request, termDays: 91 }))
      );
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      expect(component.result()).toBeNull();
      expect(component.error()).toBe('Investment.simulator.contextMismatch');
    });
    it('confirms an uncertain outcome by resending the identical idempotent request', () => {
      simulator.createSimulation.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 504 })));
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      expect(component.uncertain()).toBe(true);
      expect(component.simulateLabel()).toBe('Investment.simulator.confirmResult');
      expect(component.result()).toBeNull();
      const first = lastRequest();
      component.simulate();
      expect(simulator.createSimulation).toHaveBeenCalledTimes(2);
      expect(lastRequest()).toBe(first);
      expect(component.result()?.simulationId).toBe(simulationIdFixture);
    });
    it('never retries silently and uses a fresh key after a request-key conflict', () => {
      simulator.createSimulation.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      expect(simulator.createSimulation).toHaveBeenCalledTimes(1);
      expect(component.uncertain()).toBe(false);
      expect(component.error()).toBe('Investment.simulator.errors.conflict');
      expect(component.simulateLabel()).toBe('Investment.simulator.tryAgain');
      const first = lastRequest().requestKey;
      component.simulate();
      expect(lastRequest().requestKey).not.toBe(first);
    });
    it('renders backend validation details for a rejected scenario', () => {
      simulator.createSimulation.mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: {
                errors: [{ parameterName: 'termDays', defaultUserMessage: 'Term is outside configured bounds.' }]
              }
            })
        )
      );
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      fixture.detectChanges();
      const alert: HTMLElement = fixture.nativeElement.querySelector('[role="alert"]');
      expect(alert.textContent).toContain('rejected as invalid');
      expect(alert.textContent).toContain('termDays: Term is outside configured bounds.');
    });
    it('announces completion and moves focus to the projection heading', async () => {
      create();
      choose(41, '1000.00', 90);
      const stepper = fixture.debugElement.query(By.directive(MatStepper)).componentInstance as MatStepper;
      for (let step = 0; step < 4; step++) {
        stepper.next();
        fixture.detectChanges();
      }
      expect(stepper.selectedIndex).toBe(4);
      component.simulate();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(announcer.announce).toHaveBeenCalledWith('Simulation complete.', 'polite');
      expect(document.activeElement?.textContent?.trim()).toBe('Investment Projection');
    });
    it('shows partial projections without totals', () => {
      simulator.createSimulation.mockImplementation((request: SimulationRequest) =>
        of({ ...partialResultFixture(request), investmentType: 'CEDE' })
      );
      create();
      choose(42, '5000.00', 90);
      control('automaticReinvestment').setValue(true);
      control('reinvestmentCount').setValue(1);
      component.simulate();
      fixture.detectChanges();
      expect(component.result()?.status).toBe('PARTIAL_PROJECTION');
      expect(text()).toContain('Partial projection');
      expect(text()).toContain('Future rate unavailable');
    });
    it('starts another simulation without losing the customer context', () => {
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      component.generateAnother();
      expect(component.result()).toBeNull();
      expect(component.value().productId).toBeNull();
      expect(component.customer()?.id).toBe(7);
      expect(simulator.fundingContext).toHaveBeenCalledTimes(1);
    });
  });

  describe('customer changes', () => {
    it('clears results, product state and account context when the customer changes', () => {
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      component.viewSnapshot(simulationHistoryFixture[0]);
      simulator.fundingContext.mockReturnValue(of({ kind: 'NO_MAIN_ACCOUNT' }));
      setRoute('8', { id: 8, displayName: 'Second Customer' });
      expect(component.customer()?.id).toBe(8);
      expect(component.result()).toBeNull();
      expect(component.snapshot()).toBeNull();
      expect(component.value().productId).toBeNull();
      expect(component.product().status).toBe('IDLE');
      expect(simulator.fundingContext).toHaveBeenLastCalledWith(8);
      expect(component.fundingState()).toEqual({ kind: 'NO_MAIN_ACCOUNT' });
    });
    it('drops an in-flight simulation for the previous customer', () => {
      const pending = new Subject<SimulationResult>();
      simulator.createSimulation.mockReturnValue(pending);
      create();
      choose(41, '1000.00', 90);
      component.simulate();
      const request = lastRequest();
      setRoute('8', { id: 8, displayName: 'Second Customer' });
      pending.next(simulationResultFixture(request));
      expect(component.result()).toBeNull();
      expect(component.simulating()).toBe(false);
    });
  });

  describe('permissions and history', () => {
    it.each([
      'READ_INVESTMENT_PRODUCT_POLICY',
      'READ_INVESTMENT_SIMULATION',
      'CREATE_INVESTMENT_SIMULATION'
    ])('requires explicit %s permission for the contracting handoff', (permission) => {
      permissions = new Set([
        'ALL_FUNCTIONS_READ',
        'READ_INVESTMENT_APPLICATION',
        'CREATE_INVESTMENT_APPLICATION',
        'READ_INVESTMENT_PRODUCT_POLICY',
        'READ_INVESTMENT_SIMULATION',
        'CREATE_INVESTMENT_SIMULATION'
      ]);
      permissions.delete(permission);
      create();
      expect(component.canPrepareApplication(simulationResultFixture())).toBe(false);

      permissions.add(permission);
      expect(component.canPrepareApplication(simulationResultFixture())).toBe(true);
    });

    it('does not call BE-03 without simulation read permission', () => {
      permissions = new Set([
        'READ_FIXEDDEPOSITPRODUCT',
        'READ_INVESTMENT_PRODUCT_POLICY'
      ]);
      create();
      expect(component.templateState()).toBe('FORBIDDEN');
      expect(simulator.getSimulationTemplate).not.toHaveBeenCalled();
      expect(text()).toContain('You do not have permission to use the investment simulator.');
    });
    it('allows review but not creation without CREATE_INVESTMENT_SIMULATION', () => {
      permissions = new Set([
        'READ_FIXEDDEPOSITPRODUCT',
        'READ_INVESTMENT_PRODUCT_POLICY',
        'READ_INVESTMENT_RATE',
        'READ_INVESTMENT_SIMULATION'
      ]);
      create();
      expect(component.eligibility().get(41)?.reasons).toEqual(['simulationForbidden']);
      expect(text()).toContain('do not have permission to create simulations');
    });
    it('needs rate read permission for the backend business date', () => {
      permissions = new Set([
        'READ_FIXEDDEPOSITPRODUCT',
        'READ_INVESTMENT_PRODUCT_POLICY',
        'READ_INVESTMENT_SIMULATION',
        'CREATE_INVESTMENT_SIMULATION'
      ]);
      create();
      choose(41, '1000.00', 90);
      expect(products.getRateTemplate).not.toHaveBeenCalled();
      expect(component.startDateError()).toBe('Investment.simulator.startDateForbidden');
      expect(component.readyToSimulate()).toBe(false);
    });
    it('shows stored quotations read-only without recalculating them', () => {
      const stored = simulationResultFixture(undefined, {
        createdAtUtc: '2026-01-01T00:00:00Z',
        nativeProductSnapshot: { name: 'Name at calculation' }
      });
      simulator.getSimulation.mockReturnValue(of(stored));
      create();
      expect(simulator.getSimulationHistory).toHaveBeenCalledWith(0, 10);
      expect(component.history()).toEqual(simulationHistoryFixture);
      const created = fixture.nativeElement.querySelector('.simulation-history td.mat-column-created') as HTMLElement;
      // The configured date-time pattern applies in UTC, independent of the browser time zone.
      expect(created.textContent?.trim()).toBe('19 November 2026 15:04:05');
      component.viewSnapshot(simulationHistoryFixture[0]);
      fixture.detectChanges();
      expect(simulator.getSimulation).toHaveBeenCalledWith(simulationIdFixture);
      expect(simulator.createSimulation).not.toHaveBeenCalled();
      expect(component.snapshot()).toBe(stored);
      expect(text()).toContain('Stored Quotation');
      expect(text()).toContain('2026-01-01T00:00:00Z');
      expect(text()).toContain('Name at calculation');
    });
    it('retries a failed history read from the first page without permission to create quotations', () => {
      permissions = new Set([
        'READ_FIXEDDEPOSITPRODUCT',
        'READ_INVESTMENT_PRODUCT_POLICY',
        'READ_INVESTMENT_RATE',
        'READ_INVESTMENT_SIMULATION',
        'READ_INVESTMENT_SIMULATION_AUDIT'
      ]);
      simulator.getSimulationHistory.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      create();
      expect(component.historyError()).not.toBe('');
      simulator.getSimulationHistory.mockReturnValue(of(simulationHistoryFixture));
      expect(component.historyMore()).toBe(false);
      const history: HTMLElement = fixture.nativeElement.querySelector('.simulation-history');
      expect(history.textContent).not.toContain('Load more');
      Array.from(history.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'Retry')!
        .click();
      fixture.detectChanges();
      expect(simulator.getSimulationHistory).toHaveBeenLastCalledWith(0, 10);
      expect(component.history()).toEqual(simulationHistoryFixture);
      expect(component.historyError()).toBe('');
    });
    it('hides history without audit permission', () => {
      permissions = new Set([
        'READ_FIXEDDEPOSITPRODUCT',
        'READ_INVESTMENT_PRODUCT_POLICY',
        'READ_INVESTMENT_RATE',
        'READ_INVESTMENT_SIMULATION',
        'CREATE_INVESTMENT_SIMULATION'
      ]);
      create();
      expect(simulator.getSimulationHistory).not.toHaveBeenCalled();
      expect(text()).not.toContain('Your Recent Quotations');
    });
  });
});
