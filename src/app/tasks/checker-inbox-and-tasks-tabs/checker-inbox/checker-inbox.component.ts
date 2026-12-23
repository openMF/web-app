/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  DestroyRef,
  ChangeDetectorRef,
  ViewChild,
  ElementRef,
  afterNextRender,
  Injector
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { SelectionModel } from '@angular/cdk/collections';
import { FormBuilder, FormControl, FormGroup } from '@angular/forms';
import { MatTableModule, MatTableDataSource } from '@angular/material/table';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { ClientsService } from 'app/clients/clients.service';
import {
  catchError,
  debounceTime,
  defaultIfEmpty,
  distinctUntilChanged,
  finalize,
  from,
  map,
  mergeMap,
  Observable,
  of,
  Subscription,
  switchMap,
  tap,
  timer,
  timeout,
  toArray
} from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { CheckerInboxCountService } from '../../checker-inbox-count.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from 'app/system/system.service';
import {
  CheckerSearchTemplate,
  MakerCheckerReadFailure,
  makerCheckerReadFailure,
  TasksService
} from '../../tasks.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { serializeMakerCheckerDate } from './maker-checker-date-serializer';
import { LegalFormId } from 'app/clients/models/legal-form.enum';
import type { ResolvedMakerCheckers } from '../../common-resolvers/getmakercheckers.resolver';
import {
  AuditPresentation,
  LegalForm,
  MakerCheckerRecord,
  canReviewRequest,
  checkerPermission,
  clientLegalForm,
  hasCheckerAuthority,
  isOwnRequest,
  isPendingAudit,
  personTypeSource,
  presentAudit,
  requestedLegalForm
} from './checker-inbox-audit';

interface BulkActionResult {
  action: string;
  succeeded: number;
  failed: { id: number; error?: string }[];
  unknown?: number[];
}
type Decision = 'approve' | 'reject' | 'delete';
type Outcome = { id: number; state: 'succeeded' | 'failed' | 'unknown' };
type PersonState = LegalForm | 'loading' | 'unavailable' | 'notApplicable';
/** Why an inbox read failed: denied by Fineract, an unreadable answer, or any other failure. */
const searchFailureKeys: Record<MakerCheckerReadFailure, string> = {
  load: extract('checkerInbox.error.load'),
  forbidden: extract('checkerInbox.error.forbidden'),
  invalid: extract('checkerInbox.error.invalid')
};

const personTypeKeys: Record<PersonState, string> = {
  [LegalFormId.PERSON]: extract('checkerInbox.review.personIndividual'),
  [LegalFormId.ENTITY]: extract('labels.inputs.Legal Entity'),
  unknown: extract('labels.catalogs.Unknown'),
  unavailable: extract('checkerInbox.review.unavailable'),
  loading: extract('checkerInbox.review.personLoading'),
  notApplicable: extract('checkerInbox.review.personNotApplicable')
};
/** Client legal-form reads in flight at once. */
const personLookupConcurrency = 4;

