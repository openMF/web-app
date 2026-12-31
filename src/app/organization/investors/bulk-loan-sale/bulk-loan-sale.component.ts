/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatIconButton } from '@angular/material/button';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports. */
import { Observable, Subscription, from, of } from 'rxjs';
import {
  catchError,
  concatMap,
  debounceTime,
  distinctUntilChanged,
  finalize,
  map,
  mergeMap,
  switchMap
} from 'rxjs/operators';

/** Custom Services. */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { HasRunningCommand } from 'app/loans/glim-account/stay-while-submitting.guard';
import { ASSET_TRANSFER_PERMISSIONS, ActiveLoan } from 'app/loans/models/external-asset-owner.model';
import { ExternalAssetOwner } from 'app/loans/services/external-asset-owner';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { SearchService } from 'app/search/search.service';
import { SettingsService } from 'app/settings/settings.service';
import { warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { rangeValidator } from 'app/shared/validators/percentage.validator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import {
  SaleCheck,
  SaleResult,
  borrowerOf,
  canRetry,
  canSeePendingSales,
  checkSale,
  failedSale,
  totalsByCurrency
} from './loan-sale';

type Step = 'select' | 'review' | 'results';

/** A client or loan found by the search box. */
interface SearchHit {
  entityId: number;
  entityAccountNo: string;
  entityName: string;
  entityType: string;
  parentName?: string;
  entityStatus?: { id: number };
}

/** How many loans of a page are checked at the same time. */
const PARALLEL_CHECKS = 4;
const MIN_SEARCH_LENGTH = 2;
const ACTIVE_LOAN_STATUS = 300;

function notBlank(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim() ? null : { required: true };
}

/**
 * Sells several loans to one investor.
 *
 * Fineract has no command for this, so each loan is sold in its own request, one after the other. Right before
 * its request every loan is checked again, so a loan that got a transfer in the meantime is not sent.
 */
