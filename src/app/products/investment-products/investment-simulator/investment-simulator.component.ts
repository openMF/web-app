/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/* eslint-disable @angular-eslint/prefer-inject -- Repository UI skill requires constructor injection of FormBuilder. */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  WritableSignal,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { MatStepper } from '@angular/material/stepper';
import { TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  Observable,
  Subject,
  Subscription,
  catchError,
  combineLatest,
  distinctUntilChanged,
  forkJoin,
  map,
  of,
  startWith,
  switchMap,
  timer
} from 'rxjs';
import { SharedModule } from 'app/shared/shared.module';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { environment } from '../../../../environments/environment';
import { positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import {
  InvestmentAccessService,
  canDiscoverContractingProducts,
  canRepriceContractingQuotation
} from '../investment-access.service';
import { InvestmentProductService, investmentError, validationDetails } from '../investment-product.service';
import { CatalogEntry, PolicyConfiguration, RateSelection, RateTemplate } from '../investment-product.models';
import { InvestmentCodePipe, InvestmentFeedbackComponent } from '../investment-feedback.component';
import {
  ProductRules,
  amountIssue,
  fundingAssessment,
  isSimulationId,
  projectionShapeValid,
  listedTerms,
  productEligibility,
  productRules,
  reinvestmentLimit,
  resultMatchesRequest,
  simulatesWithoutFunds,
  termIssue
} from './investment-simulator-validation';
import {
  SIMULATION_HISTORY_PAGE,
  InvestmentSimulatorService,
  outcomeUncertain,
  simulationError
} from './investment-simulator.service';
import {
  FundingState,
  SimulationHistoryEntry,
  SimulationRequest,
  SimulationResult,
  SimulationTemplate,
  SimulatorPhase
} from './investment-simulator.models';
import { InvestmentProductAvailabilityComponent } from '../investment-product-availability.component';
import { MainAccountCandidatesComponent } from 'app/clients/clients-view/account-management/main-account-candidates.component';
import { InvestmentFundingContextComponent, maskAccountNumber } from './investment-funding-context.component';
import { InvestmentSimulationResultComponent, SimulationMoneyPipe } from './investment-simulation-result.component';

type ProductState =
  | { status: 'IDLE' }
  | { status: 'LOADING'; id: number }
  | { status: 'ERROR'; id: number; error: string }
  | {
      status: 'READY';
      id: number;
      configuration: PolicyConfiguration;
      rules: ProductRules;
      rateTemplate: RateTemplate | null;
      rateTemplateError: string;
    };
type PreviewState =
  | { status: 'IDLE' }
  | { status: 'LOADING' }
  | { status: 'READY'; selection: RateSelection }
  | { status: 'ERROR'; error: string };
type TemplateState = 'LOADING' | 'READY' | 'FORBIDDEN' | 'UNAVAILABLE' | 'ERROR';
interface PreviewQuery {
  id: number;
  amount: string;
  termDays: number;
}
export interface CustomerContext {
  id: number;
  displayName: string;
  accountNo: string | null;
}
interface FormValue {
  productId: number | null;
  amount: string;
  termDays: number | null;
  automaticReinvestment: boolean;
  reinvestmentCount: number | null;
}
/** Debounce for the read-only configured-rate preview while the operator types. */
export const RATE_PREVIEW_DELAY = 300;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** ASCII request key accepted by BE-03 (`[A-Za-z0-9][A-Za-z0-9_.-]{0,99}`), unique per scenario. */
export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'fe02-' + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
/** Same masking rule as the client profile when compliance hiding is enabled. */
function maskName(name: string): string {
  return name
    .trim()
    .split(/(\s+)/)
    .map((word) =>
      !word.trim() ? word : word.length <= 2 ? word[0] + '*' : word[0] + '*'.repeat(word.length - 2) + word.at(-1)
    )
    .join('');
}

/**
 * Non-binding gross investment quotations. Financial values come only from BE-03; this screen
 * validates inputs, orchestrates read-only and audit-only requests, and presents the response.
 */
@Component({
  selector: 'mifosx-investment-simulator',
  standalone: true,
  imports: [
    SharedModule,
    DateFormatPipe,
    DatetimeFormatPipe,
    InvestmentCodePipe,
    InvestmentFeedbackComponent,
    InvestmentFundingContextComponent,
    InvestmentProductAvailabilityComponent,
    InvestmentSimulationResultComponent,
    MainAccountCandidatesComponent,
    SimulationMoneyPipe
  ],
  templateUrl: './investment-simulator.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-simulator.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentSimulatorComponent {
  readonly access = inject(InvestmentAccessService);
  private readonly products = inject(InvestmentProductService);
  private readonly simulator = inject(InvestmentSimulatorService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly translate = inject(TranslateService);
  private readonly stepper = viewChild(MatStepper);
  private readonly resultView = viewChild(InvestmentSimulationResultComponent);
  private readonly productHeading = viewChild<ElementRef<HTMLElement>>('productHeading');

  readonly maskAccountNumber = maskAccountNumber;
  readonly canCreate = this.access.has('CREATE_INVESTMENT_SIMULATION');
  readonly canReadHistory = this.access.has('READ_INVESTMENT_SIMULATION_AUDIT');
  readonly canReadStored = this.access.has('READ_INVESTMENT_SIMULATION');
  readonly canReadRate = this.access.has('READ_INVESTMENT_RATE');

  readonly customer = signal<CustomerContext | null>(null);
  readonly customerError = signal('');
  readonly template = signal<SimulationTemplate | null>(null);
  readonly templateState = signal<TemplateState>('LOADING');
  readonly templateError = signal('');
  readonly catalog = signal<CatalogEntry[] | null>(null);
  readonly catalogLoading = signal(false);
  readonly catalogError = signal('');
  readonly product = signal<ProductState>({ status: 'IDLE' });
  readonly preview = signal<PreviewState>({ status: 'IDLE' });
  readonly simulating = signal(false);
  readonly result = signal<SimulationResult | null>(null);
  readonly error = signal('');
  readonly errorDetails = signal<{ field: string; message: string }[]>([]);
  readonly uncertain = signal(false);
  readonly history = signal<SimulationHistoryEntry[] | null>(null);
  readonly historyLoading = signal(false);
  readonly historyError = signal('');
  readonly historyMore = signal(false);
  readonly snapshot = signal<SimulationResult | null>(null);
  readonly snapshotLoading = signal(false);
  readonly snapshotError = signal('');
  readonly startDateRetrying = signal(false);

  readonly form;
  readonly value: WritableSignal<FormValue>;
  private requestKey: string | null = null;
  private pending: SimulationRequest | null = null;
  private simulation?: Subscription;
  private historyRequest?: Subscription;
  private snapshotRequest?: Subscription;
  private startDateRequest?: Subscription;
  private readonly productSelection$ = new Subject<number | null>();
  private readonly previewQuery$ = new Subject<PreviewQuery | null>();
  private readonly fundingClient$ = new BehaviorSubject<number | null>(null);
  private readonly fundingRetry$ = new Subject<void>();

  /** Customer-scoped, never cached: switching customers cancels the previous customer's reads. */
  readonly fundingState = toSignal(
    combineLatest([
      this.fundingClient$,
      this.fundingRetry$.pipe(startWith(undefined))
    ]).pipe(
      switchMap(([id]): Observable<FundingState> =>
        id == null ? of({ kind: 'NO_CUSTOMER' }) : this.simulator.fundingContext(id)
      )
    ),
    { initialValue: { kind: 'NO_CUSTOMER' } as FundingState }
  );

  readonly rules = computed(() => {
    const state = this.product();
    return state.status === 'READY' ? state.rules : null;
  });
  readonly classified = computed(() => (this.catalog() ?? []).filter((entry) => !!productRules(entry.configuration)));
  /** False when no product has both a valid policy and an effective rate; permissions are reported separately. */
  readonly anyConfigured = computed(() =>
    (this.catalog() ?? []).some(
      (entry) => productEligibility(entry, { templateAvailable: true, canCreate: true }).eligible
    )
  );
  readonly unclassifiedCount = computed(() => (this.catalog()?.length ?? 0) - this.classified().length);
  readonly eligibility = computed(() => {
    const context = { templateAvailable: this.templateState() === 'READY', canCreate: this.canCreate };
    return new Map(
      this.classified().map((entry) => [
        entry.native.id,
        productEligibility(entry, context)
      ])
    );
  });
  readonly selectedEntry = computed(() => {
    const state = this.product();
    if (state.status === 'IDLE') return null;
    return this.catalog()?.find((entry) => entry.native.id === state.id) ?? null;
  });
  /** Re-evaluated with the freshly loaded configuration rather than the catalog snapshot. */
  readonly selectedEligibility = computed(() => {
    const state = this.product();
    const entry = this.selectedEntry();
    if (state.status !== 'READY' || !entry) return { eligible: false, reasons: [] as string[] };
    return productEligibility(
      { ...entry, configuration: state.configuration },
      { templateAvailable: this.templateState() === 'READY', canCreate: this.canCreate }
    );
  });
  readonly productComplete = computed(() => !!this.rules() && this.selectedEligibility().eligible);
  readonly startDate = computed(() => {
    const state = this.product();
    const date = state.status === 'READY' ? state.rateTemplate?.businessDate : null;
    return date && ISO_DATE.test(date) ? date : null;
  });
  readonly startDateError = computed(() => {
    const state = this.product();
    if (state.status !== 'READY' || this.startDate()) return '';
    return state.rateTemplateError || 'Investment.simulator.startDateUnavailable';
  });
  readonly calendarBlockers = computed(() => {
    const state = this.product();
    return state.status === 'READY' ? (state.rateTemplate?.blockers ?? []) : [];
  });
  readonly maximumHorizonDays = computed(() => this.template()?.maximumHorizonDays ?? 0);
  /** The policy maximum, further limited by the BE-03 projection horizon when that is shorter. */
  readonly maximumTermDays = computed(() => {
    const rules = this.rules();
    const horizon = this.template()?.maximumHorizonDays;
    if (!rules) return 0;
    return horizon == null ? rules.maximumTermDays : Math.min(rules.maximumTermDays, horizon);
  });
  readonly amountError = computed(() => {
    const rules = this.rules();
    return rules ? amountIssue(this.value().amount, rules) : 'required';
  });
  readonly amountValid = computed(() => this.productComplete() && !this.amountError());
  readonly termOptions = computed(() => {
    const rules = this.rules();
    return rules ? listedTerms(rules, this.maximumHorizonDays()) : null;
  });
  readonly termValid = computed(() => {
    const rules = this.rules();
    return this.amountValid() && !!rules && !termIssue(this.value().termDays, rules, this.maximumHorizonDays());
  });
  readonly reinvestmentMaximum = computed(() => {
    const rules = this.rules();
    const template = this.template();
    return rules && template && this.termValid() ? reinvestmentLimit(rules.policy, this.value().termDays, template) : 0;
  });
  readonly optionsValid = computed(() => {
    if (!this.termValid()) return false;
    const { automaticReinvestment, reinvestmentCount: count } = this.value();
    if (!automaticReinvestment) return true;
    return Number.isSafeInteger(count) && count >= 1 && count <= this.reinvestmentMaximum();
  });
  readonly readyToSimulate = computed(
    () => this.optionsValid() && !!this.startDate() && this.templateState() === 'READY' && this.canCreate
  );
  readonly phase = computed<SimulatorPhase>(() => {
    if (this.result()) return 'RESULT_AVAILABLE';
    if (this.simulating()) return 'SIMULATING';
    const state = this.product().status;
    if (state === 'LOADING') return 'PRODUCT_LOADING';
    if (state !== 'READY') return 'NO_PRODUCT';
    if (!this.amountValid()) return 'PRODUCT_SELECTED';
    if (!this.termValid()) return 'AMOUNT_VALID';
    return this.readyToSimulate() ? 'READY_TO_SIMULATE' : 'TERM_VALID';
  });
  readonly fundingAssessment = computed(() =>
    fundingAssessment(
      this.fundingState(),
      this.amountValid() ? this.value().amount : null,
      this.rules()?.currencyCode ?? null
    )
  );
  readonly simulateLabel = computed(() => {
    if (this.uncertain()) return 'Investment.simulator.confirmResult';
    if (this.error()) return 'Investment.simulator.tryAgain';
    if (!this.customer()) return 'Investment.simulator.generateQuote';
    return simulatesWithoutFunds(this.fundingAssessment())
      ? 'Investment.simulator.simulateWithoutFunds'
      : 'Investment.simulator.simulate';
  });
  readonly productNames = computed(
    () =>
      new Map(
        (this.catalog() ?? []).map((entry) => [
          entry.native.id,
          entry.native.name
        ])
      )
  );

  constructor(fb: FormBuilder) {
    this.form = fb.group({
      productId: fb.control<number | null>(null, Validators.required),
      amount: fb.nonNullable.control({ value: '', disabled: true }, (control: AbstractControl) =>
        this.validateAmount(control)
      ),
      termDays: fb.control<number | null>({ value: null, disabled: true }, (control: AbstractControl) =>
        this.validateTerm(control)
      ),
      automaticReinvestment: fb.nonNullable.control({ value: false, disabled: true }),
      reinvestmentCount: fb.control<number | null>({ value: 1, disabled: true }, (control: AbstractControl) =>
        this.validateCycles(control)
      )
    });
    this.value = signal<FormValue>(this.form.getRawValue());
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.onFormChange());

    this.productSelection$
      .pipe(
        switchMap((id) => (id == null ? of<ProductState>({ status: 'IDLE' }) : this.loadProduct(id))),
        takeUntilDestroyed()
      )
      .subscribe((state) => {
        this.product.set(state);
        this.revalidate();
        this.syncControls();
      });
    this.previewQuery$
      .pipe(
        distinctUntilChanged(
          (a, b) => a === b || (!!a && !!b && a.id === b.id && a.amount === b.amount && a.termDays === b.termDays)
        ),
        switchMap((query): Observable<PreviewState> => {
          if (!query) return of({ status: 'IDLE' });
          return timer(RATE_PREVIEW_DELAY).pipe(
            switchMap(() => this.products.selectRate(query.id, { amount: query.amount, termDays: query.termDays })),
            map((selection): PreviewState => ({ status: 'READY', selection })),
            catchError((error) => of<PreviewState>({ status: 'ERROR', error: investmentError(error) })),
            startWith<PreviewState>({ status: 'LOADING' })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.preview.set(state));

    this.route.data.pipe(takeUntilDestroyed()).subscribe((data) => {
      this.setCustomer(this.route.snapshot.paramMap.get('clientId'), data['clientViewData']);
    });
    this.loadTemplate();
    this.loadCatalog();
  }

  /** Product → Amount → Term → Options: later controls stay disabled until earlier steps are valid. */
  private syncControls(): void {
    const controls = this.form.controls;
    const toggle = (control: AbstractControl, enabled: boolean) => {
      if (enabled && control.disabled) control.enable({ emitEvent: false });
      if (!enabled && control.enabled) control.disable({ emitEvent: false });
    };
    toggle(controls.amount, this.productComplete());
    toggle(controls.termDays, this.amountValid());
    const reinvest = this.reinvestmentMaximum() > 0;
    toggle(controls.automaticReinvestment, reinvest);
    toggle(controls.reinvestmentCount, reinvest && controls.automaticReinvestment.value);
  }
  private revalidate(): void {
    for (const control of [
      this.form.controls.amount,
      this.form.controls.termDays,
      this.form.controls.reinvestmentCount
    ]) control.updateValueAndValidity({ emitEvent: false });
  }
  private patch(values: Partial<FormValue>): void {
    this.form.patchValue(values, { emitEvent: false });
    this.value.set(this.form.getRawValue());
  }
  private onFormChange(): void {
    const previous = this.value();
    const next = this.form.getRawValue();
    this.value.set(next);
    if (next.productId !== previous.productId) {
      this.selectProduct(next.productId);
      return;
    }
    this.invalidate();
    if (next.termDays !== previous.termDays) this.clampReinvestment();
    this.revalidate();
    this.syncControls();
    this.requestPreview();
  }
  /** Reset reinvestment choices the new term no longer supports; terms still being edited are left alone. */
  private clampReinvestment(): void {
    const rules = this.rules();
    const template = this.template();
    const { termDays, automaticReinvestment, reinvestmentCount } = this.value();
    if (!rules || !template || termIssue(termDays, rules, template.maximumHorizonDays)) return;
    const maximum = reinvestmentLimit(rules.policy, termDays, template);
    if (automaticReinvestment && maximum === 0) this.patch({ automaticReinvestment: false, reinvestmentCount: 1 });
    else if (automaticReinvestment && (reinvestmentCount ?? 0) > maximum) this.patch({ reinvestmentCount: maximum });
  }
  /** Re-reads the selected product's business date in place; the entered amount and term are kept. */
  retryStartDate(): void {
    const state = this.product();
    if (state.status !== 'READY' || !this.canReadRate || this.startDateRetrying()) return;
    this.startDateRetrying.set(true);
    this.startDateRequest = this.products
      .getRateTemplate(state.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rateTemplate) => this.applyRateTemplate(state.id, rateTemplate, ''),
        error: (error) => this.applyRateTemplate(state.id, null, investmentError(error))
      });
  }
  private applyRateTemplate(id: number, rateTemplate: RateTemplate | null, rateTemplateError: string): void {
    this.startDateRetrying.set(false);
    const state = this.product();
    if (state.status !== 'READY' || state.id !== id) return;
    this.product.set({ ...state, rateTemplate, rateTemplateError });
    this.revalidate();
    this.syncControls();
  }
  private selectProduct(id: number | null): void {
    this.startDateRequest?.unsubscribe();
    this.startDateRetrying.set(false);
    this.invalidate();
    this.patch({ amount: '', termDays: null, automaticReinvestment: false, reinvestmentCount: 1 });
    this.form.controls.amount.markAsUntouched();
    this.form.controls.termDays.markAsUntouched();
    this.previewQuery$.next(null);
    this.productSelection$.next(id);
    this.syncControls();
  }
  private loadProduct(id: number): Observable<ProductState> {
    const rate = this.canReadRate
      ? this.products.getRateTemplate(id).pipe(
          map((template) => ({ template, error: '' })),
          catchError((error) => of({ template: null, error: investmentError(error) }))
        )
      : of({ template: null, error: 'Investment.simulator.startDateForbidden' });
    return forkJoin({ configuration: this.products.getInvestmentConfiguration(id), rate }).pipe(
      map(({ configuration, rate }): ProductState => {
        const rules = productRules(configuration);
        if (!rules || configuration.productId !== id)
          return { status: 'ERROR', id, error: 'Investment.simulator.productNotConfigured' };
        return {
          status: 'READY',
          id,
          configuration,
          rules,
          rateTemplate: rate.template,
          rateTemplateError: rate.error
        };
      }),
      catchError((error) => of<ProductState>({ status: 'ERROR', id, error: investmentError(error) })),
      startWith<ProductState>({ status: 'LOADING', id })
    );
  }
  private requestPreview(): void {
    const rules = this.rules();
    const { amount, termDays } = this.value();
    this.previewQuery$.next(
      rules && this.canReadRate && this.termValid() && termDays != null
        ? { id: rules.productId, amount, termDays }
        : null
    );
  }
  /** Any scenario change cancels the in-flight quote and discards results, errors and the request key. */
  private invalidate(): void {
    this.simulation?.unsubscribe();
    this.simulation = undefined;
    this.simulating.set(false);
    this.result.set(null);
    this.error.set('');
    this.errorDetails.set([]);
    this.uncertain.set(false);
    this.requestKey = null;
    this.pending = null;
  }

  private validateAmount(control: AbstractControl): ValidationErrors | null {
    const rules = this.rules();
    const issue = rules ? amountIssue(control.value, rules) : null;
    return issue ? { [issue]: true } : null;
  }
  private validateTerm(control: AbstractControl): ValidationErrors | null {
    const rules = this.rules();
    return rules && termIssue(control.value, rules, this.maximumHorizonDays()) ? { term: true } : null;
  }
  private validateCycles(control: AbstractControl): ValidationErrors | null {
    const value = control.value;
    const maximum = this.reinvestmentMaximum();
    return Number.isSafeInteger(value) && value >= 1 && value <= maximum ? null : { cycles: true };
  }

  private setCustomer(param: string | null, client: { id?: number; displayName?: string; accountNo?: string } | null) {
    const id = param == null ? null : Number(param);
    const current = this.customer();
    if (current && current.id === id && client?.id === id) return;
    this.resetWorkflow();
    this.customer.set(null);
    this.customerError.set('');
    if (param == null) {
      this.fundingClient$.next(null);
      return;
    }
    // Only a route-resolved customer the backend authorized for this operator is used.
    if (!positiveId(id) || client?.id !== id) {
      this.customerError.set('Investment.simulator.customerUnverified');
      this.fundingClient$.next(null);
      return;
    }
    const name = client.displayName ?? '';
    this.customer.set({
      id,
      displayName: environment.complianceHideClientData ? maskName(name) : name,
      accountNo: client.accountNo ?? null
    });
    this.fundingClient$.next(id);
  }
  canPrepareApplication(quote: SimulationResult): boolean {
    return (
      !!this.customer() &&
      canDiscoverContractingProducts(this.access) &&
      canRepriceContractingQuotation(this.access) &&
      this.access.has('READ_INVESTMENT_APPLICATION', false) &&
      this.access.has('CREATE_INVESTMENT_APPLICATION', false) &&
      quote.status === 'COMPLETE_GROSS_PROJECTION' &&
      isSimulationId(quote.simulationId)
    );
  }

  prepareApplication(quote: SimulationResult): void {
    if (!this.canPrepareApplication(quote)) return;
    const clientId = this.customer()!.id;
    void this.router.navigate(
      [
        '/clients',
        clientId,
        'investment-contracting'
      ],
      {
        info: { quotation: { clientId, simulationId: quote.simulationId } }
      }
    );
  }

  retryFunding(): void {
    this.fundingRetry$.next();
  }

  private loadTemplate(): void {
    if (!this.access.has('READ_INVESTMENT_SIMULATION')) {
      this.templateState.set('FORBIDDEN');
      return;
    }
    this.simulator
      .getSimulationTemplate()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (template) => {
          if (!template?.capabilities?.grossCalculation || !Number.isSafeInteger(template.maximumHorizonDays)) {
            this.templateState.set('UNAVAILABLE');
            return;
          }
          this.template.set(template);
          this.templateState.set('READY');
          this.revalidate();
          this.syncControls();
          this.loadHistory(true);
        },
        error: (error) => {
          const status = error instanceof HttpErrorResponse ? error.status : -1;
          this.templateState.set(
            status === 403 ? 'FORBIDDEN' : status === 404 || status === 0 || status >= 502 ? 'UNAVAILABLE' : 'ERROR'
          );
          this.templateError.set(simulationError(error));
        }
      });
  }
  loadCatalog(): void {
    if (!this.access.has('READ_FIXEDDEPOSITPRODUCT') || !this.access.has('READ_INVESTMENT_PRODUCT_POLICY')) {
      this.catalogError.set('Investment.forbidden');
      return;
    }
    this.catalogLoading.set(true);
    this.catalogError.set('');
    this.products
      .catalog()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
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

  /** Builds the exact BE-03 request. Payout and capitalization must equal the product policy. */
  private buildRequest(): SimulationRequest | null {
    const state = this.product();
    const startDate = this.startDate();
    if (state.status !== 'READY' || !startDate || !this.readyToSimulate()) return null;
    const { amount, termDays, automaticReinvestment, reinvestmentCount } = this.value();
    if (termDays == null) return null;
    const renew = automaticReinvestment && this.reinvestmentMaximum() > 0 && reinvestmentCount != null;
    this.requestKey ??= newRequestKey();
    return {
      productId: state.rules.productId,
      investmentAmount: amount,
      termDays,
      startDate,
      capitalizationEnabled: state.rules.policy.capitalizationEnabled,
      interestPayoutMode: state.rules.policy.interestPayoutMode,
      automaticReinvestment: renew,
      requestedReinvestmentCount: renew ? reinvestmentCount : 0,
      fundingContext: { mode: 'QUOTE_ONLY' },
      requestKey: this.requestKey
    };
  }
  /**
   * Submits once. After an uncertain outcome, confirmation resends the identical request and key:
   * BE-03 returns the stored quotation instead of recording a duplicate.
   */
  simulate(): void {
    if (this.simulating()) return;
    const request = this.uncertain() && this.pending ? this.pending : this.buildRequest();
    if (!request) {
      this.form.markAllAsTouched();
      this.error.set('Investment.simulator.incomplete');
      return;
    }
    const rules = this.rules();
    this.pending = request;
    this.simulating.set(true);
    this.result.set(null);
    this.error.set('');
    this.errorDetails.set([]);
    this.uncertain.set(false);
    this.announce('Investment.simulator.calculating');
    this.simulation = this.simulator
      .createSimulation(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.simulating.set(false);
          if (!rules || !resultMatchesRequest(result, request, rules, true)) {
            this.error.set('Investment.simulator.contextMismatch');
            this.announce('Investment.simulator.contextMismatch');
            return;
          }
          this.result.set(result);
          this.announce('Investment.simulator.complete');
          afterNextRender(() => this.resultView()?.focus(), { injector: this.injector });
          this.loadHistory(true);
        },
        error: (error) => {
          this.simulating.set(false);
          const uncertain = outcomeUncertain(error);
          this.uncertain.set(uncertain);
          if (!uncertain) this.pending = null;
          // A reused key with different input can never succeed; the next attempt gets a new key.
          if (error instanceof HttpErrorResponse && error.status === 409) this.requestKey = null;
          this.error.set(uncertain ? 'Investment.simulator.uncertain' : simulationError(error));
          this.errorDetails.set(error instanceof HttpErrorResponse ? validationDetails(error) : []);
          this.announce(this.error());
        }
      });
  }
  /** Starts a fresh quotation, keeping the verified customer context. */
  generateAnother(): void {
    this.resetWorkflow();
    afterNextRender(() => this.productHeading()?.nativeElement.focus(), { injector: this.injector });
  }
  private resetWorkflow(): void {
    this.invalidate();
    this.closeSnapshot();
    this.form.reset(
      { productId: null, amount: '', termDays: null, automaticReinvestment: false, reinvestmentCount: 1 },
      { emitEvent: false }
    );
    this.value.set(this.form.getRawValue());
    this.product.set({ status: 'IDLE' });
    this.productSelection$.next(null);
    this.previewQuery$.next(null);
    this.syncControls();
    this.stepper()?.reset();
  }

  loadHistory(reset = false): void {
    if (!this.canReadHistory || this.templateState() !== 'READY') return;
    if (!reset && this.historyLoading()) return;
    this.historyRequest?.unsubscribe();
    const offset = reset ? 0 : (this.history()?.length ?? 0);
    this.historyLoading.set(true);
    this.historyError.set('');
    this.historyRequest = this.simulator
      .getSimulationHistory(offset, SIMULATION_HISTORY_PAGE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.history.set([
            ...(reset ? [] : (this.history() ?? [])),
            ...page
          ]);
          this.historyMore.set(page.length === SIMULATION_HISTORY_PAGE);
          this.historyLoading.set(false);
        },
        error: (error) => {
          this.historyError.set(simulationError(error));
          this.historyMore.set(false);
          this.historyLoading.set(false);
        }
      });
  }
  /** Displays the stored snapshot exactly as calculated. Nothing is recalculated. */
  viewSnapshot(entry: SimulationHistoryEntry): void {
    if (!this.canReadStored || !isSimulationId(entry.simulationId)) return;
    this.snapshotRequest?.unsubscribe();
    this.snapshot.set(null);
    this.snapshotError.set('');
    this.snapshotLoading.set(true);
    this.snapshotRequest = this.simulator
      .getSimulation(entry.simulationId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (snapshot) => {
          this.snapshotLoading.set(false);
          if (snapshot?.simulationId !== entry.simulationId || !projectionShapeValid(snapshot)) {
            this.snapshotError.set('Investment.invalidResponse');
            return;
          }
          this.snapshot.set(snapshot);
        },
        error: (error) => {
          this.snapshotLoading.set(false);
          this.snapshotError.set(simulationError(error));
        }
      });
  }
  closeSnapshot(): void {
    this.snapshotRequest?.unsubscribe();
    this.snapshot.set(null);
    this.snapshotError.set('');
    this.snapshotLoading.set(false);
  }
  private announce(key: string): void {
    this.announcer.announce(this.translate.instant(key), 'polite');
  }
}
