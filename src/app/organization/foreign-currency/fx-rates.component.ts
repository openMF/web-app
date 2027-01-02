/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, DOCUMENT, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl } from '@angular/forms';
import { DateAdapter, NativeDateAdapter } from '@angular/material/core';
import { MatCalendar } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { _ as extract, TranslateService } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import {
  confirmDiscardChanges,
  HasUnsavedChanges,
  warnBeforeUnload
} from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { filter, firstValueFrom, fromEvent, interval, merge, Observable } from 'rxjs';
import { TreasuryUserComponent } from '../treasury/shared/treasury-user.component';
import { fxError } from './foreign-currency-error';
import { hasFxPermission } from './foreign-currency.guard';
import {
  FxBranch,
  FxBranchActivation,
  FxDraft,
  FxRateContext,
  FxRatePreview,
  FxRateRequest,
  validFxDecimal
} from './foreign-currency.models';
import { ForeignCurrencyService, FX_PAGE_SIZE } from './foreign-currency.service';
import { FxPolicyComponent } from './fx-policy.component';
import { FxRateHistoryComponent } from './fx-rate-history.component';
import { cleanDecimal, effectiveRate, FxRatePipe, isHigher, rateText, sameDecimal } from './fx-rate-math';
import { FxRateReviewData, FxRateReviewDialogComponent } from './fx-rate-review-dialog.component';

export const FX_REFRESH_MS = 60_000;
/** The backend accepts at most this many branches in one request. */
export const FX_MAX_BRANCHES = 100;
const DEFAULT_RATE_DECIMALS = 4;

/** One branch of the table. The controls hold what the user typed, the rest is what the backend last said. */
export interface FxBranchRow {
  branch: FxBranch;
  selected: boolean;
  buyPoints: FormControl<string>;
  sellPoints: FormControl<string>;
  /** Revision that the values in the controls are based on, which is what the backend compares. */
  version: number;
  /** Latest revision of the date, draft or published. */
  latest?: FxDraft;
  /** Revision of the date that tellers can work with. */
  published?: FxDraft;
  /** Last revision published before the date. */
  earlier?: FxDraft;
  activation?: FxBranchActivation;
}

export interface FxOutcome {
  kind: 'DRAFT' | 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'UNKNOWN';
  publish: boolean;
  request: FxRateRequest;
  /** Maker-checker request that another user has to approve. */
  commandId?: number;
  reason?: string;
}

/** Organization > Foreign Exchange: daily rate, points of every branch, publication and teller sessions. */
@Component({
  selector: 'mifosx-fx-rates',
  templateUrl: './fx-rates.component.html',
  styleUrls: [
    './foreign-currency.scss',
    './fx-rates.component.scss'
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    FxPolicyComponent,
    FxRateHistoryComponent,
    FxRatePipe,
    MatCalendar,
    MatIcon,
    MatProgressBar,
    MatTableModule,
    TreasuryUserComponent
  ],
  // Its own adapter, so that the calendar follows the language of the page without changing other date pickers.
  providers: [{ provide: DateAdapter, useClass: NativeDateAdapter }]
})
export class FxRatesComponent implements OnInit, HasUnsavedChanges {
  private readonly api = inject(ForeignCurrencyService);
  private readonly auth = inject(AuthenticationService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly fb = inject(FormBuilder);

  readonly pointSides = [
    'buyPoints',
    'sellPoints'
  ] as const;
  readonly statusIcons: Partial<Record<string, string>> = {
    NO_PUBLISHED_RATE: 'remove_circle_outline',
    NO_ACTIVE_SESSION: 'schedule',
    RESTART_PENDING: 'warning',
    SYNCHRONIZED: 'check_circle'
  };
  readonly dailyBaseRate: FormControl<string>;
  /** Only chosen by the user where the backend has not confirmed a national currency. */
  readonly quoteCurrency: FormControl<string>;
  context?: FxRateContext;
  effectiveDate = '';
  rows: FxBranchRow[] = [];
  phase: 'idle' | 'loading' | 'reviewing' | 'saving' = 'idle';
  refreshing = false;
  error = '';
  outcome?: FxOutcome;
  /** When the session statuses were read. Undefined when the last attempt failed, so no old status looks current. */
  checkedAt?: Date;
  /** Grows with every change on the server that the history has to show. */
  historyVersion = 0;
  /** Recreates the calendar when the language changes, because it reads its month and day names only once. */
  calendarLanguage: string[] = [];
  private revisions: FxDraft[] = [];
  private earlier = new Map<number, FxDraft>();
  private initialRate = '';

  constructor() {
    const translate = inject(TranslateService);
    const adapter = inject<DateAdapter<Date>>(DateAdapter);
    const document = inject(DOCUMENT);
    this.dailyBaseRate = this.decimalControl('', true);
    this.quoteCurrency = this.fb.nonNullable.control('');
    this.quoteCurrency.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.fillAll());
    const localize = () => {
      adapter.setLocale(translate.currentLang || 'en-US');
      this.calendarLanguage = [translate.currentLang];
    };
    localize();
    translate.onLangChange.pipe(takeUntilDestroyed()).subscribe(localize);
    merge(interval(FX_REFRESH_MS), fromEvent(document, 'visibilitychange'))
      .pipe(
        filter(() => !document.hidden && this.monitored && !this.refreshing),
        takeUntilDestroyed()
      )
      .subscribe(() => void this.refreshStatus());
    warnBeforeUnload(this);
  }

