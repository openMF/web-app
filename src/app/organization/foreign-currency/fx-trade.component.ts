/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  Signal,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { _ as extract } from '@ngx-translate/core';
import {
  catchError,
  EMPTY,
  finalize,
  map,
  merge,
  Observable,
  of,
  startWith,
  Subject,
  Subscription,
  switchMap,
  take,
  tap,
  timer
} from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { absDecimal, Decimal, toDecimal } from '../base-teller/workspace/teller-decimal';
import { requires } from '../base-teller/workspace/teller-configuration-links';
import {
  FxCustomer,
  FxCustomerPage,
  FxOperation,
  FxQuantity,
  FxTellerContext,
  validFxDecimal
} from './foreign-currency.models';
import { ForeignCurrencyService } from './foreign-currency.service';
import { FX_RATE_DECIMALS, FxAmountPipe } from './fx-amount.pipe';
import { FxBreakdown } from './fx-breakdown';
import { FxCashPanelComponent } from './fx-cash-panel.component';
import {
  FxGeneralTransactionData,
  FxGeneralTransactionDialogComponent,
  FxGeneralTransactionResult
} from './fx-general-transaction-dialog.component';
import { FxTradeError, fxTradeError } from './fx-trade-error';
import { FxTradeExecutionService } from './fx-trade-execution.service';
import { FxTradeReceiptComponent } from './fx-trade-receipt.component';
import { FxTradeSummaryComponent } from './fx-trade-summary.component';
import {
  FxDirection,
  FxIdentifierOption,
  FxQuote,
  FxTrade,
  FxTradePreview,
  FxTradeRequest,
  usableIdentifiers
} from './fx-trade.models';

/** Time without typing before the backend is asked. */
const TYPING_PAUSE_MS = 350;
const MINIMUM_TERM = 2;
const CUSTOMER_PAGE_SIZE = 10;
/** The same rule as the backend: printable characters only. */
const PRINTABLE = /^[^\x00-\x1f\x7f]+$/;

interface CustomerSearch {
  term: string;
  offset: number;
}

/**
 * The four steps of one purchase or sale: customer and amount, denominations, general transaction and receipt.
 *
 * Every figure comes from the backend's quote and preview. The captured values stay in this component, so going back
 * never loses them, and a preview only lives inside the confirmation dialog: whatever changes after leaving it is
 * reviewed again from scratch.
 */
