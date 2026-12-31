/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgTemplateOutlet } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatStepper, MatStepperModule } from '@angular/material/stepper';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription, catchError, filter, finalize, map, of, switchMap, take } from 'rxjs';
import { environment } from 'environments/environment';
import { MainAccountCandidatesComponent } from 'app/clients/clients-view/account-management/main-account-candidates.component';
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import {
  InvestmentAccessService,
  canDiscoverContractingProducts,
  canRepriceContractingQuotation,
  confirmInvestmentDiscard
} from '../investment-access.service';
import { InvestmentCodePipe, InvestmentFeedbackComponent } from '../investment-feedback.component';
import { InvestmentProductAvailabilityComponent } from '../investment-product-availability.component';
import { InvestmentProductService, investmentError } from '../investment-product.service';
import { CatalogEntry } from '../investment-product.models';
import { InvestmentFundingContextComponent } from '../investment-simulator/investment-funding-context.component';
import {
  InvestmentSimulationResultComponent,
  SimulationMoneyPipe
} from '../investment-simulator/investment-simulation-result.component';
import { FundingState, SimulationResult } from '../investment-simulator/investment-simulator.models';
import { InvestmentSimulatorService } from '../investment-simulator/investment-simulator.service';
import {
  amountIssue,
  fundingAssessment,
  isSimulationId,
  productRules,
  termIssue
} from '../investment-simulator/investment-simulator-validation';
import { InvestmentBeneficiariesComponent } from './investment-beneficiaries.component';
import { InvestmentContractFactsComponent } from './investment-contract-facts.component';
import { InvestmentContractReviewComponent } from './investment-contract-review.component';
import { InvestmentContractingBlockersComponent } from './investment-contracting-blockers.component';
import { InvestmentReadinessComponent } from './investment-readiness.component';
import { ApplicationInput, InvestmentApplication } from './investment-contracting.models';
import { InvestmentContractingState } from './investment-contracting.state';
import { InvestmentEntriesStore } from './investment-entries.store';
import { InvestmentUnfinishedComponent } from './investment-unfinished.component';
import {
  APPLICATION_HORIZON_DAYS,
  fundingIssue,
  matchesQuotation,
  permittedRenewals,
  quoteCurrent,
  validStartDate
} from './investment-contracting-validation';

interface ContractingNavigationInfo {
  quotation?: { clientId: number; simulationId: string };
  draftSaved?: boolean;
}