  ngOnInit() {
    void this.reload();
  }

  get busy() {
    return this.phase !== 'idle';
  }
  get decimals() {
    return this.context?.rateDisplayDecimals ?? DEFAULT_RATE_DECIMALS;
  }
  get isToday() {
    return !!this.context && this.effectiveDate === this.context.businessDate;
  }
  /** Points have a meaning, and therefore rates a value, only for the pair that the backend confirmed. */
  get interpreted() {
    return !!this.context?.nationalCurrency;
  }
  /** False in plugin versions from before the publication of rates, whatever the tenant enabled. */
  get publicationSupported() {
    return !!this.context?.branchActivations;
  }
  get monitored() {
    return this.isToday && this.publicationSupported && this.interpreted;
  }
  get canCreate() {
    return this.isToday && this.allowed('CREATE_BASE_TELLER_FX_RATE');
  }
  get canPublish() {
    return this.isToday && this.context!.capabilities.publicationEnabled && this.allowed('PUBLISH_BASE_TELLER_FX_RATE');
  }
  get selectedRows() {
    return this.rows.filter((row) => row.selected);
  }
  get selectableRows() {
    return this.rows.filter((row) => this.selectable(row));
  }
  get columns() {
    return [
      ...(this.canCreate || this.canPublish ? ['select'] : []),
      'branch',
      'buyPoints',
      'sellPoints',
      ...(this.interpreted ? [
            'purchaseRate',
            'saleRate'
          ] : []),
      'updated',
      ...(this.monitored ? ['activation'] : [])
    ];
  }
  get publishedCount() {
    return this.rows.filter((row) => row.published).length;
  }
  get lastUpdate() {
    return newest(this.rows.map((row) => row.latest));
  }
  /** What the rate on the screen is compared with: the one in force, or the one before if that is what it shows. */
  get previousRate() {
    const inForce = newest(this.rows.map((row) => row.published));
    return inForce && !sameDecimal(inForce.dailyBaseRate, this.dailyBaseRate.value)
      ? inForce
      : newest(this.rows.map((row) => row.earlier));
  }
  get calendarDate() {
    return toDate(this.effectiveDate);
  }
  get lastCalendarDate() {
    return toDate(this.context!.businessDate);
  }
  get changed() {
    return this.rateEdited || this.rows.some((row) => row.selected || this.edited(row));
  }

  hasUnsavedChanges() {
    return this.phase === 'saving' || (this.canCreate && (this.rateEdited || this.rows.some((r) => this.edited(r))));
  }

  /** A user who cannot create rates may only release the draft of somebody else, unchanged. */
  selectable(row: FxBranchRow) {
    return (
      this.canCreate ||
      (this.canPublish &&
        row.latest?.status === 'DRAFT' &&
        sameDecimal(row.latest.dailyBaseRate, this.dailyBaseRate.value))
    );
  }

