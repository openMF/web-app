/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { EMPTY, Observable, Subject, of } from 'rxjs';
import { InvestmentAccessService } from '../investment-access.service';
import { CatalogEntry, PolicyConfiguration } from '../investment-product.models';
import { InvestmentProductService } from '../investment-product.service';
import { InvestmentSimulatorService } from '../investment-simulator/investment-simulator.service';
import { InvestmentReferenceStore } from '../investment-management/investment-reference.store';
import { InvestmentContractingComponent } from './investment-contracting.component';
import { InvestmentApplication } from './investment-contracting.models';
import { InvestmentContractingState } from './investment-contracting.state';

describe('InvestmentContractingComponent', () => {
  const draft: InvestmentApplication = {
    applicationId: '0b8f8c1e-6a3b-4f61-9d0e-2a4c5b6d7e8f',
    revision: 1,
    request: {
      clientId: 7,
      productId: 41,
      investmentAmount: '10000.01',
      termDays: 90,
      requestedStartDate: '2026-11-19',
      fundingAccountId: 18,
      interestPayoutMode: 'AT_MATURITY',
      capitalizationEnabled: false,
      automaticReinvestment: false,
      requestedReinvestmentCount: 0
    },
    investmentType: 'PROMISSORY_NOTE',
    currencyCode: 'USD',
    applicationStatus: 'DRAFT',
    fundingStatus: 'NOT_STARTED',
    policyRevision: 1,
    createdAtUtc: '2026-11-19T15:00:00Z',
    updatedAtUtc: '2026-11-19T15:00:00Z'
  };

  it.each([
    'cancelled',
    'rejected'
  ])('opens beneficiaries in place when navigation is %s', async (outcome) => {
    const navigate = jest.fn();
    const remember = jest.fn();
    if (outcome === 'cancelled') navigate.mockResolvedValue(false);
    else navigate.mockRejectedValue(new Error('Route failed to load'));

    const workflow = {
      reset: jest.fn(),
      has: () => false,
      saving: signal(false),
      issue: signal(null),
      fields: signal({}),
      latestApplication: signal(null),
      application: signal<InvestmentApplication | null>(null),
      reconcileCreate: (accept: (application: InvestmentApplication) => void) => accept(draft)
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), data: {} } } },
        { provide: Router, useValue: { navigate, events: EMPTY, currentNavigation: (): null => null } },
        { provide: InvestmentContractingState, useValue: workflow },
        { provide: InvestmentAccessService, useValue: { has: () => false } },
        { provide: InvestmentProductService, useValue: {} },
        { provide: InvestmentSimulatorService, useValue: {} },
        { provide: InvestmentReferenceStore, useValue: { remember } }
      ]
    });
    TestBed.overrideComponent(InvestmentContractingComponent, { set: { template: '', providers: [] } });
    const fixture = TestBed.createComponent(InvestmentContractingComponent);
    const component = fixture.componentInstance;
    component.customer.set({ id: 7, active: true, displayName: 'Synthetic customer' });

    component.reconcileCreate();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(
      [
        '/clients',
        7,
        'investment-contracting',
        draft.applicationId
      ],
      {
        replaceUrl: true,
        info: { draftSaved: true }
      }
    );
    expect(workflow.application()).toBe(draft);
    // The verified draft becomes discoverable from the FE-04 investment portfolio.
    expect(remember).toHaveBeenCalledWith(7, draft.applicationId);
    expect(component.requestedApplication()).toBe(draft.applicationId);
    expect(component.step()).toBe(2);
  });

  describe('policy read failures', () => {
    const configuration = { validation: { policyValidated: true } } as PolicyConfiguration;
    const loaded: CatalogEntry = { native: { id: 40, name: 'Loaded product' }, configuration };
    const failed: CatalogEntry = { native: { id: 41, name: 'Failed product' }, error: 'Investment.unavailable' };

    function setup(catalogEntries: jest.Mock) {
      const workflow = {
        reset: jest.fn(),
        has: () => false,
        inScope: <T>(source: Observable<T>) => source,
        saving: signal(false),
        issue: signal(null),
        fields: signal({}),
        latestApplication: signal(null),
        application: signal<InvestmentApplication | null>(null)
      };
      TestBed.configureTestingModule({
        imports: [TranslateModule.forRoot()],
        providers: [
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), data: {} } } },
          { provide: Router, useValue: { events: EMPTY, currentNavigation: (): null => null } },
          { provide: InvestmentContractingState, useValue: workflow },
          { provide: InvestmentAccessService, useValue: { has: () => false } },
          { provide: InvestmentProductService, useValue: { catalogEntries } },
          { provide: InvestmentSimulatorService, useValue: {} },
          { provide: InvestmentReferenceStore, useValue: { remember: jest.fn() } }
        ]
      });
      TestBed.overrideComponent(InvestmentContractingComponent, { set: { template: '', providers: [] } });
      const component = TestBed.createComponent(InvestmentContractingComponent).componentInstance;
      component.catalog.set([
        loaded,
        failed
      ]);
      return component;
    }

    it('lists failed policies and retries only those, keeping loaded products', () => {
      const recovered: CatalogEntry = { native: failed.native, configuration };
      const catalogEntries = jest.fn(() => of([recovered]));
      const component = setup(catalogEntries);
      expect(component.policyFailures()).toEqual([failed]);

      component.retryPolicies();

      expect(catalogEntries).toHaveBeenCalledWith([failed.native]);
      expect(component.catalog()).toEqual([
        loaded,
        recovered
      ]);
      expect(component.policyFailures()).toEqual([]);
      expect(component.policyRetrying()).toBe(false);
    });

    it('keeps a product retryable when its policy read fails again', () => {
      const stillFailing: CatalogEntry = { native: failed.native, error: 'Investment.requestFailed' };
      const component = setup(jest.fn(() => of([stillFailing])));

      component.retryPolicies();

      expect(component.catalog()).toEqual([
        loaded,
        stillFailing
      ]);
      expect(component.policyFailures()).toEqual([stillFailing]);
      expect(component.policyRetrying()).toBe(false);
    });

    it('ignores retry while a policy retry is in flight', () => {
      const pending = new Subject<CatalogEntry[]>();
      const catalogEntries = jest.fn(() => pending);
      const component = setup(catalogEntries);

      component.retryPolicies();
      component.retryPolicies();

      expect(component.policyRetrying()).toBe(true);
      expect(catalogEntries).toHaveBeenCalledTimes(1);
      pending.next([{ native: failed.native, configuration }]);
      pending.complete();
      expect(component.policyRetrying()).toBe(false);
    });
  });
});