@Component({
  selector: 'mifosx-checker-inbox',
  templateUrl: './checker-inbox.component.html',
  styleUrls: ['./checker-inbox.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTableModule,
    MatIcon,
    MatMenuModule,
    MatButtonModule,
    MatTooltip,
    MatAutocompleteModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CheckerInboxComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private tasksService = inject(TasksService);
  private formBuilder = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  private clientsService = inject(ClientsService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private authenticationService = inject(AuthenticationService);
  private injector = inject(Injector);
  private settings = inject(SettingsService);
  @ViewChild('detailPanel', { read: ElementRef }) private detailElement?: ElementRef<HTMLElement>;
  get timestampFormat(): string {
    return this.settings.datetimeFormat || 'dd MMM yyyy HH:mm';
  }
  private counts = inject(CheckerInboxCountService);
  private systemService = inject(SystemService);
  /** Fineract's enable-same-maker-checker setting; off until read, so own requests stay locked by default. */
  private sameMakerCheckerEnabled = false;
  readonly checkerInboxWorkspace = true;
  searchData: MakerCheckerRecord[] = [];
  makerCheckerTemplate: CheckerSearchTemplate = {};
  private loadedScope = '';
  private routeRequest: number | undefined;
  private detailOpener?: HTMLElement;
  datesOpen = false;
  @ViewChild('dateStart') private dateStart?: ElementRef<HTMLInputElement>;
  @ViewChild('inboxSearch') private inboxSearch?: ElementRef<HTMLInputElement>;
  @ViewChild('dateTrigger', { read: ElementRef }) private dateTrigger?: ElementRef<HTMLButtonElement>;
  checkerData = false;
  loading = false;
  searchError = false;
  /** Why the last inbox read failed; only meaningful while `searchError` is set. */
  searchFailure: MakerCheckerReadFailure = 'load';
  processing = false;
  confirming = false;
  processingCount = 0;
  actionResult: BulkActionResult | null = null;
  private searchRequestId = 0;
  private filterRevision = 0;
  private searchSubscription?: Subscription;
  private detailSubscription?: Subscription;
  private customerWasSelected = false;
  makerCheckerSearchForm: FormGroup;
  rejectionForm = this.formBuilder.group({ comment: [{ value: '', disabled: true }] });
  minDate = new Date(2000, 0, 1);
  maxDate = new Date(2100, 0, 1);
  dataSource = new MatTableDataSource<MakerCheckerRecord>([]);
  selection = new SelectionModel<MakerCheckerRecord>(true, [], true, (a, b) => a.id === b.id);
  customerControl = new FormControl<string | any>('');
  customers: any[] = [];
  trackRow = (_index: number, row: MakerCheckerRecord) => row.id;
  displayedColumns = [
    'select',
    'action',
    'resource',
    'user',
    'status',
    'id'
  ];
  readonly LegalFormId = LegalFormId;
  /** Keys chosen inside template conditionals, which `translations:extract` cannot read. */
  readonly personKeys = {
    requestedValue: extract('checkerInbox.review.personRequestedValue'),
    filterCount: extract('checkerInbox.review.personFilterCount')
  };
  /** Narrows the loaded list only; it is never sent to `/makercheckers`, which cannot filter by legal form. */
  personTypeControl = new FormControl<LegalFormId | ''>('', { nonNullable: true });
  private textFilter = '';
  /** Legal forms for this session scope only, by client ID; never written to browser storage. */
  private clientTypes = new Map<number, LegalForm | 'loading' | 'unavailable'>();
  /** legalFormId submitted by pending CREATE CLIENT requests, by request ID. */
  private requestedTypes = new Map<number, LegalForm | 'loading' | 'unavailable'>();
  private clientQueue: number[] = [];
  private activeLookups = 0;
  private personLookups = new Subscription();
  private requestedLookup?: Subscription;
  private personScope = '';
  newestFirst = true;
  selectedId: number | null = null;
  detail: MakerCheckerRecord | null = null;
  detailLoading = false;
  detailError = false;
  jsonOpen = false;
  presentation: AuditPresentation = presentAudit(null);

  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (data: { makerCheckerResource: ResolvedMakerCheckers; makerCheckerTemplate: CheckerSearchTemplate }) => {
          this.makerCheckerTemplate = data.makerCheckerTemplate || {};
          const resolved = data.makerCheckerResource;
          this.loadedScope = resolved?.scope ?? '';
          this.setRecords(this.loadedScope === this.counts.scope() ? (resolved?.rows ?? []) : []);
          // A failed first read is an error, never an empty inbox; Refresh reads it again.
          if (resolved?.failure) this.failSearch(resolved.failure);
        }
      );
    this.destroyRef.onDestroy(() => {
      this.searchSubscription?.unsubscribe();
      this.detailSubscription?.unsubscribe();
      this.personLookups.unsubscribe();
    });
  }

  ngOnInit() {
    this.createMakerCheckerSearchForm();
    this.systemService
      .getConfigurationByName('enable-same-maker-checker', true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config: { enabled?: boolean }) => {
          this.sameMakerCheckerEnabled = config?.enabled === true;
          this.changeDetectorRef.markForCheck();
        },
        // Users who cannot read configurations keep the default; Fineract still decides on approval.
        error: () => {}
      });
    this.authenticationService.isAuthenticated$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((authenticated) => {
      if (!authenticated) {
        this.invalidateSearch();
        this.setRecords([]);
        this.customers = [];
        this.customerWasSelected = false;
        this.customerControl.setValue('', { emitEvent: false });
        this.personTypeControl.setValue('', { emitEvent: false });
        this.resetPersonTypes();
        this.actionResult = null;
        this.loading = false;
        this.changeDetectorRef.markForCheck();
      }
    });
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('request')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((request) => {
        this.clearDetail();
        const id = Number(request);
        this.routeRequest = Number.isSafeInteger(id) && id > 0 ? id : undefined;
        this.openRouteRequest();
        this.changeDetectorRef.markForCheck();
      });
    this.makerCheckerSearchForm.valueChanges
      .pipe(
        map(() => ++this.filterRevision),
        tap(() => this.invalidateSearch()),
        debounceTime(250),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((revision) => {
        if (revision === this.filterRevision) this.loadMakerCheckers();
      });
    this.customerControl.valueChanges
      .pipe(
        tap((value) => {
          if (typeof value === 'string') this.applyFilter(value);
          const selected = typeof value === 'object' && !!value?.id;
          if (selected || this.customerWasSelected) {
            this.customerWasSelected = selected;
            this.invalidateSearch();
            this.loadMakerCheckers();
          }
        }),
        distinctUntilChanged(),
        switchMap((value) => timer(300).pipe(switchMap(() => this.searchCustomers(value)))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((customers) => {
        this.customers = this.customerControl.value ? customers : [];
        this.changeDetectorRef.markForCheck();
      });
    this.personTypeControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Rows hidden by the new type must not stay selected for a bulk decision.
      this.selection.clear();
      this.clearDetail();
      this.refreshFilter();
      this.changeDetectorRef.markForCheck();
    });
  }

  createMakerCheckerSearchForm() {
    this.makerCheckerSearchForm = this.formBuilder.group(
      {
        makerDateTimeFrom: [''],
        makerDateTimeTo: [''],
        makerId: [''],
        actionName: [''],
        entityName: [''],
        resourceId: ['']
      },
      {
        validators: (group) => {
          const from = group.get('makerDateTimeFrom')?.value,
            to = group.get('makerDateTimeTo')?.value;
          for (const date of [
            from,
            to
          ]) {
            if (
              date &&
              (!(date instanceof Date) ||
                !serializeMakerCheckerDate(date) ||
                date < this.minDate ||
                date > this.maxDate)
            )
              return { date: true };
          }
          return from && to && from > to ? { dateOrder: true } : null;
        }
      }
    );
  }

  get canLeave(): boolean {
    return !this.busy || !this.authenticationService.getCredentials();
  }

  get busy(): boolean {
    return this.processing || this.confirming;
  }

  private lockFilters(locked: boolean): void {
    for (const control of [
      this.makerCheckerSearchForm,
      this.personTypeControl
    ])
      if (locked) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
  }

  search() {
    this.loadMakerCheckers();
  }

  resetFilters() {
    if (this.busy) return;
    this.makerCheckerSearchForm.reset({}, { emitEvent: false });
    this.personTypeControl.setValue('', { emitEvent: false });
    this.customerWasSelected = false;
    this.customerControl.setValue('');
    this.customers = [];
    this.invalidateSearch();
    this.loadMakerCheckers();
  }

  private invalidateSearch(): void {
    ++this.searchRequestId;
    this.searchSubscription?.unsubscribe();
    this.selection.clear();
    this.clearDetail();
    this.loading = true;
  }

  private searchParams(): any {
    const value = this.makerCheckerSearchForm.value;
    const selected = this.customerControl.value;
    return {
      ...value,
      makerDateTimeFrom: serializeMakerCheckerDate(value.makerDateTimeFrom),
      makerDateTimeTo: serializeMakerCheckerDate(value.makerDateTimeTo),
      clientId: typeof selected === 'object' ? selected?.id : undefined
    };
  }

  private loadMakerCheckers(): void {
    if (this.processing) return;
    ++this.filterRevision;
    this.invalidateSearch();
    if (this.makerCheckerSearchForm.invalid) {
      this.loading = false;
      return;
    }
    const requestId = this.searchRequestId;
    const scope = this.counts.scope();
    this.searchError = false;
    this.searchSubscription = this.tasksService
      .getMakerCheckerData(this.searchParams())
      .pipe(
        finalize(() => {
          if (requestId === this.searchRequestId) {
            this.loading = false;
            this.openRouteRequest();
          }
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: (response: MakerCheckerRecord[]) => {
          if (requestId !== this.searchRequestId) return;
          if (scope !== this.counts.scope()) {
            this.setRecords([]);
            this.failSearch('load');
            return;
          }
          this.loadedScope = scope;
          this.setRecords(response);
        },
        error: (error: unknown) => {
          if (requestId === this.searchRequestId) this.failSearch(makerCheckerReadFailure(error));
        }
      });
  }

  private failSearch(failure: MakerCheckerReadFailure): void {
    this.searchError = true;
    this.searchFailure = failure;
  }

  searchFailureKey(): string {
    return searchFailureKeys[this.searchFailure];
  }

  /** Whether a filter on the server query or on the loaded list is set, so an empty list means "no match". */
  hasActiveFilters(): boolean {
    return (
      Object.values(this.makerCheckerSearchForm.getRawValue()).some(
        (value) => value !== '' && value !== null && value !== undefined
      ) ||
      !!this.customerControl.value ||
      !!this.personTypeControl.value
    );
  }

  private setRecords(records: MakerCheckerRecord[]): void {
    this.searchData = records;
    this.checkerData = records.length > 0;
    this.dataSource.data = [...records].sort((a, b) => (this.newestFirst ? b.id - a.id : a.id - b.id));
    this.dataSource.filterPredicate = (row, filter) => {
      const [
        person,
        text
      ] = filter.split('\u0000');
      return (!person || this.personState(row) === Number(person)) && this.matchesText(row, text);
    };
    this.textFilter =
      typeof this.customerControl.value === 'string' ? this.customerControl.value.trim().toLocaleLowerCase() : '';
    this.refreshFilter();
    this.selection.clear();
    this.classify(this.dataSource.data);
  }

  private matchesText(row: MakerCheckerRecord, text: string): boolean {
    return [
      row.id,
      row.resourceId,
      row.clientName,
      row.clientId,
      row.loanAccountNo,
      row.savingsAccountNo,
      row.maker,
      row.actionName,
      row.entityName
    ].some((value) =>
      String(value ?? '')
        .toLocaleLowerCase()
        .includes(text)
    );
  }

  /** MatTableDataSource skips the predicate for an empty filter, so a type-only filter still needs a value. */
  private refreshFilter(): void {
    const person = this.personTypeControl.value;
    this.dataSource.filter = person || this.textFilter ? `${person}\u0000${this.textFilter}` : '';
  }

  /** Forgets every legal form and cancels outstanding reads (refresh, logout, tenant or user change). */
  private resetPersonTypes(): void {
    const lookups = this.personLookups;
    this.personLookups = new Subscription();
    this.clientQueue = [];
    this.activeLookups = 0;
    this.clientTypes.clear();
    this.requestedTypes.clear();
    this.personScope = this.counts.scope();
    lookups.unsubscribe();
  }

  /** Reads the legal forms the displayed requests need, in display order, without blocking the list. */
  private classify(records: MakerCheckerRecord[]): void {
    if (this.personScope !== this.counts.scope()) this.resetPersonTypes();
    const queue = new Set<number>();
    for (const row of records) {
      const source = personTypeSource(row);
      if (source.kind === 'client' && !this.clientTypes.has(source.clientId)) queue.add(source.clientId);
    }
    // Requests queued for an earlier filter and not started yet are dropped.
    this.clientQueue = [...queue];
    this.pumpClientLookups();
    this.loadRequestedTypes();
  }

  private pumpClientLookups(): void {
    while (this.activeLookups < personLookupConcurrency && this.clientQueue.length) {
      const clientId = this.clientQueue.shift();
      if (this.clientTypes.has(clientId)) continue;
      const scope = this.personScope;
      this.clientTypes.set(clientId, 'loading');
      this.activeLookups++;
      this.personLookups.add(
        this.clientsService
          .getClientLegalForm(clientId)
          .pipe(
            map((client): LegalForm | 'unavailable' => clientLegalForm(client, clientId) ?? 'unavailable'),
            catchError(() => of('unavailable' as const)),
            defaultIfEmpty('unavailable' as const)
          )
          .subscribe((type) => {
            if (scope !== this.personScope || scope !== this.counts.scope()) return;
            this.clientTypes.set(clientId, type);
            this.activeLookups--;
            this.personTypesChanged();
            this.pumpClientLookups();
          })
      );
    }
  }

  /** One checker-scoped read returns every pending CREATE CLIENT payload; only legalFormId is kept. */
  private loadRequestedTypes(): void {
    // A read in flight checks for newer requests itself once it settles.
    if (this.requestedLookup) return;
    const ids = this.dataSource.data
      .filter((row) => personTypeSource(row).kind === 'pendingClient' && !this.requestedTypes.has(row.id))
      .map((row) => row.id);
    if (!ids.length) return;
    const scope = this.personScope;
    ids.forEach((id) => this.requestedTypes.set(id, 'loading'));
    let settled = false;
    const lookup = new Subscription();
    this.requestedLookup = lookup;
    this.personLookups.add(lookup);
    lookup.add(
      this.tasksService
        .getMakerCheckerData({ actionName: 'CREATE', entityName: 'CLIENT', includeJson: true })
        .pipe(
          map(
            (records: MakerCheckerRecord[]) =>
              new Map(
                records.map((record) => [
                  record.id,
                  requestedLegalForm(record)
                ])
              )
          ),
          catchError(() => of(null)),
          defaultIfEmpty(null),
          // Runs once this read has released its subscription, whether it settled or was cancelled.
          finalize(() => {
            this.personLookups.remove(lookup);
            if (this.requestedLookup === lookup) this.requestedLookup = undefined;
            // Requests that appeared while this read was in flight. A cancelled read (refresh, logout, destroy) stops here.
            if (settled) this.loadRequestedTypes();
          })
        )
        .subscribe((submitted) => {
          if (scope !== this.personScope || scope !== this.counts.scope()) return;
          ids.forEach((id) =>
            this.requestedTypes.set(id, submitted?.has(id) ? (submitted.get(id) ?? 'unknown') : 'unavailable')
          );
          settled = true;
          this.personTypesChanged();
        })
    );
  }

  /** Reads the selected request's client before the rest of the queue. */
  private prioritizePersonType(record: MakerCheckerRecord): void {
    const source = personTypeSource(record);
    if (source.kind !== 'client' || this.clientTypes.has(source.clientId) || this.personScope !== this.counts.scope())
      return;
    this.clientQueue = [
      source.clientId,
      ...this.clientQueue.filter((id) => id !== source.clientId)
    ];
    this.pumpClientLookups();
  }

  private personTypesChanged(): void {
    // A type filter shows a row once its legal form is confirmed; selection is left untouched.
    if (this.personTypeControl.value) this.refreshFilter();
    this.changeDetectorRef.markForCheck();
  }

  private personState(row: MakerCheckerRecord): PersonState {
    const source = personTypeSource(row);
    if (source.kind === 'client') return this.clientTypes.get(source.clientId) ?? 'loading';
    if (source.kind === 'pendingClient') return this.requestedTypes.get(row.id) ?? 'loading';
    return source.kind === 'unresolved' ? 'unknown' : 'notApplicable';
  }

  personTypeLabel(row: MakerCheckerRecord): string {
    return personTypeKeys[this.personState(row)];
  }

  /** A pending CREATE CLIENT shows the submitted type, which is not yet a client's classification. */
  isRequestedPersonType(row: MakerCheckerRecord): boolean {
    const state = this.personState(row);
    return (
      personTypeSource(row).kind === 'pendingClient' && (state === LegalFormId.PERSON || state === LegalFormId.ENTITY)
    );
  }

  /** Customer requests a type filter hides because their legal form is not confirmed. */
  unclassifiedCount(): number {
    return this.dataSource.data.filter((row) => {
      const state = this.personState(row);
      return (
        state !== 'notApplicable' &&
        state !== LegalFormId.PERSON &&
        state !== LegalFormId.ENTITY &&
        this.matchesText(row, this.textFilter)
      );
    }).length;
  }

  /** The detail panel labels the client's current type and any type the request asks for separately. */
  detailPersonTypes(): { label: string; value: string }[] {
    if (!this.detail) return [];
    const source = personTypeSource(this.detail);
    const requested = requestedLegalForm(this.detail);
    const requestedEntry = {
      label: extract('checkerInbox.review.personRequested'),
      value: personTypeKeys[requested ?? 'unknown']
    };
    if (source.kind === 'pendingClient') return [requestedEntry];
    if (source.kind !== 'client') return [
        { label: extract('checkerInbox.review.personType'), value: personTypeKeys[this.personState(this.detail)] }
      ];
    const current = {
      label: extract('checkerInbox.review.personCurrent'),
      value: personTypeKeys[this.clientTypes.get(source.clientId) ?? 'loading']
    };
    return requested === undefined ? [current] : [
          current,
          requestedEntry
        ];
  }

  private searchCustomers(value: string | any) {
    if (typeof value !== 'string' || value.trim().length < 2) return of([]);
    const scope = this.counts.scope();
    return this.clientsService.searchByText(value.trim(), 0, 20).pipe(
      map((response: any) => (scope === this.counts.scope() ? response?.content || [] : [])),
      catchError(() => of([]))
    );
  }

  displayCustomer(customer: any): string {
    return typeof customer === 'string' ? customer : customer?.displayName || customer?.accountNumber || '';
  }

  detailEligible(): boolean {
    return (
      !!this.detail &&
      this.canAction(this.detail) &&
      isPendingAudit(this.detail) &&
      this.dataSource.filteredData.some((row) => row.id === this.detail.id)
    );
  }
  isPending = isPendingAudit;
  checkerPermission = checkerPermission;
  ownRequest(row: MakerCheckerRecord): boolean {
    return isOwnRequest(row, this.authenticationService.getCredentials());
  }
  /** A locked row is locked as an own request only when the checker permission alone would allow it. */
  lockedAsOwnRequest(row: MakerCheckerRecord): boolean {
    return this.ownRequest(row) && canReviewRequest(row, this.authenticationService.getCredentials(), true);
  }
  canAction(row: MakerCheckerRecord): boolean {
    return canReviewRequest(row, this.authenticationService.getCredentials(), this.sameMakerCheckerEnabled);
  }
  hasActionableRows(): boolean {
    return this.dataSource.filteredData.some((row) => this.canAction(row));
  }
  isAllSelected(): boolean {
    const eligible = this.dataSource.filteredData.filter((row) => this.canAction(row));
    return eligible.length > 0 && eligible.every((row) => this.selection.isSelected(row));
  }
  masterToggle() {
    if (this.busy || this.loading || this.searchError || this.makerCheckerSearchForm.invalid) return;
    if (this.isAllSelected()) this.selection.clear();
    else this.dataSource.filteredData.filter((row) => this.canAction(row)).forEach((row) => this.selection.select(row));
  }
  toggleRow(row: MakerCheckerRecord): void {
    if (!this.busy && !this.loading && !this.searchError && !this.makerCheckerSearchForm.invalid && this.canAction(row))
      this.selection.toggle(row);
  }
  checkboxLabel(row?: MakerCheckerRecord): string {
    return this.translateService.instant(
      row
        ? this.selection.isSelected(row)
          ? extract('checkerInbox.review.deselect')
          : extract('checkerInbox.review.select')
        : this.isAllSelected()
          ? extract('checkerInbox.review.deselectAll')
          : extract('checkerInbox.review.selectAll'),
      { id: row?.id }
    );
  }

  /** Users with any checker permission always see the decision controls; they enable only for eligible requests. */
  showDecisionToolbar(): boolean {
    return hasCheckerAuthority(this.authenticationService.getCredentials());
  }

  /** The selected requests a decision would act on now: still listed, pending and reviewable by this user. */
  decisionTargets(): MakerCheckerRecord[] {
    return this.selection.selected.filter(
      (row) =>
        this.canAction(row) && isPendingAudit(row) && this.dataSource.filteredData.some((item) => item.id === row.id)
    );
  }

  /** Decisions need a settled, valid list from this session and at least one eligible selected request. */
  canDecide(): boolean {
    const scope = this.counts.scope();
    return (
      !this.busy &&
      !this.loading &&
      !this.searchError &&
      !this.makerCheckerSearchForm.invalid &&
      !!scope &&
      scope === this.loadedScope &&
      this.decisionTargets().length > 0
    );
  }

  resourceTitle(row: MakerCheckerRecord): string {
    return (
      row.loanAccountNo ||
      row.savingsAccountNo ||
      row.clientName ||
      `${row.entityName} ${row.resourceId ?? '#' + row.id}`
    );
  }

  resourceLink(row: MakerCheckerRecord): string[] | null {
    if (Number.isSafeInteger(row.clientId) && row.clientId > 0) return [
        '/clients',
        String(row.clientId),
        'general'
      ];
    if (row.entityName === 'CLIENT' && Number.isSafeInteger(row.resourceId) && row.resourceId > 0) return [
        '/clients',
        String(row.resourceId),
        'general'
      ];
    return null;
  }

  actionClass(row: MakerCheckerRecord): string {
    return (
      ({ CREATE: 'create', DELETE: 'delete', DISBURSE: 'disburse', ACTIVATE: 'activate' } as Record<string, string>)[
        row.actionName
      ] || 'update'
    );
  }

  toggleDateFilter(): void {
    if (this.datesOpen) {
      this.closeDateFilter();
      return;
    }
    this.datesOpen = true;
    afterNextRender(() => this.dateStart?.nativeElement.focus(), { injector: this.injector });
  }

  closeDateFilter(): void {
    this.datesOpen = false;
    this.dateTrigger?.nativeElement.focus();
  }

  private openRouteRequest(): void {
    if (!this.routeRequest || this.busy || this.loading || this.searchError || this.makerCheckerSearchForm.invalid)
      return;
    const id = this.routeRequest;
    this.routeRequest = undefined;
    this.openDetail(this.searchData.find((row) => row.id === id) || { id, actionName: '', entityName: '' });
  }

  openDetail(row: MakerCheckerRecord, opener?: HTMLElement): void {
    if (this.busy || this.loading || this.searchError || this.makerCheckerSearchForm.invalid) return;
    this.clearDetail();
    const scope = this.counts.scope();
    if (!scope || scope !== this.loadedScope) return;
    this.detailOpener = opener;
    this.selectedId = row.id;
    this.detailLoading = true;
    this.prioritizePersonType(row);
    afterNextRender(() => this.detailElement?.nativeElement.focus(), { injector: this.injector });
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    const hasAuditRead = permissions.some((permission) => [
        'ALL_FUNCTIONS',
        'ALL_FUNCTIONS_READ',
        'READ_AUDIT'
      ].includes(permission));
    const detailRequest = hasAuditRead
      ? this.tasksService.getCheckerInboxDetail(row.id)
      : row.actionName && row.entityName
        ? this.tasksService.getPendingCheckerRecord(row, true)
        : of(undefined);
    this.detailSubscription = detailRequest
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.selectedId === row.id) this.detailLoading = false;
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe({
        next: (detail: MakerCheckerRecord) => {
          if (this.selectedId !== row.id) return;
          if (scope !== this.counts.scope()) {
            this.clearDetail();
            return;
          }
          if (!detail || detail.id !== row.id) {
            this.detailError = true;
            return;
          }
          this.detail = detail;
          this.presentation = presentAudit(detail.commandAsJson);
          this.prioritizePersonType(detail);
        },
        error: () => {
          if (this.selectedId === row.id) this.detailError = true;
        }
      });
  }

  closeDetail(): void {
    const opener = this.detailOpener;
    this.clearDetail();
    afterNextRender(
      () => {
        if (this.selectedId !== null) return;
        if (opener?.isConnected && opener.getClientRects().length && !opener.matches(':disabled')) opener.focus();
        else this.inboxSearch?.nativeElement.focus();
      },
      { injector: this.injector }
    );
  }

  private clearDetail(): void {
    this.detailOpener = undefined;
    this.detailSubscription?.unsubscribe();
    this.selectedId = null;
    this.detail = null;
    this.presentation = presentAudit(null);
    this.detailError = false;
    this.detailLoading = false;
    this.jsonOpen = false;
    this.rejectionForm.reset();
  }

  approveChecker() {
    this.confirmDecision('approve');
  }
  rejectChecker() {
    this.confirmDecision('reject');
  }
  deleteChecker() {
    this.confirmDecision('delete');
  }
  decideDetail(action: Decision): void {
    if (this.detail && isPendingAudit(this.detail)) this.confirmDecision(action, [this.detail]);
  }

  private confirmDecision(action: Decision, records = this.selection.selected): void {
    if (this.busy || this.loading || this.searchError || this.makerCheckerSearchForm.invalid) return;
    const snapshot = records.filter(
      (row) =>
        this.canAction(row) && isPendingAudit(row) && this.dataSource.filteredData.some((item) => item.id === row.id)
    );
    const scope = this.counts.scope();
    if (!snapshot.length || !scope || scope !== this.loadedScope) return;
    this.confirming = true;
    this.lockFilters(true);
    const heading =
      action === 'approve'
        ? extract('labels.heading.Approve Checker')
        : action === 'reject'
          ? extract('labels.heading.Reject Checker')
          : extract('labels.heading.Delete Checker');
    const context =
      action === 'approve'
        ? extract('checkerInbox.review.confirmApprove')
        : action === 'reject'
          ? extract('checkerInbox.review.confirmReject')
          : extract('checkerInbox.review.confirmDelete');
    const question = this.translateService.instant(context, {
      count: snapshot.length,
      ids: snapshot.map((row) => '#' + row.id).join(', ')
    });
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: this.translateService.instant(heading),
          // Deleting removes only the pending request, never the customer or account it concerns.
          dialogContext:
            action === 'delete'
              ? `${this.translateService.instant(extract('checkerInbox.review.confirmDeleteScope'))} ${question}`
              : question,
          type: action === 'approve' ? 'Basic' : 'Strong'
        }
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.confirming = false;
        this.lockFilters(false);
        if (response?.confirm && scope === this.counts.scope()) this.processRecords(action, snapshot, scope);
        this.openRouteRequest();
        this.changeDetectorRef.markForCheck();
      });
  }

  private processRecords(action: Decision, records: MakerCheckerRecord[], scope: string): void {
    const selected = records.filter(
      (row) => this.canAction(row) && this.dataSource.filteredData.some((item) => item.id === row.id)
    );
    if (!selected.length || this.processing || this.loading || this.searchError || this.makerCheckerSearchForm.invalid)
      return;
    this.processing = true;
    this.lockFilters(true);
    this.actionResult = null;
    this.processingCount = selected.length;
    this.selection.clear();
    this.clearDetail();
    from(selected)
      .pipe(
        mergeMap((item) => this.processOne(action, item, scope), 4),
        toArray()
      )
      .subscribe((results) => {
        if (scope !== this.counts.scope()) {
          this.processing = false;
          this.processingCount = 0;
          this.lockFilters(false);
          this.changeDetectorRef.markForCheck();
          return;
        }
        this.actionResult = {
          action,
          succeeded: results.filter((result) => result.state === 'succeeded').length,
          failed: results.filter((result) => result.state === 'failed').map((result) => ({ id: result.id })),
          unknown: results.filter((result) => result.state === 'unknown').map((result) => result.id)
        };
        this.processing = false;
        this.lockFilters(false);
        this.processingCount = 0;
        this.reload();
        this.changeDetectorRef.markForCheck();
      });
  }

  private processOne(action: Decision, item: MakerCheckerRecord, scope: string): Observable<Outcome> {
    if (scope !== this.counts.scope() || scope !== this.loadedScope) return of({ id: item.id, state: 'failed' });
    // Recheck pending membership with the checker-scoped endpoint immediately before writing.
    return this.tasksService.getPendingCheckerRecord(item).pipe(
      timeout(30000),
      switchMap((fresh: MakerCheckerRecord) => {
        if (
          scope !== this.counts.scope() ||
          !fresh ||
          fresh.id !== item.id ||
          fresh.actionName !== item.actionName ||
          fresh.entityName !== item.entityName ||
          !isPendingAudit(fresh) ||
          !this.canAction(fresh)
        )
          return of<Outcome>({ id: item.id, state: 'failed' });
        const request =
          action === 'delete'
            ? this.tasksService.deleteMakerChecker(item.id)
            : this.tasksService.executeMakerCheckerAction(item.id, action);
        return request.pipe(
          timeout(30000),
          map((result: any): Outcome => ({
            id: item.id,
            state:
              result?.errors?.length || result?.rollbackTransaction || result?.transactionNotCommitted || result?.error
                ? 'failed'
                : result &&
                    (result.commandId === item.id ||
                      (!result.commandId && Number.isSafeInteger(result.resourceId) && result.resourceId > 0))
                  ? 'succeeded'
                  : 'unknown'
          })),
          catchError((error: any) =>
            of<Outcome>({ id: item.id, state: error?.status >= 400 && error.status < 500 ? 'failed' : 'unknown' })
          )
        );
      }),
      catchError(() => of<Outcome>({ id: item.id, state: 'failed' }))
    );
  }

  applyFilter(filterValue = '') {
    this.textFilter = filterValue.trim().toLocaleLowerCase();
    this.refreshFilter();
    this.selection.clear();
    this.clearDetail();
  }

  setOrder(newest: boolean): void {
    this.newestFirst = newest;
    this.selection.clear();
    this.setRecords(this.searchData);
  }

  reload() {
    this.resetPersonTypes();
    this.loadMakerCheckers();
    // A filtered list cannot establish the global pending total. Only an explicit
    // refresh/decision needs this extra read; editing filters never duplicates it.
    if (Object.values(this.searchParams()).some((value) => value !== '' && value !== null && value !== undefined))
      this.tasksService
        .getMakerCheckerData()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
  }
}