  /** A selected branch shows the rate it would get, any other branch the one it has. */
  rate(row: FxBranchRow, side: 'purchase' | 'sale') {
    if (!row.selected) return side === 'purchase' ? row.published?.purchaseRate : row.published?.saleRate;
    const points = side === 'purchase' ? row.buyPoints : row.sellPoints;
    return this.dailyBaseRate.valid && points.valid ? effectiveRate(this.dailyBaseRate.value, points.value) : null;
  }

  /** Accepted by the backend, but usually a sign typed the wrong way round. */
  inverted(row: FxBranchRow) {
    const purchase = this.rate(row, 'purchase');
    const sale = this.rate(row, 'sale');
    return !!purchase && !!sale && isHigher(purchase, sale);
  }

  stale(row: FxBranchRow) {
    return (row.latest?.version ?? 0) !== row.version;
  }

  toggle(row: FxBranchRow, selected: boolean) {
    row.selected = selected && this.selectable(row);
    this.clearMessages();
  }

  toggleAll(selected: boolean) {
    this.rows.forEach((row) => this.toggle(row, selected));
  }

  /** What is typed for a branch is meant to be saved, so the branch joins the selection. */
  edit(row: FxBranchRow) {
    this.toggle(row, true);
  }

  clearMessages() {
    this.error = '';
    if (!this.unsettled) this.outcome = undefined;
  }

  discard() {
    this.fillAll();
    this.clearMessages();
  }

  /** Gives up the edits of one branch for the values that somebody else saved meanwhile. */
  useLatest(row: FxBranchRow) {
    this.fill(row);
    row.selected = false;
    // A rate that nobody typed here was only kept for this branch.
    if (!this.dailyBaseRate.dirty && !this.rows.some((other) => other.selected || this.edited(other)))
      this.dailyBaseRate.reset(this.initialRate);
    this.clearMessages();
  }

  async selectDate(date: Date | null) {
    const effectiveDate = date && toIsoDate(date);
    if (!effectiveDate || this.busy || effectiveDate === this.effectiveDate) return;
    if (this.hasUnsavedChanges() && !(await firstValueFrom(confirmDiscardChanges(this.dialog)))) return;
    this.outcome = undefined;
    await this.reload(effectiveDate);
  }

  /** Reads a date from the server again and drops what was typed. Without a date, the current business date. */
  reload(date?: string) {
    return this.run(async () => {
      const context = await this.read(this.api.getAdminContext());
      const effectiveDate = date ?? context.businessDate;
      const revisions = await this.revisionsOf(effectiveDate);
      const earlier =
        context.branchActivations && context.nationalCurrency && effectiveDate === context.businessDate
          ? await this.publishedBefore(effectiveDate, context.branches)
          : new Map<number, FxDraft>();
      this.context = context;
      this.effectiveDate = effectiveDate;
      this.revisions = revisions;
      this.earlier = earlier;
      this.checkedAt = new Date();
      this.historyVersion++;
      this.rows = context.branches.map((branch) => ({
        branch,
        selected: false,
        buyPoints: this.decimalControl('', false),
        sellPoints: this.decimalControl('', false),
        version: 0
      }));
      const quoteCurrency =
        context.nationalCurrency ??
        revisions[0]?.quoteCurrency ??
        context.currencies.find((currency) => currency.code !== 'USD')?.code ??
        '';
      this.quoteCurrency.setValue(quoteCurrency);
    });
  }

  /**
   * Reads revisions and session statuses again without touching what the user is working on: a selected or edited
   * branch keeps its values and the revision they are based on, and is marked if somebody else saved a newer one.
   */
  async refreshStatus() {
    if (this.busy || this.refreshing || !this.context) return;
    const followsToday = this.isToday && !this.changed;
    this.refreshing = true;
    try {
      await this.refresh();
      // The business date moved on while the page was open and nobody was working on it.
      if (followsToday && !this.isToday) void this.reload();
    } catch {
      this.statusUnavailable();
    } finally {
      this.refreshing = false;
      this.repaint();
    }
  }