@Component({
  selector: 'mifosx-bulk-loan-sale',
  templateUrl: './bulk-loan-sale.component.html',
  styleUrls: ['./bulk-loan-sale.component.scss'],
  providers: [DecimalPipe],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatIconButton,
    MatPaginator,
    MatProgressBar,
    NgTemplateOutlet
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BulkLoanSaleComponent implements OnInit, HasRunningCommand {
  private assetOwner = inject(ExternalAssetOwner);
  private assetOwnerService = inject(ExternalAssetOwnerService);
  private authenticationService = inject(AuthenticationService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private element = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private searchService = inject(SearchService);
  private settingsService = inject(SettingsService);

  readonly permission = ASSET_TRANSFER_PERMISSIONS.sale;
  readonly steps: Step[] = [
    'select',
    'review',
    'results'
  ];
  readonly pageSizes = [
    10,
    25,
    50
  ];
  readonly borrowerOf = borrowerOf;
  readonly minDate = this.settingsService.businessDate;
  readonly maxDate = this.settingsService.maxAllowedDate;

  /** The terms that every selected loan is sold on. */
  readonly saleForm = new FormGroup({
    ownerExternalId: new FormControl('', { nonNullable: true, validators: notBlank }),
    purchasePriceRatio: new FormControl<number | null>(null, [
      Validators.required,
      rangeValidator(0, 100)
    ]),
    settlementDate: new FormControl<Date | null>(this.minDate, Validators.required)
  });
  readonly searchControl = new FormControl<string | SearchHit | null>('');

  readonly step = signal<Step>('select');
  readonly stepIndex = computed(() => this.steps.indexOf(this.step()));

  /** The page of active loans that is shown. */
  readonly loans = signal<{ status: 'loading' | 'loaded' | 'failed'; items: ActiveLoan[]; total: number }>({
    status: 'loading',
    items: [],
    total: 0
  });
  readonly pageIndex = signal(0);
  readonly pageSize = signal(this.pageSizes[0]);
  private readonly filter = signal<{ clientId?: number; accountNo?: string }>({});

  /** Whether each loan shown so far can be sold. */
  private readonly checks = signal<ReadonlyMap<number, SaleCheck>>(new Map());
  /** The selected loans, also those on other pages. */
  private readonly picked = signal<ReadonlyMap<number, ActiveLoan>>(new Map());
  readonly selection = computed(() => [...this.picked().values()]);

  private readonly sellableLoans = computed(() =>
    this.loans().items.filter((loan) => this.checkOf(loan).status === 'sellable')
  );
  private readonly pickedOnPage = computed(() => this.sellableLoans().filter((loan) => this.isPicked(loan)).length);
  readonly canSelectPage = computed(() => this.sellableLoans().length > 0);
  readonly pageSelected = computed(() => this.canSelectPage() && this.pickedOnPage() === this.sellableLoans().length);
  readonly pagePartlySelected = computed(() => this.pickedOnPage() > 0 && !this.pageSelected());

  readonly searchHits = toSignal(
    this.searchControl.valueChanges.pipe(
      debounceTime(300),
      map((value) => (typeof value === 'string' ? value.trim() : '')),
      distinctUntilChanged(),
      switchMap((query) => (query.length < MIN_SEARCH_LENGTH ? of([]) : this.search(query)))
    ),
    { initialValue: [] as SearchHit[] }
  );

  /** One row for each loan that was submitted, in the order they are sent. */
  readonly results = signal<SaleResult[]>([]);
  /** The loans the terms are shown for. A late check can still change the selection, but not what was submitted. */
  readonly termsLoans = computed(() =>
    this.step() === 'results' ? this.results().map((result) => result.loan) : this.selection()
  );
  readonly totals = computed(() => totalsByCurrency(this.termsLoans()));
  /** Loans whose sale got no answer. It may exist or wait for approval, so they are checked for that before a retry. */
  private readonly unanswered = new Set<number>();
  /** True while sales are being sent, so a second click can not send them again. */
  readonly isSubmitting = signal(false);
  /** How many loans the current run sends, and how many of them are done. */
  readonly progress = signal({ done: 0, total: 0 });
  readonly soldCount = computed(() => this.countOf('sold'));
  readonly approvalCount = computed(() => this.countOf('approval'));
  readonly unknownCount = computed(() => this.countOf('unknown'));
  readonly notSoldCount = computed(() => this.countOf('failed') + this.countOf('blocked'));
  readonly retryable = computed(() => this.results().filter(canRetry));

  private loansRequest?: Subscription;
  private checksRequest?: Subscription;
  private repeatedChecks = new Subscription();

  constructor() {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (!value && Object.keys(this.filter()).length) {
        this.applyFilter({});
      }
    });
    warnBeforeUnload({
      hasUnsavedChanges: () => this.isCommandRunning() && !!this.authenticationService.getCredentials()
    });
  }

  ngOnInit() {
    this.loadLoans();
  }

  /** Whether sales are still being sent. Leaving the page then would stop them and lose their outcome. */
  isCommandRunning(): boolean {
    return this.isSubmitting();
  }

  checkOf(loan: ActiveLoan): SaleCheck {
    return this.checks().get(loan.id) ?? { status: 'checking' };
  }

  isPicked(loan: ActiveLoan): boolean {
    return this.picked().has(loan.id);
  }

  /** Translation key of the state of the transfer that blocks a sale. */
  transferLabel(check: SaleCheck): string {
    return this.assetOwner.statusLabel(check.transfer);
  }

  loadLoans() {
    this.loansRequest?.unsubscribe();
    this.checksRequest?.unsubscribe();
    // A late answer would replace the newer check of the same loan.
    this.repeatedChecks.unsubscribe();
    this.repeatedChecks = new Subscription();
    this.loans.set({ status: 'loading', items: [], total: this.loans().total });
    this.loansRequest = this.assetOwnerService
      .retrieveActiveLoans({
        ...this.filter(),
        offset: this.pageIndex() * this.pageSize(),
        limit: this.pageSize()
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          const items = page?.pageItems ?? [];
          this.loans.set({ status: 'loaded', items, total: page?.totalFilteredRecords ?? items.length });
          this.refreshPicked(items);
          this.checkLoans(items);
        },
        error: () => this.loans.set({ status: 'failed', items: [], total: 0 })
      });
  }

  changePage({ pageIndex, pageSize }: PageEvent) {
    this.pageIndex.set(pageIndex);
    this.pageSize.set(pageSize);
    this.loadLoans();
  }

  /** Checks one loan again whose check failed. */
  checkAgain(loan: ActiveLoan) {
    this.setCheck(loan, { status: 'checking' });
    this.repeatedChecks.add(
      this.check(loan)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((check) => this.setCheck(loan, check))
    );
  }

  private checkLoans(loans: ActiveLoan[]) {
    const checks = new Map(this.checks());
    loans.forEach((loan) => checks.set(loan.id, { status: 'checking' }));
    this.checks.set(checks);
    this.checksRequest = from(loans)
      .pipe(
        mergeMap((loan) => this.check(loan).pipe(map((check) => ({ loan, check }))), PARALLEL_CHECKS),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ loan, check }) => this.setCheck(loan, check));
  }

  /** Asks Fineract whether the loan can be sold now. */
  private check(loan: ActiveLoan): Observable<SaleCheck> {
    return this.assetOwnerService.retrieveTransferState(String(loan.id), true).pipe(
      map(checkSale),
      catchError(() => of<SaleCheck>({ status: 'blocked', block: 'unknown' }))
    );
  }

  private setCheck(loan: ActiveLoan, check: SaleCheck) {
    this.checks.update((checks) => new Map(checks).set(loan.id, check));
    if (check.status === 'blocked') {
      this.setPicked([loan], false);
    }
  }

  toggleLoan(loan: ActiveLoan) {
    this.setPicked([loan], !this.isPicked(loan));
  }

  /** Selects the loans on this page that can be sold, or puts them back when all of them are selected. */
  togglePage() {
    this.setPicked(this.sellableLoans(), !this.pageSelected());
  }

  clearSelection() {
    this.picked.set(new Map());
  }

  /** Keeps the selected loans in step with the list, so both show the same amounts. */
  private refreshPicked(loans: ActiveLoan[]) {
    this.setPicked(
      loans.filter((loan) => this.isPicked(loan)),
      true
    );
  }

  private setPicked(loans: ActiveLoan[], picked: boolean) {
    const selection = new Map(this.picked());
    loans.forEach((loan) => (picked ? selection.set(loan.id, loan) : selection.delete(loan.id)));
    this.picked.set(selection);
  }

  /** Clients, and active loans, with this text in their name or account number. */
  private search(query: string): Observable<SearchHit[]> {
    return this.searchService.getSearchResults(query, 'clients,loans').pipe(
      map((hits: SearchHit[]) =>
        (hits ?? []).filter((hit) => hit.entityType !== 'LOAN' || hit.entityStatus?.id === ACTIVE_LOAN_STATUS)
      ),
      // The error is shown by the error handler, and the list stays as it is.
      catchError(() => of([]))
    );
  }

  searchText(value: string | SearchHit | null): string {
    if (typeof value === 'string') {
      return value;
    }
    if (!value) {
      return '';
    }
    return `${value.entityType === 'LOAN' ? (value.parentName ?? value.entityName) : value.entityName} (${value.entityAccountNo})`;
  }

  /** Shows only the loans of the client, or only the loan, that was picked in the search box. */
  pickSearchHit(hit: SearchHit) {
    this.applyFilter(hit.entityType === 'LOAN' ? { accountNo: hit.entityAccountNo } : { clientId: hit.entityId });
  }

  private applyFilter(filter: { clientId?: number; accountNo?: string }) {
    this.filter.set(filter);
    this.pageIndex.set(0);
    this.loadLoans();
  }

  review() {
    this.saleForm.markAllAsTouched();
    if (this.saleForm.valid && this.selection().length) {
      this.openStep('review');
    }
  }

  backToSelection() {
    this.openStep('select');
  }

  /** Sends the reviewed sales. */
  submit() {
    if (this.step() !== 'review' || this.isSubmitting() || this.saleForm.invalid || !this.selection().length) {
      return;
    }
    this.unanswered.clear();
    this.results.set(this.selection().map((loan) => ({ loan, outcome: 'waiting' })));
    this.openStep('results');
    this.sell(this.selection());
  }

  /** Sends only the loans that were not sold. */
  retry() {
    if (this.isSubmitting() || !this.retryable().length) {
      return;
    }
    const loans = this.retryable().map((result) => result.loan);
    loans.forEach((loan) => this.setResult({ loan, outcome: 'waiting' }));
    this.sell(loans);
  }

  private sell(loans: ActiveLoan[]) {
    const { ownerExternalId, purchasePriceRatio, settlementDate } = this.saleForm.getRawValue();
    const dateFormat = this.settingsService.dateFormat;
    const terms = {
      ownerExternalId: ownerExternalId.trim(),
      purchasePriceRatio,
      settlementDate: this.dateUtils.formatDate(settlementDate, dateFormat),
      dateFormat,
      locale: this.settingsService.language.code
    };
    this.isSubmitting.set(true);
    this.progress.set({ done: 0, total: loans.length });
    from(loans)
      .pipe(
        concatMap((loan) => {
          this.setResult({ loan, outcome: 'running' });
          return this.sellLoan(loan, terms);
        }),
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        this.setResult(result);
        this.progress.update(({ done, total }) => ({ done: done + 1, total }));
      });
  }

  private sellLoan(loan: ActiveLoan, terms: { ownerExternalId: string }): Observable<SaleResult> {
    return this.check(loan).pipe(
      switchMap((check) => {
        if (check.status !== 'sellable') {
          const transfer = check.transfer;
          if (this.unanswered.has(loan.id)) {
            // Without a transfer, this check does not tell what came of the first request.
            if (!transfer) {
              return of<SaleResult>({ loan, outcome: 'unknown' });
            }
            // The first request did arrive: its answer was lost, but the loan went to this investor.
            if (transfer.owner?.externalId === terms.ownerExternalId) {
              return of<SaleResult>({ loan, outcome: 'sold', transferExternalId: transfer.transferExternalId });
            }
          }
          return of<SaleResult>({ loan, outcome: 'blocked', check });
        }
        return this.unanswered.has(loan.id) ? this.sellUnlessPending(loan, terms) : this.sendSale(loan, terms);
      })
    );
  }

  /** Sends the sale of a loan again only when its first request does not wait for approval. */
  private sellUnlessPending(loan: ActiveLoan, terms: object): Observable<SaleResult> {
    if (!canSeePendingSales(this.authenticationService.getCredentials()?.permissions)) {
      return of<SaleResult>({ loan, outcome: 'unknown', approvalHidden: true });
    }
    return this.assetOwnerService.retrievePendingSale(String(loan.id)).pipe(
      // An error here says nothing about the first request, so its outcome stays unknown.
      catchError(() => of(undefined)),
      switchMap((commandId) => {
        if (commandId === undefined) {
          return of<SaleResult>({ loan, outcome: 'unknown' });
        }
        return commandId === null
          ? this.sendSale(loan, terms)
          : of<SaleResult>({ loan, outcome: 'approval', commandId });
      })
    );
  }

  private sendSale(loan: ActiveLoan, terms: object): Observable<SaleResult> {
    return this.assetOwnerService.executeExternalAssetOwnerLoanCommand(String(loan.id), terms, 'sale', true).pipe(
      map((response): SaleResult =>
        isPendingApproval(response)
          ? { loan, outcome: 'approval', commandId: response.commandId }
          : { loan, outcome: 'sold', transferExternalId: response?.resourceExternalId }
      ),
      catchError((error: unknown) => {
        const result = failedSale(loan, error);
        if (result.outcome === 'unknown') {
          this.unanswered.add(loan.id);
        }
        return of(result);
      })
    );
  }

  private setResult(result: SaleResult) {
    this.results.update((results) => results.map((row) => (row.loan.id === result.loan.id ? result : row)));
  }

  private countOf(outcome: SaleResult['outcome']): number {
    return this.results().filter((result) => result.outcome === outcome).length;
  }

  /** Opens a step and moves the focus to its heading, so screen readers announce it. */
  private openStep(step: Step) {
    this.step.set(step);
    afterNextRender(() => this.element.nativeElement.querySelector<HTMLElement>('.sale-heading')?.focus(), {
      injector: this.injector
    });
  }
}