@Component({
  selector: 'mifosx-investment-contracting',
  imports: [
    ReactiveFormsModule,
    TranslateModule,
    RouterLink,
    NgTemplateOutlet,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatStepperModule,
    InvestmentCodePipe,
    InvestmentFeedbackComponent,
    InvestmentFundingContextComponent,
    InvestmentSimulationResultComponent,
    InvestmentBeneficiariesComponent,
    InvestmentContractReviewComponent,
    InvestmentContractingBlockersComponent,
    InvestmentReadinessComponent,
    InvestmentContractFactsComponent,
    InvestmentProductAvailabilityComponent,
    InvestmentUnfinishedComponent,
    MainAccountCandidatesComponent,
    SimulationMoneyPipe
  ],
  providers: [InvestmentContractingState],
  templateUrl: './investment-contracting.component.html',
  styleUrl: './investment-contracting.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'beforeUnload($event)' }
})
export class InvestmentContractingComponent {
  readonly workflow = inject(InvestmentContractingState);
  private readonly access = inject(InvestmentAccessService);
  private readonly products = inject(InvestmentProductService);
  private readonly simulator = inject(InvestmentSimulatorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly entries = inject(InvestmentEntriesStore);
  private readonly beneficiaries = viewChild(InvestmentBeneficiariesComponent);
  private readonly stepper = viewChild(MatStepper);

  readonly orientation = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 959px)')
      .pipe(map((result) => (result.matches ? ('vertical' as const) : ('horizontal' as const)))),
    { initialValue: 'vertical' }
  );
  readonly customer = signal<{ id: number; displayName: string; active: boolean } | null>(null);
  readonly requestedApplication = signal<string | null>(null);
  readonly routeError = signal('');
  readonly catalog = signal<CatalogEntry[]>([]);
  readonly catalogLoading = signal(false);
  private readonly catalogSettled = toObservable(this.catalogLoading).pipe(filter(() => !this.catalogLoading()));
  readonly catalogError = signal('');
  /** Products whose policy read failed. They stay listed so only they are retried. */
  readonly policyFailures = computed(() => this.catalog().filter((entry) => !!entry.error));
  readonly policyRetrying = signal(false);
  readonly funding = signal<FundingState>({ kind: 'NO_CUSTOMER' });
  readonly businessDate = signal<string | null>(null);
  readonly quotation = signal<SimulationResult | null>(null);
  readonly quoteState = signal<'none' | 'loading' | 'current' | 'stale'>('none');
  readonly step = signal(0);
  readonly bannerMessage = signal('');
  readonly applicationFields = [
    'clientId',
    'productId',
    'investmentAmount',
    'termDays',
    'requestedStartDate',
    'interestPayoutMode',
    'capitalizationEnabled',
    'automaticReinvestment',
    'requestedReinvestmentCount',
    'simulationId'
  ];
  private routeKey = '';
  private quoteRead?: Subscription;
  private quoteId: string | null = null;
  private policyRead?: Subscription;
  private fundingRead?: Subscription;
  private dateRead?: Subscription;
  private quoteInvalidated = false;
  /** False until an opened application was shown at the first step that still needs work. */
  readonly landed = signal(true);

  readonly form;
  private readonly edited = signal(false);
  readonly value;
  readonly selected = computed(() => this.catalog().find((entry) => entry.native.id === this.value().productId));
  readonly rules = computed(() => productRules(this.selected()?.configuration));
  readonly renewals = computed(() => (this.rules() ? permittedRenewals(this.rules()!, this.value().termDays) : 0));
  readonly amountError = computed(() => this.rules() && amountIssue(this.value().investmentAmount, this.rules()!));
  readonly termInvalid = computed(
    () => !this.rules() || termIssue(this.value().termDays, this.rules()!, APPLICATION_HORIZON_DAYS)
  );
  readonly dateInvalid = computed(() => !validStartDate(this.value().requestedStartDate, this.businessDate()));
  readonly renewalInvalid = computed(() => {
    const { automaticReinvestment, requestedReinvestmentCount } = this.value();
    return (
      automaticReinvestment &&
      (!Number.isSafeInteger(requestedReinvestmentCount) ||
        requestedReinvestmentCount < 1 ||
        requestedReinvestmentCount > this.renewals())
    );
  });
  readonly canDiscover = canDiscoverContractingProducts(this.access);
  readonly canQuote = this.canDiscover && canRepriceContractingQuotation(this.access);
  readonly canEdit = computed(
    () =>
      !!this.customer()?.active &&
      this.canDiscover &&
      this.workflow.editable() &&
      (this.workflow.application() ? this.workflow.canUpdate : this.workflow.canCreate)
  );
  readonly writesBlocked = computed(
    () => this.workflow.saving() || !!this.workflow.issue() || !!this.workflow.latestApplication()
  );
  readonly summaryValid = computed(() => {
    const rules = this.rules();
    const template = this.workflow.template();
    return (
      !!rules &&
      !!template?.investmentTypes.includes(rules.investmentType) &&
      template.interestPayoutModes.includes(rules.policy.interestPayoutMode) &&
      !!this.selected()?.configuration?.validation?.policyValidated &&
      !this.amountError() &&
      !this.termInvalid() &&
      !this.dateInvalid() &&
      !this.renewalInvalid()
    );
  });
  readonly fundingBlocker = computed(() => fundingIssue(this.funding(), this.customer()?.id, this.rules()));
  readonly safeFunding = computed<FundingState>(() => {
    const state = this.funding();
    return state.kind === 'AVAILABLE' && this.fundingBlocker() === 'MAIN_ACCOUNT_UNAVAILABLE'
      ? { kind: 'UNAVAILABLE', error: 'Investment.simulator.funding.ownershipFailed' }
      : state;
  });
  readonly fundingAssessment = computed(() => {
    const funding = this.safeFunding();
    return funding.kind === 'AVAILABLE' && !this.fundingBlocker()
      ? null
      : fundingAssessment(funding, null, this.rules()?.currencyCode ?? null);
  });
  readonly saveEnabled = computed(() => {
    const state = this.safeFunding();
    return (
      this.canEdit() &&
      !this.writesBlocked() &&
      this.summaryValid() &&
      this.quoteState() !== 'loading' &&
      !this.fundingBlocker() &&
      state.kind === 'AVAILABLE' &&
      state.account.id === this.value().fundingAccountId
    );
  });
  /** Products with a validated policy; without a published rate there is nothing to select. */
  readonly selectable = computed(() =>
    this.catalog().filter(
      (entry) =>
        entry.native.id === this.workflow.application()?.request.productId ||
        (!!productRules(entry.configuration) &&
          entry.configuration?.validation?.policyValidated &&
          (entry.rateStatus === undefined || entry.rateStatus === 'APPROVED_EFFECTIVE'))
    )
  );
  /** The saved terms no longer match the product; saving them again applies the current rate and rules. */
  readonly termsOutdated = computed(
    () =>
      this.workflow.editable() &&
      !!this.workflow
        .readiness()
        ?.submissionBlockers.some(
          (code) => code === 'RATE_SELECTION_CHANGED' || code === 'PRODUCT_CONFIGURATION_CHANGED'
        )
  );
  readonly canSave = computed(
    () => this.saveEnabled() && (!this.workflow.application() || this.edited() || this.termsOutdated())
  );
  /** Shown until the account is linked, and for a linked account that cannot fund the investment. */
  readonly needsMainAccount = computed(() => {
    const funding = this.funding();
    return funding.kind === 'NO_MAIN_ACCOUNT' || (funding.kind === 'AVAILABLE' && !!this.fundingBlocker());
  });
  readonly beneficiariesDone = computed(
    () => !this.workflow.editable() || this.cleared('BENEFICIARIES_REQUIRED', 'BENEFICIARY_ALLOCATION_INCOMPLETE')
  );
  readonly contractDone = computed(
    () =>
      !this.workflow.editable() ||
      (this.beneficiariesDone() &&
        this.cleared(
          'CONTRACTING_PREREQUISITES_UNAVAILABLE',
          'CONTRACT_REQUIRED',
          'CONTRACT_STALE',
          'CONTRACT_DOCUMENT_REQUIRED'
        ))
  );
  /** Steps stay locked while their details are unknown, so a failed read is reported and retried outside them. */
  readonly detailsError = computed(() =>
    this.workflow.application() && !this.workflow.issue()
      ? this.workflow.readinessError() ||
        this.workflow.investmentError() ||
        this.workflow.allocationError() ||
        this.workflow.contractError()
      : ''
  );
  readonly confirmedQuote = computed(() => (this.quoteState() === 'current' ? this.quotation() : null));
  readonly productName = computed(() => {
    const productId = this.workflow.application()?.request.productId;
    return this.catalog().find((entry) => entry.native.id === productId)?.native.name ?? null;
  });

  constructor() {
    const fb = inject(FormBuilder);
    this.form = fb.group({
      productId: fb.control<number | null>(null, Validators.required),
      investmentAmount: fb.nonNullable.control('', Validators.required),
      termDays: fb.control<number | null>(null, Validators.required),
      requestedStartDate: fb.nonNullable.control('', Validators.required),
      automaticReinvestment: fb.nonNullable.control(false),
      requestedReinvestmentCount: fb.control<number | null>(0),
      fundingAccountId: fb.control<number | null>(null, Validators.required)
    });
    this.value = signal(this.form.getRawValue());
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const previousProduct = this.value().productId;
      this.syncForm();
      this.edited.set(this.form.dirty);
      if (this.value().productId !== previousProduct) this.loadBusinessDate();
      const quote = this.quotation();
      const input = this.investmentInput();
      if (quote && (!input || !matchesQuotation(quote, input))) {
        this.quoteInvalidated = true;
        this.quoteRead?.unsubscribe();
        this.quoteState.set('stale');
      }
    });
    effect(() => {
      const unavailable = this.catalogLoading();
      if (this.writesBlocked()) this.form.disable({ emitEvent: false });
      else {
        this.form.enable({ emitEvent: false });
        if (unavailable) this.form.controls.productId.disable({ emitEvent: false });
      }
    });
    effect(() => {
      const errors = this.workflow.fields();
      if (errors['simulationId'] && this.quoteState() === 'current') {
        this.quoteInvalidated = true;
        this.quotation.set(null);
        this.quoteState.set('stale');
      }
      if (this.applicationFields.some((field) => errors[field])) this.goTo(0);
    });
    effect(() => {
      const application = this.workflow.application();
      if (this.landed() || !application || !(this.workflow.readiness() || this.workflow.readinessError())) return;
      this.landed.set(true);
      this.goTo(this.firstOpenStep());
    });
    this.enter();
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.enter();
      });
    this.destroyRef.onDestroy(() => this.workflow.reset());
  }

  get busy(): boolean {
    return this.workflow.saving() || this.workflow.issue() === 'create';
  }

  get dirty(): boolean {
    return this.form.dirty || !!this.beneficiaries()?.dirty || !!this.workflow.issue();
  }

  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty || this.busy) event.preventDefault();
  }

  /** Moves the stepper after the change that unlocked the step has been rendered. */
  goTo(step: number): void {
    this.step.set(step);
    afterNextRender(
      () => {
        const stepper = this.stepper();
        if (!stepper) return;
        stepper.selectedIndex = step;
        // A step whose prerequisites are not met stays locked.
        this.step.set(stepper.selectedIndex);
      },
      { injector: this.injector }
    );
  }

  /** Called when a link leads to another screen: the entries of an unsaved application wait for the user's return. */
  keepEntries(): void {
    const customer = this.customer();
    if (!customer || this.workflow.application() || !this.form.dirty) return;
    const { fundingAccountId: _, ...entries } = this.form.getRawValue();
    this.entries.keep(customer.id, entries);
    this.form.markAsPristine();
  }

  mainAccountLinked(): void {
    this.form.controls.fundingAccountId.reset();
    this.loadFunding();
  }

  retryInitialization(): void {
    if (!this.writesBlocked()) {
      this.workflow.open(this.requestedApplication(), (application) => this.applyApplication(application));
      if (this.canDiscover) this.loadCatalog();
      this.loadFunding();
    }
  }

  /** Re-reads only the failed policies and merges them in place; loaded products are kept as they are. */
  retryPolicies(): void {
    const failed = this.policyFailures();
    if (!failed.length || this.catalogLoading() || this.policyRetrying()) return;
    this.policyRetrying.set(true);
    this.policyRead = this.workflow
      .inScope(this.products.catalogEntries(failed.map((entry) => entry.native)))
      .pipe(finalize(() => this.policyRetrying.set(false)))
      .subscribe((entries) => {
        const retried = new Map(
          entries.map((entry) => [
            entry.native.id,
            entry
          ])
        );
        this.catalog.update((catalog) => catalog.map((entry) => retried.get(entry.native.id) ?? entry));
        const productId = this.value().productId;
        // A quotation marked stale only because its product policy was missing is checked again.
        if (
          productId &&
          retried.get(productId)?.configuration &&
          this.quoteId &&
          this.quoteState() === 'stale' &&
          !this.quoteInvalidated
        )
          this.loadQuote(this.quoteId, false);
      });
  }

  loadFunding(): void {
    this.fundingRead?.unsubscribe();
    const client = this.customer();
    if (client)
      this.fundingRead = this.workflow.inScope(this.simulator.fundingContext(client.id)).subscribe((funding) => {
        this.funding.set(funding);
        // A customer has one Main Account, so the verified one is the only possible source.
        if (funding.kind === 'AVAILABLE' && !this.fundingBlocker() && !this.workflow.application()) {
          this.form.controls.fundingAccountId.setValue(funding.account.id, { emitEvent: false });
          this.syncForm();
        }
      });
  }

  save(): void {
    this.form.markAllAsTouched();
    const customer = this.customer();
    const input = this.investmentInput();
    const state = this.safeFunding();
    if (!customer || !input || !this.saveEnabled() || state.kind !== 'AVAILABLE' || !this.canSave()) return;
    const quote = this.confirmedQuote();
    this.workflow.save(
      {
        ...input,
        clientId: customer.id,
        fundingAccountId: state.account.id,
        ...(quote && matchesQuotation(quote, input) ? { simulationId: quote.simulationId! } : {})
      },
      (application) => this.acceptSave(application)
    );
  }

  reconcileCreate(): void {
    this.workflow.reconcileCreate((application) => this.acceptSave(application));
  }

  acceptLatest(): void {
    if (!this.workflow.latestApplication()) return;
    const apply = () => {
      const latest = this.workflow.acceptLatest();
      if (latest) this.applyApplication(latest);
    };
    if (this.form.dirty || this.beneficiaries()?.dirty) {
      confirmInvestmentDiscard(this.dialog, this.translate)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((ok) => {
          if (ok) {
            this.beneficiaries()?.discard();
            apply();
          }
        });
    } else apply();
  }

  detachQuote(): void {
    this.quoteRead?.unsubscribe();
    this.quoteInvalidated = true;
    this.quotation.set(null);
    this.quoteState.set('none');
    this.form.markAsDirty();
    this.edited.set(true);
    this.syncForm();
  }

  private enter(): void {
    const route = this.route.snapshot;
    const id = Number(route.paramMap.get('clientId'));
    const applicationId = route.paramMap.get('applicationId');
    const client = route.data['clientViewData'];
    const key = id + '/' + (applicationId ?? '');
    if (this.routeKey === key) return;
    this.routeKey = key;
    this.workflow.reset();
    this.routeError.set('');
    this.customer.set(null);
    this.requestedApplication.set(applicationId);
    this.catalog.set([]);
    this.catalogError.set('');
    this.catalogLoading.set(false);
    this.policyRead?.unsubscribe();
    this.policyRetrying.set(false);
    this.funding.set({ kind: 'NO_CUSTOMER' });
    this.businessDate.set(null);
    this.quotation.set(null);
    this.quoteState.set('none');
    this.quoteId = null;
    this.quoteInvalidated = false;
    this.form.reset(undefined, { emitEvent: false });
    this.edited.set(false);
    this.beneficiaries()?.discard();
    this.syncForm();
    const info = this.router.currentNavigation()?.extras.info as ContractingNavigationInfo | undefined;
    this.bannerMessage.set(info?.draftSaved ? 'Investment.contracting.draftSaved' : '');
    this.step.set(0);
    if (this.stepper()) this.stepper()!.selectedIndex = 0;
    this.landed.set(!applicationId);
    if (!positiveId(id) || client?.id !== id) {
      this.routeError.set('Investment.simulator.customerUnverified');
      return;
    }
    if (applicationId && !isSimulationId(applicationId)) {
      this.routeError.set('Investment.contracting.invalidId');
      return;
    }
    if (!this.workflow.canRead) {
      this.routeError.set('Investment.forbidden');
      return;
    }
    this.customer.set({
      id,
      displayName: environment.complianceHideClientData ? '' : (client.displayName ?? ''),
      active: client.active === true || client.status?.id === 300
    });
    this.workflow.reset(id);
    this.workflow.open(applicationId, (application) => this.applyApplication(application));
    this.loadFunding();
    if (this.canDiscover) this.loadCatalog();
    const quote = info?.quotation;
    if (!applicationId && this.canQuote && quote?.clientId === id && isSimulationId(quote.simulationId)) {
      this.loadQuote(quote.simulationId, true);
      return;
    }
    const kept = applicationId ? null : this.entries.take(id);
    if (kept) {
      this.form.patchValue(kept, { emitEvent: false });
      this.form.markAsDirty();
      this.edited.set(true);
      this.syncForm();
      this.loadBusinessDate();
      this.bannerMessage.set('Investment.contracting.entriesRestored');
    }
  }

  private cleared(...codes: string[]): boolean {
    const blockers = this.workflow.readiness()?.submissionBlockers;
    return !!blockers && !codes.some((code) => blockers.includes(code));
  }

  private firstOpenStep(): number {
    if (!this.workflow.editable()) return 4;
    if (!this.beneficiariesDone()) return 2;
    return this.contractDone() ? 4 : 3;
  }

  private syncForm(): void {
    this.value.set(this.form.getRawValue());
  }

  private loadCatalog(): void {
    this.policyRead?.unsubscribe();
    this.catalogLoading.set(true);
    this.catalogError.set('');
    this.workflow.inScope(this.products.catalog()).subscribe({
      next: (entries) => {
        this.catalog.set(entries);
        this.catalogLoading.set(false);
      },
      error: (error) => {
        this.catalogError.set(investmentError(error));
        this.catalogLoading.set(false);
      }
    });
  }

  private loadBusinessDate(): void {
    this.dateRead?.unsubscribe();
    this.businessDate.set(null);
    const id = this.value().productId;
    if (!id || !this.workflow.has('READ_INVESTMENT_RATE')) return;
    this.dateRead = this.workflow
      .inScope(this.products.getRateTemplate(id))
      .pipe(catchError(() => of(null)))
      .subscribe((template) => {
        const date = template?.businessDate;
        if (date && validStartDate(date)) {
          this.businessDate.set(date);
          const start = this.form.controls.requestedStartDate;
          if (!start.value) {
            start.setValue(date, { emitEvent: false });
            this.syncForm();
          }
        }
      });
  }

  private investmentInput(): Omit<ApplicationInput, 'clientId' | 'fundingAccountId' | 'simulationId'> | null {
    const rules = this.rules();
    const {
      productId,
      investmentAmount,
      termDays,
      requestedStartDate,
      automaticReinvestment,
      requestedReinvestmentCount
    } = this.value();
    return rules && productId && termDays
      ? {
          productId,
          investmentAmount,
          termDays,
          requestedStartDate,
          automaticReinvestment,
          requestedReinvestmentCount: automaticReinvestment ? (requestedReinvestmentCount ?? 0) : 0,
          interestPayoutMode: rules.policy.interestPayoutMode,
          capitalizationEnabled: rules.policy.capitalizationEnabled
        }
      : null;
  }

  private loadQuote(id: string, prefill: boolean): void {
    this.quoteRead?.unsubscribe();
    this.quoteId = id;
    this.quotation.set(null);
    this.quoteState.set('loading');
    this.quoteInvalidated = false;
    this.quoteRead = this.workflow
      .inScope(
        this.simulator.getSimulation(id).pipe(
          switchMap((quote) => {
            if (quote?.simulationId !== id || !quote.request || quote.status !== 'COMPLETE_GROSS_PROJECTION')
              return of(null);
            if (prefill && this.form.dirty) return of(null);
            if (prefill) {
              const {
                productId,
                termDays,
                investmentAmount,
                startDate,
                automaticReinvestment,
                requestedReinvestmentCount
              } = quote.request;
              this.form.patchValue(
                {
                  productId,
                  termDays,
                  investmentAmount,
                  requestedStartDate: startDate,
                  automaticReinvestment,
                  requestedReinvestmentCount
                },
                { emitEvent: false }
              );
              this.syncForm();
              this.loadBusinessDate();
            }
            // Reprice the exact BE-03 scenario through its non-audited preview. BE-04 validates again on save.
            return this.simulator
              .validateSimulation({ ...quote.request, requestKey: null })
              .pipe(map((preview) => (quoteCurrent(quote, preview) ? quote : null)));
          }),
          catchError(() => of(null)),
          // Payout and capitalization in the live request come from the selected product policy.
          switchMap((quote) =>
            quote
              ? this.catalogSettled.pipe(
                  take(1),
                  map(() => quote)
                )
              : of(null)
          )
        )
      )
      .subscribe((quote) => {
        if (this.quoteInvalidated) return;
        const input = this.investmentInput();
        const matchesInput = !!quote && !!input && matchesQuotation(quote, input);
        const draft = this.workflow.application();
        const matchesDraft =
          !draft ||
          (!!quote &&
            matchesQuotation(quote, draft.request) &&
            quote.policyRevision === draft.policyRevision &&
            quote.cycles[0]?.rateSelection?.version === draft.rateVersion);
        const current = matchesInput && matchesDraft;
        this.quotation.set(current ? quote : null);
        this.quoteState.set(current ? 'current' : 'stale');
      });
  }

  private applyApplication(application: InvestmentApplication): void {
    const {
      productId,
      termDays,
      investmentAmount,
      requestedStartDate,
      automaticReinvestment,
      requestedReinvestmentCount,
      fundingAccountId,
      simulationId
    } = application.request;
    this.form.reset(
      {
        productId,
        termDays,
        investmentAmount,
        requestedStartDate,
        automaticReinvestment,
        requestedReinvestmentCount,
        fundingAccountId
      },
      { emitEvent: false }
    );
    this.edited.set(false);
    this.syncForm();
    this.loadBusinessDate();
    if (this.canQuote && isSimulationId(simulationId)) this.loadQuote(simulationId, false);
    else {
      this.quoteRead?.unsubscribe();
      this.quoteId = null;
      this.quotation.set(null);
      this.quoteState.set(simulationId ? 'stale' : 'none');
    }
  }

  private acceptSave(application: InvestmentApplication): void {
    this.form.markAsPristine();
    this.edited.set(false);
    if (this.requestedApplication()) {
      this.applyApplication(application);
      this.goTo(2);
      return;
    }
    this.workflow.application.set(application);
    const info: ContractingNavigationInfo = { draftSaved: true };
    const continueInPlace = () => {
      if (this.workflow.application() !== application) return;
      this.requestedApplication.set(application.applicationId);
      this.applyApplication(application);
      this.goTo(2);
    };
    void this.router
      .navigate(
        [
          '/clients',
          this.customer()?.id,
          'investment-contracting',
          application.applicationId
        ],
        {
          replaceUrl: true,
          info
        }
      )
      .then((navigated) => {
        if (!navigated) continueInPlace();
      }, continueInPlace);
  }
}