  /** Previews the selected branches on the server, asks for confirmation and sends exactly what was confirmed. */
  review(publish: boolean) {
    return this.run(async () => {
      if (!(publish ? this.canPublish : this.canCreate)) return;
      this.clearMessages();
      const rows = this.selectedRows;
      this.error = this.problem(rows);
      if (this.error) return;
      const request = this.request(rows);
      const preview = await this.preview(request);
      if (!preview) return;
      this.phase = 'reviewing';
      this.repaint();
      if (!(await this.confirmed(publish, preview))) return;
      this.phase = 'saving';
      // The token is used here once and kept nowhere, so an edit always needs a new review.
      await this.submit(publish, rows, { ...request, previewToken: preview.previewToken });
    });
  }

  private async preview(request: FxRateRequest) {
    try {
      return await this.read(this.api.previewRateDraft(request));
    } catch (error) {
      if (this.destroyRef.destroyed) return undefined;
      this.error = rateError(error);
      // Shows which branches somebody else changed, if that is why the review was refused.
      await this.refresh([]).catch(() => this.statusUnavailable());
      return undefined;
    }
  }

  private async submit(publish: boolean, rows: FxBranchRow[], request: FxRateRequest) {
    const outcome: FxOutcome = { kind: publish ? 'PUBLISHED' : 'DRAFT', publish, request };
    try {
      if (publish) {
        const result = await this.read(this.api.publishRates(request));
        if (result.status === 'PENDING_APPROVAL') {
          outcome.kind = 'PENDING';
          outcome.commandId = result.commandId;
        }
      } else {
        await this.read(this.api.createRateDraft(request));
      }
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      // Without an answer from the plugin nobody knows yet whether the rates were saved.
      outcome.kind = !error?.status || error.status >= 500 ? 'UNKNOWN' : 'REJECTED';
      outcome.reason = rateError(error);
    }
    this.outcome = outcome;
    const accepted = outcome.kind !== 'REJECTED' && outcome.kind !== 'UNKNOWN';
    try {
      await this.refresh(accepted ? rows.map(({ branch }) => branch.id) : []);
    } catch {
      // The outcome of the write stands, even if the new values cannot be read.
      this.statusUnavailable();
      if (accepted) this.error = extract('fx.rates.errors.refresh');
    }
  }

  private get unsettled() {
    return this.outcome?.kind === 'PENDING' || this.outcome?.kind === 'UNKNOWN';
  }

  /** Finds out what became of a request that waits for approval or that got no answer. */
  private async follow() {
    const outcome = this.outcome;
    if (!outcome || !this.unsettled) return;
    if (this.saved(outcome)) {
      this.outcome = { ...outcome, kind: outcome.publish ? 'PUBLISHED' : 'DRAFT', reason: undefined };
      if (outcome.kind === 'PENDING') return;
      const sent = outcome.request.branches.map(({ officeId }) => officeId);
      this.rows
        .filter(({ branch }) => sent.includes(branch.id))
        .forEach((row) => {
          row.selected = false;
          this.fill(row);
        });
    } else if (outcome.commandId && this.canReadAudits) {
      const result = await this.read(this.api.getRequestResult(outcome.commandId)).catch((): undefined => undefined);
      if (result?.processingResult === 'Rejected' && this.outcome === outcome)
        this.outcome = { ...outcome, kind: 'REJECTED', reason: extract('fx.rates.errors.requestRejected') };
    }
  }

  /** True when the revision that follows the reviewed one is, in every branch, exactly what this user sent. */
  private saved({ request, publish }: FxOutcome) {
    return request.branches.every((sent) =>
      this.revisions.some(
        (revision) =>
          revision.officeId === sent.officeId &&
          revision.quoteCurrency === request.quoteCurrency &&
          revision.version === sent.expectedVersion + 1 &&
          revision.status === (publish ? 'PUBLISHED' : 'DRAFT') &&
          revision.createdBy === this.context!.operatorId &&
          sameDecimal(revision.dailyBaseRate, request.dailyBaseRate) &&
          sameDecimal(revision.buyPoints, sent.buyPoints) &&
          sameDecimal(revision.sellPoints, sent.sellPoints)
      )
    );
  }

