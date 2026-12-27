/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { EMPTY, Observable, Subject, of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { InvestmentAccessService } from '../investment-access.service';
import { CatalogEntry, PolicyConfiguration } from '../investment-product.models';
import { InvestmentProductService } from '../investment-product.service';
import { FundingState } from '../investment-simulator/investment-simulator.models';
import { InvestmentSimulatorService } from '../investment-simulator/investment-simulator.service';
import { InvestmentContractingComponent } from './investment-contracting.component';
import { ApplicationReadiness, InvestmentApplication } from './investment-contracting.models';
import { InvestmentContractingState } from './investment-contracting.state';
import { InvestmentEntriesStore } from './investment-entries.store';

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

  const session = [
    {
      provide: AuthenticationService,
      useValue: { getCredentials: () => ({ userId: 3 }), isAuthenticated$: of(true) }
    },
    { provide: SettingsService, useValue: { server: 'https://synthetic.test', tenantIdentifier: 'default' } }
  ];

  function fakeWorkflow(overrides: Record<string, unknown> = {}) {
    const application = signal<InvestmentApplication | null>(null);
    return {
      reset: jest.fn(),
      open: jest.fn(),
      save: jest.fn(),
      has: () => false,
      inScope: <T>(source: Observable<T>) => source,
      canRead: true,
      canCreate: true,
      canUpdate: true,
      saving: signal(false),
      issue: signal<string | null>(null),
      fields: signal<Record<string, string>>({}),
      latestApplication: signal<InvestmentApplication | null>(null),
      application,
      editable: computed(() => (application()?.applicationStatus ?? 'DRAFT') === 'DRAFT'),
      readiness: signal<ApplicationReadiness | null>(null),
      readinessError: signal(''),
      investmentError: signal(''),
      allocationError: signal(''),
      contractError: signal(''),
      template: signal(null),
      ...overrides
    };
  }

  it.each([
    'cancelled',
    'rejected'
  ])('opens beneficiaries in place when navigation is %s', async (outcome) => {
    const navigate = jest.fn();
    if (outcome === 'cancelled') navigate.mockResolvedValue(false);
    else navigate.mockRejectedValue(new Error('Route failed to load'));

    const workflow = fakeWorkflow({
      reconcileCreate: (accept: (application: InvestmentApplication) => void) => accept(draft)
    });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        ...session,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), data: {} } } },
        { provide: Router, useValue: { navigate, events: EMPTY, currentNavigation: (): null => null } },
        { provide: InvestmentContractingState, useValue: workflow },
        { provide: InvestmentAccessService, useValue: { has: () => false } },
        { provide: InvestmentProductService, useValue: {} },
        { provide: InvestmentSimulatorService, useValue: {} }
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
    expect(component.requestedApplication()).toBe(draft.applicationId);
    expect(component.step()).toBe(2);
  });

  describe('policy read failures', () => {
    const configuration = { validation: { policyValidated: true } } as PolicyConfiguration;
    const loaded: CatalogEntry = { native: { id: 40, name: 'Loaded product' }, configuration };
    const failed: CatalogEntry = { native: { id: 41, name: 'Failed product' }, error: 'Investment.unavailable' };

    function setup(catalogEntries: jest.Mock) {
      const workflow = fakeWorkflow();
      TestBed.configureTestingModule({
        imports: [TranslateModule.forRoot()],
        providers: [
          ...session,
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), data: {} } } },
          { provide: Router, useValue: { events: EMPTY, currentNavigation: (): null => null } },
          { provide: InvestmentContractingState, useValue: workflow },
          { provide: InvestmentAccessService, useValue: { has: () => false } },
          { provide: InvestmentProductService, useValue: { catalogEntries } },
          { provide: InvestmentSimulatorService, useValue: {} }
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

  describe('opening workflow', () => {
    const configuration = (validated: boolean): PolicyConfiguration =>
      ({
        policy: { minimumTermDays: 1, maximumTermDays: 90, termMultipleDays: 1 },
        nativeProduct: { currencyDigits: 2 },
        validation: { policyValidated: validated }
      }) as PolicyConfiguration;
    const entry = (id: number, overrides: Partial<CatalogEntry> = {}): CatalogEntry => ({
      native: { id, name: 'Synthetic product ' + id },
      configuration: configuration(true),
      rateStatus: 'APPROVED_EFFECTIVE',
      ...overrides
    });
    const readiness = (submissionBlockers: string[]): ApplicationReadiness => ({
      applicationId: draft.applicationId,
      applicationRevision: 1,
      readyForSubmission: !submissionBlockers.length,
      readyForApproval: false,
      readyForActivation: false,
      readyForFunding: false,
      submissionBlockers,
      approvalBlockers: [],
      blockers: []
    });

    function setup(applicationId?: string, funding: FundingState = { kind: 'NO_MAIN_ACCOUNT' }) {
      const workflow = fakeWorkflow();
      const fundingContext = jest.fn(() => of(funding));
      TestBed.configureTestingModule({
        imports: [TranslateModule.forRoot()],
        providers: [
          ...session,
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                paramMap: convertToParamMap({ clientId: '7', ...(applicationId ? { applicationId } : {}) }),
                data: { clientViewData: { id: 7, displayName: 'Synthetic customer', active: true } }
              }
            }
          },
          { provide: Router, useValue: { events: EMPTY, currentNavigation: (): null => null } },
          { provide: InvestmentContractingState, useValue: workflow },
          { provide: InvestmentAccessService, useValue: { has: () => false } },
          { provide: InvestmentProductService, useValue: {} },
          { provide: InvestmentSimulatorService, useValue: { fundingContext } }
        ]
      });
      TestBed.overrideComponent(InvestmentContractingComponent, { set: { template: '', providers: [] } });
      const create = () => {
        const fixture = TestBed.createComponent(InvestmentContractingComponent);
        fixture.detectChanges();
        return { fixture, component: fixture.componentInstance };
      };
      return { workflow, fundingContext, create, ...create() };
    }

    it('offers only products with a validated policy and an effective rate, plus the saved product', () => {
      const { component, workflow } = setup();
      const saved = entry(41, { rateStatus: 'DRAFT' });
      component.catalog.set([
        entry(40),
        saved,
        entry(42, { configuration: configuration(false) }),
        entry(43, { configuration: undefined }),
        // A native deposit without any investment policy, whose empty policy raises no validation issue.
        entry(44, { configuration: { ...configuration(true), policy: null }, rateStatus: undefined })
      ]);
      expect(component.selectable().map(({ native }) => native.id)).toEqual([40]);

      workflow.application.set(draft);
      expect(component.selectable().map(({ native }) => native.id)).toEqual([
        40,
        41
      ]);
    });

    it('asks for a Main Account only while none can fund the investment', () => {
      const { component } = setup();
      expect(component.needsMainAccount()).toBe(true);
      component.funding.set({ kind: 'LOADING' });
      expect(component.needsMainAccount()).toBe(false);
      component.funding.set({ kind: 'UNAVAILABLE', error: 'Investment.unavailable' });
      expect(component.needsMainAccount()).toBe(false);
    });

    it('reads the funding context again after an account was linked', () => {
      const { component, fundingContext } = setup();
      component.form.controls.fundingAccountId.setValue(99);
      component.mainAccountLinked();
      expect(component.form.controls.fundingAccountId.value).toBeNull();
      expect(fundingContext).toHaveBeenCalledTimes(2);
    });

    it('restores the entries of an unsaved application once, for the same customer only', () => {
      const { component, create } = setup();
      component.form.patchValue({ investmentAmount: '10000.01', termDays: 90, fundingAccountId: 18 });
      component.form.markAsDirty();
      component.keepEntries();
      expect(component.dirty).toBe(false);
      expect(TestBed.inject(InvestmentEntriesStore).take(8)).toBeNull();

      const restored = create().component;
      expect(restored.form.getRawValue()).toMatchObject({ investmentAmount: '10000.01', termDays: 90 });
      // The Main Account is always read again from the backend.
      expect(restored.form.controls.fundingAccountId.value).toBeNull();
      expect(restored.bannerMessage()).toBe('Investment.contracting.entriesRestored');
      expect(restored.dirty).toBe(true);

      expect(create().component.form.controls.investmentAmount.value).toBe('');
    });

    it.each([
      {
        blockers: [
          'BENEFICIARIES_REQUIRED',
          'CONTRACTING_PREREQUISITES_UNAVAILABLE'
        ],
        step: 2
      },
      { blockers: ['CONTRACT_DOCUMENT_REQUIRED'], step: 3 },
      { blockers: ['START_DATE_PASSED'], step: 4 },
      { blockers: [], step: 4 }
    ])('opens a resumed draft at step $step for $blockers', ({ blockers, step }) => {
      const { component, workflow, fixture } = setup(draft.applicationId);
      workflow.application.set(draft);
      fixture.detectChanges();
      expect(component.step()).toBe(0);
      workflow.readiness.set(readiness(blockers));
      fixture.detectChanges();
      expect(component.step()).toBe(step);

      // Later refreshes never move the user.
      component.step.set(1);
      workflow.readiness.set(readiness([]));
      fixture.detectChanges();
      expect(component.step()).toBe(1);
    });

    it('shows the steps only once it knows where the user continues', () => {
      const { component, workflow, fixture } = setup(draft.applicationId);
      workflow.application.set(draft);
      fixture.detectChanges();
      expect(component.landed()).toBe(false);
      workflow.readinessError.set('Investment.unavailable');
      fixture.detectChanges();
      expect(component.landed()).toBe(true);
      expect(component.step()).toBe(2);
    });

    it('locks the terms of a submitted application and shows its authorization step', () => {
      const { component, workflow, fixture } = setup(draft.applicationId);
      workflow.application.set({ ...draft, applicationStatus: 'PENDING_AUTHORIZATION' });
      workflow.readiness.set(readiness(['BENEFICIARIES_REQUIRED']));
      fixture.detectChanges();
      expect(component.canEdit()).toBe(false);
      expect(component.saveEnabled()).toBe(false);
      expect(component.step()).toBe(4);
    });

    it.each([
      'readinessError',
      'investmentError',
      'allocationError',
      'contractError'
    ] as const)('reports %s outside the steps it locks unless a write has to be reconciled first', (failed) => {
      const { component, workflow } = setup(draft.applicationId);
      workflow[failed].set('Investment.unavailable');
      expect(component.detailsError()).toBe('');
      workflow.application.set(draft);
      expect(component.detailsError()).toBe('Investment.unavailable');
      workflow.issue.set('submission');
      expect(component.detailsError()).toBe('');
    });

    it('never treats a step as complete while its readiness is unknown', () => {
      const { component, workflow } = setup(draft.applicationId);
      workflow.application.set(draft);
      expect(component.beneficiariesDone()).toBe(false);
      expect(component.contractDone()).toBe(false);
      workflow.readiness.set(readiness(['CONTRACT_STALE']));
      expect(component.beneficiariesDone()).toBe(true);
      expect(component.contractDone()).toBe(false);
      workflow.readiness.set(readiness([]));
      expect(component.contractDone()).toBe(true);
    });

    it.each([
      'RATE_SELECTION_CHANGED',
      'PRODUCT_CONFIGURATION_CHANGED'
    ])('marks saved terms as outdated for %s until they are saved again', (code) => {
      const { component, workflow } = setup(draft.applicationId);
      workflow.application.set(draft);
      workflow.readiness.set(readiness([]));
      expect(component.termsOutdated()).toBe(false);
      workflow.readiness.set(readiness([code]));
      expect(component.termsOutdated()).toBe(true);
    });
  });
});