@Component({
  selector: 'mifosx-fx-trade',
  templateUrl: './fx-trade.component.html',
  styleUrls: ['./fx-trade.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatPaginatorModule,
    MatProgressBar,
    FxAmountPipe,
    FxCashPanelComponent,
    FxTradeReceiptComponent,
    FxTradeSummaryComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FxTradeComponent implements OnInit {
  private readonly api = inject(ForeignCurrencyService);
  private readonly auth = inject(AuthenticationService);
  private readonly execution = inject(FxTradeExecutionService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(FormBuilder);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  readonly operation = input.required<FxOperation>();
  readonly context = input.required<FxTellerContext>();
  /** The teller leaves the operation or starts another one. */
  readonly closed = output<void>();
  /** The drawer or the session changed, so the context shown around the steps is out of date. */
  readonly contextChanged = output<void>();

  readonly steps = [
    extract('fx.trade.steps.customer'),
    extract('fx.trade.steps.breakdown'),
    extract('fx.trade.generalTransaction'),
    extract('fx.trade.steps.receipt')
  ];
  readonly rateDecimals = FX_RATE_DECIMALS;
  readonly customerPageSize = CUSTOMER_PAGE_SIZE;
  readonly step = signal(1);
  readonly purchase = computed(() => this.operation() === 'PURCHASE');
  readonly usdDecimals = computed(() => this.decimals('USD'));
  readonly nationalCurrency = computed(() => this.context().nationalCurrency ?? '');
  readonly quoteDecimals = computed(() => this.decimals(this.nationalCurrency()));

  readonly search = this.fb.nonNullable.control('', Validators.maxLength(100));
  readonly customers = signal<FxCustomerPage | null>(null);
  readonly customerOffset = signal(0);
  readonly searching = signal(false);
  readonly searchError = signal('');
  readonly customer = signal<FxCustomer | null>(null);
  private readonly pages = new Subject<number>();

  readonly identifiers = signal<readonly FxIdentifierOption[] | null>(null);
  readonly identifierError = signal('');
  private identifierRequest?: Subscription;

  readonly form = this.fb.nonNullable.group({
    usdAmount: [''],
    identifierId: [0],
    reference: ['']
  });
  readonly quote = signal<FxQuote | null>(null);
  readonly quoting = signal(false);
  readonly quoteError = signal<FxTradeError | null>(null);
  private readonly requotes = new Subject<void>();

  private usd!: FxBreakdown;
  private national!: FxBreakdown;
  private denominationRequest?: Subscription;
  /** What enters the drawer comes first. */
  readonly breakdowns = signal<readonly FxBreakdown[]>([]);
  readonly reconciled = computed(() => this.breakdowns().every((breakdown) => breakdown.status() === 'balanced'));
  /** What the teller has to fix first, next to the disabled review button. */
  readonly pendingBreakdown = computed(() => {
    const breakdown = this.breakdowns().find((candidate) => candidate.status() !== 'balanced');
    const difference = breakdown?.difference();
    const status = breakdown?.status();
    return breakdown && difference && (status === 'short' || status === 'excess')
      ? { breakdown, short: status === 'short', amount: absDecimal(difference) }
      : null;
  });

  readonly reviewing = signal(false);
  readonly error = signal<FxTradeError | null>(null);
  readonly trade = signal<FxTrade | null>(null);

  get canReadIdentifiers(): boolean {
    return requires('READ_CLIENTIDENTIFIER')(this.auth.getCredentials()?.permissions ?? []);
  }

  ngOnInit(): void {
    const { usdAmount } = this.form.controls;
    usdAmount.addValidators((control: AbstractControl<string>) =>
      validFxDecimal(control.value, true, this.usdDecimals()) ? null : { decimal: true }
    );
    usdAmount.updateValueAndValidity();
    if (this.purchase()) {
      this.form.controls.identifierId.addValidators(Validators.min(1));
      this.form.controls.reference.addValidators([
        Validators.required,
        Validators.pattern(/\S/),
        Validators.pattern(PRINTABLE),
        Validators.maxLength(100)
      ]);
      this.form.controls.identifierId.updateValueAndValidity();
      this.form.controls.reference.updateValueAndValidity();
    }
    this.usd = this.breakdown('USD', this.purchase() ? 'INFLOW' : 'OUTFLOW', (quote) => quote.usdAmount);
    this.national = this.breakdown(
      this.nationalCurrency(),
      this.purchase() ? 'OUTFLOW' : 'INFLOW',
      (quote) => quote.quoteAmount
    );
    this.breakdowns.set(
      this.purchase() ? [
            this.usd,
            this.national
          ] : [
            this.national,
            this.usd
          ]
    );
    this.watchSearch();
    this.watchAmount();
  }

  private decimals(code: string): number {
    return this.context().currencies.find((currency) => currency.code === code)?.decimalPlaces ?? 2;
  }

  private breakdown(code: string, direction: FxDirection, amount: (quote: FxQuote) => FxQuote['usdAmount']) {
    const required: Signal<Decimal | null> = computed(() => {
      const quote = this.quote();
      return quote && toDecimal(amount(quote));
    });
    return new FxBreakdown(this.fb, code, this.decimals(code), direction, required);
  }

  /* ---------- customer ---------- */

  /** Typing drops the selected customer, cancels the running search and starts another one after a short pause. */
  private watchSearch(): void {
    merge(
      this.search.valueChanges.pipe(
        tap(() => this.selectCustomer(null)),
        map((value): CustomerSearch & { pause: number } => ({ term: value.trim(), offset: 0, pause: TYPING_PAUSE_MS }))
      ),
      this.pages.pipe(map((offset) => ({ term: this.search.value.trim(), offset, pause: 0 })))
    )
      .pipe(
        switchMap(({ pause, ...search }) => {
          this.customers.set(null);
          this.searchError.set('');
          this.customerOffset.set(search.offset);
          const ready = search.term.length >= MINIMUM_TERM && this.search.valid;
          this.searching.set(ready);
          if (!ready) return EMPTY;
          return timer(pause).pipe(
            switchMap(() => this.find(search)),
            tap((page) => this.customers.set(page)),
            catchError((error) => {
              this.searchError.set(fxTradeError(error).key);
              return EMPTY;
            }),
            finalize(() => this.searching.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  /** The backend looks up a complete number or part of a name. Only a term with a digit can be a number. */
  private find({ term, offset }: CustomerSearch): Observable<FxCustomerPage> {
    const byName = () => this.api.searchCustomers('name', term, offset, CUSTOMER_PAGE_SIZE);
    return /\d/.test(term)
      ? this.api
          .searchCustomers('clientNumber', term, 0, CUSTOMER_PAGE_SIZE)
          .pipe(switchMap((page) => (page.totalFilteredRecords ? of(page) : byName())))
      : byName();
  }

  changeCustomerPage({ pageIndex, pageSize }: PageEvent): void {
    this.pages.next(pageIndex * pageSize);
  }

  searchAgain(): void {
    this.pages.next(this.customerOffset());
  }

  /** An identification belongs to one customer, so it never survives a change of customer. */
  selectCustomer(customer: FxCustomer | null): void {
    if (customer && !customer.active) return;
    this.customer.set(customer);
    this.identifierRequest?.unsubscribe();
    this.identifiers.set(null);
    this.identifierError.set('');
    this.form.controls.identifierId.reset(0);
    if (customer && this.purchase()) this.loadIdentifiers();
  }

  loadIdentifiers(): void {
    const customer = this.customer();
    if (!customer) return;
    if (!this.canReadIdentifiers) {
      this.identifierError.set(extract('fx.trade.errors.identifierPermission'));
      return;
    }
    this.identifierError.set('');
    this.identifierRequest = this.api
      .getCustomerIdentifiers(customer.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (identifiers) => this.identifiers.set(usableIdentifiers(identifiers, this.context().businessDate)),
        error: (error) =>
          this.identifierError.set(
            error?.status === 403 ? extract('fx.trade.errors.identifierPermission') : fxTradeError(error).key
          )
      });
  }

  /* ---------- amount ---------- */

  /** A quote disappears as soon as its amount changes, so an old total is never shown next to a new amount. */
  private watchAmount(): void {
    const { usdAmount } = this.form.controls;
    merge(
      usdAmount.valueChanges.pipe(
        startWith(usdAmount.value),
        map(() => TYPING_PAUSE_MS)
      ),
      this.requotes.pipe(map(() => 0))
    )
      .pipe(
        switchMap((pause) => {
          this.quote.set(null);
          this.quoteError.set(null);
          this.quoting.set(usdAmount.valid);
          if (!usdAmount.valid) return EMPTY;
          return timer(pause).pipe(
            switchMap(() => this.api.quote(this.operation(), usdAmount.value)),
            tap((quote) => this.applyQuote(quote)),
            catchError((error) => {
              this.quoteError.set(fxTradeError(error));
              return EMPTY;
            }),
            finalize(() => this.quoting.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  private applyQuote(quote: FxQuote): void {
    const expected =
      quote.operation === this.operation() &&
      quote.quoteCurrency === this.nationalCurrency() &&
      toDecimal(quote.quoteAmount) &&
      toDecimal(quote.rate?.appliedRate);
    if (expected) this.quote.set(quote);
    else this.quoteError.set({ key: extract('fx.unavailable') });
  }

  requote(): void {
    this.requotes.next();
  }

  /* ---------- steps ---------- */

  get canContinue(): boolean {
    return !!this.customer()?.active && !!this.quote() && this.form.valid;
  }

  continue(): void {
    if (!this.canContinue) {
      this.form.markAllAsTouched();
      return;
    }
    this.error.set(null);
    this.loadDenominations();
    this.show(2);
  }

  back(): void {
    if (this.reviewing()) return;
    this.error.set(null);
    this.show(1);
  }

  /** Reads the drawer again. Captured quantities stay with their denomination. */
  loadDenominations(): void {
    this.denominationRequest?.unsubscribe();
    this.denominationRequest = new Subscription();
    for (const breakdown of this.breakdowns()) {
      breakdown.loading.set(true);
      this.denominationRequest.add(
        this.api
          .getDenominations(breakdown.currencyCode)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (denominations) => breakdown.load(denominations),
            error: (error) => breakdown.fail(fxTradeError(error))
          })
      );
    }
  }

  get canReview(): boolean {
    return this.canContinue && this.reconciled() && !this.reviewing();
  }

  /** Asks the backend to validate exactly what was captured, then shows its answer for confirmation. */
  review(): void {
    if (!this.canReview) return;
    const request = this.request();
    this.reviewing.set(true);
    this.error.set(null);
    this.api
      .preview(this.operation(), request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.reviewing.set(false))
      )
      .subscribe({
        next: (preview) => {
          if (this.matches(preview, request)) this.confirm(preview, request);
          else this.refuse({ key: extract('fx.trade.errors.previewStale') });
        },
        error: (error) => this.refuse(fxTradeError(error))
      });
  }

  private request(): FxTradeRequest {
    const { usdAmount, identifierId, reference } = this.form.getRawValue();
    const quantities = (breakdown: FxBreakdown): FxQuantity[] => breakdown.request();
    return {
      clientId: this.customer()!.id,
      ...(this.purchase() ? { identifierId, reference: reference.trim() } : {}),
      quoteCurrency: this.nationalCurrency(),
      usdAmount,
      rateId: this.quote()!.rate.rateId,
      usdDenominations: quantities(this.usd),
      quoteDenominations: quantities(this.national)
    };
  }

  private matches(preview: FxTradePreview, request: FxTradeRequest): boolean {
    return (
      preview.status === 'READY' &&
      preview.executable &&
      !!preview.previewToken &&
      preview.operation === this.operation() &&
      preview.customer.id === request.clientId &&
      preview.rate.rateId === request.rateId
    );
  }

  private confirm(preview: FxTradePreview, request: FxTradeRequest): void {
    this.show(3);
    this.dialog
      .open<FxGeneralTransactionDialogComponent, FxGeneralTransactionData, FxGeneralTransactionResult>(
        FxGeneralTransactionDialogComponent,
        {
          data: {
            preview,
            request: {
              ...request,
              previewToken: preview.previewToken,
              idempotencyKey: this.execution.keyFor(this.operation())
            },
            usdDecimals: this.usdDecimals()
          },
          // Leaving is only possible through the dialog's own buttons, never while a trade is being registered.
          disableClose: true,
          autoFocus: 'first-heading',
          width: '880px',
          maxWidth: '95vw'
        }
      )
      .afterClosed()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result && 'trade' in result) {
          this.trade.set(result.trade);
          this.step.set(4);
          this.contextChanged.emit();
        } else if (result && 'error' in result) {
          this.refuse(result.error);
        } else {
          this.show(2);
        }
      });
  }

  /** Nothing was registered. The rate or the drawer may have changed, so both are read again. */
  private refuse(error: FxTradeError): void {
    this.error.set(error);
    this.show(2);
    this.requote();
    this.loadDenominations();
    this.contextChanged.emit();
  }

  private show(step: number): void {
    const changed = this.step() !== step;
    this.step.set(step);
    if (changed && step < 3) {
      afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
    }
  }
}