  /** @param settled Branches whose values are on the server now, so that nothing of them is kept. */
  private async refresh(settled?: number[]) {
    const context = await this.read(this.api.getAdminContext());
    const revisions = await this.revisionsOf(this.effectiveDate);
    // A review that started meanwhile works with the values it has read.
    if (!settled && this.busy) return;
    const fixed = this.rows.filter(
      (row) => !settled?.includes(row.branch.id) && (row.selected || (this.canCreate && this.edited(row)))
    );
    // The rate also stays while a branch is in work, because the rates shown for that branch are based on it.
    const keepRate = fixed.length > 0 || (!settled && this.canCreate && this.rateEdited);
    this.context = context;
    this.revisions = revisions;
    this.checkedAt = new Date();
    this.historyVersion++;
    this.rows.forEach((row) => {
      this.describe(row);
      if (fixed.includes(row)) return;
      row.selected = false;
      this.fill(row);
    });
    this.initialRate = this.serverRate();
    if (!keepRate) this.dailyBaseRate.reset(this.initialRate);
    await this.follow();
  }

  private async confirmed(publish: boolean, preview: FxRatePreview) {
    const data: FxRateReviewData = {
      publish,
      preview,
      decimals: this.decimals,
      changes: preview.changes.map((change) => {
        const row = this.rows.find(({ branch }) => branch.id === change.branch.id);
        return { ...change, inForce: row?.published, earlier: row?.earlier };
      })
    };
    const dialog = this.dialog.open<FxRateReviewDialogComponent, FxRateReviewData, boolean>(
      FxRateReviewDialogComponent,
      { data, width: '800px', maxWidth: '95vw', autoFocus: 'dialog', restoreFocus: true }
    );
    return (await firstValueFrom(dialog.afterClosed())) === true;
  }

  private problem(rows: FxBranchRow[]) {
    this.dailyBaseRate.markAsTouched();
    rows.forEach((row) => {
      row.buyPoints.markAsTouched();
      row.sellPoints.markAsTouched();
    });
    if (!this.dailyBaseRate.valid) return extract('fx.rates.errors.baseRate');
    if (!this.quoteCurrency.value) return extract('fx.rates.errors.currencyDisabled');
    if (!rows.length) return extract('fx.rates.errors.noBranch');
    if (rows.length > FX_MAX_BRANCHES) return extract('fx.rates.errors.tooManyBranches');
    if (rows.some((row) => !row.buyPoints.valid || !row.sellPoints.valid)) return extract('fx.rates.errors.points');
    if (this.interpreted && rows.some((row) => !this.rate(row, 'purchase') || !this.rate(row, 'sale')))
      return extract('fx.rates.errors.effectiveRate');
    return rows.some((row) => this.stale(row)) ? extract('fx.rates.errors.changed') : '';
  }

  private request(rows: FxBranchRow[]): FxRateRequest {
    return {
      effectiveDate: this.effectiveDate,
      baseCurrency: 'USD',
      quoteCurrency: this.quoteCurrency.value,
      dailyBaseRate: cleanDecimal(this.dailyBaseRate.value),
      branches: rows.map((row) => ({
        officeId: row.branch.id,
        expectedVersion: row.version,
        buyPoints: cleanDecimal(row.buyPoints.value),
        sellPoints: cleanDecimal(row.sellPoints.value)
      }))
    };
  }

  /** Revisions of the date for every branch, newest first. Only a day with many revisions needs a second page. */
  private async revisionsOf(effectiveDate: string) {
    const revisions: FxDraft[] = [];
    for (let size = FX_PAGE_SIZE; size === FX_PAGE_SIZE;) {
      const page = await this.read(this.api.getRateRevisions({ effectiveDate, offset: revisions.length }));
      revisions.push(...page);
      size = page.length;
    }
    return revisions;
  }

  /** The last rate of each branch from an earlier date, which the points of a new day start from. */
  private async publishedBefore(date: string, branches: FxBranch[]) {
    const found = new Map<number, FxDraft>();
    const readPage = async (officeId?: number, offset = 0) => {
      const page = await this.read(
        this.api.getRateRevisions({ status: 'PUBLISHED', offset, ...(officeId ? { officeId } : {}) })
      );
      for (const revision of page) {
        if (revision.effectiveDate < date && !found.has(revision.officeId)) found.set(revision.officeId, revision);
      }
      return page.length === FX_PAGE_SIZE;
    };
    if (await readPage()) {
      // Branches with no publication among the newest ones are asked for one by one.
      for (const { id } of branches) {
        for (let offset = 0; !found.has(id) && (await readPage(id, offset));) offset += FX_PAGE_SIZE;
      }
    }
    return found;
  }

  private fillAll() {
    this.rows.forEach((row) => {
      row.selected = false;
      this.describe(row);
      this.fill(row);
    });
    this.initialRate = this.serverRate();
    this.dailyBaseRate.reset(this.initialRate);
  }

  private describe(row: FxBranchRow) {
    const own = this.revisions.filter(
      ({ officeId, quoteCurrency }) => officeId === row.branch.id && quoteCurrency === this.quoteCurrency.value
    );
    row.latest = own[0];
    row.earlier = this.earlier.get(row.branch.id);
    row.activation = this.monitored
      ? this.context!.branchActivations!.find(({ officeId }) => officeId === row.branch.id)
      : undefined;
    row.published = newest([
      own.find(({ status }) => status === 'PUBLISHED'),
      row.activation?.publishedRevision
    ]);
  }

  private fill(row: FxBranchRow) {
    row.version = row.latest?.version ?? 0;
    row.buyPoints.reset(this.serverPoints(row, 'buyPoints'));
    row.sellPoints.reset(this.serverPoints(row, 'sellPoints'));
  }

  private serverPoints(row: FxBranchRow, side: 'buyPoints' | 'sellPoints') {
    const source = row.latest ?? row.earlier;
    return source ? rateText(source[side], this.decimals, true) : '';
  }

  /** A publisher without permission to create starts from the rate of the drafts that wait to be published. */
  private serverRate() {
    const latest = this.rows.map((row) => row.latest);
    const source =
      (this.canCreate ? undefined : newest(latest.filter((revision) => revision?.status === 'DRAFT'))) ??
      newest(latest);
    return source ? rateText(source.dailyBaseRate, this.decimals) : '';
  }

  private get rateEdited() {
    return !sameDecimal(this.dailyBaseRate.value, this.initialRate);
  }

  private edited(row: FxBranchRow) {
    // Compared with the revision the values came from. A stale branch counts as edited, or it would not be stale.
    return (
      this.stale(row) ||
      !sameDecimal(row.buyPoints.value, this.serverPoints(row, 'buyPoints')) ||
      !sameDecimal(row.sellPoints.value, this.serverPoints(row, 'sellPoints'))
    );
  }

  private statusUnavailable() {
    this.checkedAt = undefined;
    this.rows.forEach((row) => (row.activation = undefined));
  }

  private get permissions() {
    return this.auth.getCredentials()?.permissions ?? [];
  }

  private allowed(permission: string) {
    return hasFxPermission(this.permissions, permission);
  }

  /** Fineract tells the result of a maker-checker request only to users who may read audits. */
  private get canReadAudits() {
    return this.allowed('READ_AUDIT') || this.permissions.includes('ALL_FUNCTIONS_READ');
  }

  private decimalControl(value: string, positive: boolean) {
    return this.fb.nonNullable.control(value, (control) =>
      validFxDecimal(cleanDecimal(control.value), positive) ? null : { decimal: true }
    );
  }

  private read<T>(source: Observable<T>) {
    return firstValueFrom(source.pipe(takeUntilDestroyed(this.destroyRef)));
  }

  private async run(action: () => Promise<void>) {
    if (this.busy) return;
    this.phase = 'loading';
    this.error = '';
    try {
      await action();
    } catch (error) {
      this.error = rateError(error);
    } finally {
      this.phase = 'idle';
      this.repaint();
    }
  }

  private repaint() {
    if (!this.destroyRef.destroyed) this.cdr.markForCheck();
  }
}

function rateError(error: Parameters<typeof fxError>[0]) {
  const message = fxError(error);
  // Nothing was edited between the preview and the request, so only somebody else can have made them differ.
  if (message === 'fx.stale') return extract('fx.rates.errors.changed');
  return message === 'fx.executionUnavailable' ? extract('fx.publicationUnavailable') : message;
}

function newest(revisions: (FxDraft | undefined)[]) {
  return revisions.reduce((last, next) => (next && (!last || next.id > last.id) ? next : last), undefined);
}

/** Read as a local day. Date.parse would take it as midnight UTC, which is the day before in the Americas. */
function toDate(isoDate: string) {
  const [
    year,
    month,
    day
  ] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function toIsoDate(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}
