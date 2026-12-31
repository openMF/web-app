/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import {
  Observable,
  Subject,
  catchError,
  distinctUntilChanged,
  exhaustMap,
  filter,
  fromEvent,
  interval,
  map,
  merge,
  of,
  scan,
  shareReplay,
  startWith,
  switchMap,
  timeout
} from 'rxjs';

import {
  AcquisitionBoard,
  AcquisitionDashboard,
  AcquisitionStage,
  AcquisitionStageCode,
  AcquisitionStageStatus
} from '../../models/acquisition-board.model';
import { SavingsService } from '../../savings.service';
import { AcquisitionDashboardComponent } from './acquisition-dashboard.component';
import { AcquisitionFileIndexView } from './acquisition-file-index.component';
import { ACCOUNT_STATUS_LABELS, formatExactAmount } from './acquisition-labels';
import { AcquisitionMomentPipe } from './acquisition-moment.pipe';

const REFRESH_INTERVAL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 25_000;

/** The four visual states of the v1.2 journey. Every backend status maps to one of them. */
type StageTone = 'completed' | 'current' | 'pending' | 'blocked';

interface StatusPresentation {
  tone: StageTone;
  icon: string;
  label: string;
}

interface StageDefinition {
  code: AcquisitionStageCode;
  label: string;
  /** Area that owns the stage, when established by the workflow. */
  area: string | null;
  dateLabel: string;
  requirement: string;
  /** Whether the backend records the user who acted on this stage. */
  hasActor: boolean;
  transaction: boolean;
}

/** Business order of the acquisition journey. The backend array order is not trusted. */
const STAGES: StageDefinition[] = [
  {
    code: 'ONBOARDING',
    label: extract('acquisition.stages.ONBOARDING'),
    area: extract('acquisition.areas.COMMERCIAL_OPERATIONS'),
    dateLabel: extract('acquisition.fields.completedOn'),
    requirement: extract('acquisition.requirements.ONBOARDING'),
    hasActor: true,
    transaction: false
  },
  {
    code: 'COMPLIANCE',
    label: extract('acquisition.stages.COMPLIANCE'),
    area: extract('acquisition.areas.COMPLIANCE'),
    dateLabel: extract('acquisition.fields.completedOn'),
    requirement: extract('acquisition.requirements.COMPLIANCE'),
    hasActor: true,
    transaction: false
  },
  {
    code: 'APPROVAL',
    label: extract('acquisition.stages.APPROVAL'),
    area: extract('acquisition.areas.INTERNAL_CONTROL'),
    dateLabel: extract('acquisition.fields.approvedOn'),
    requirement: extract('acquisition.requirements.APPROVAL'),
    hasActor: true,
    transaction: false
  },
  {
    code: 'ACTIVATION',
    label: extract('acquisition.stages.ACTIVATION'),
    area: extract('acquisition.areas.COMMERCIAL_OPERATIONS'),
    dateLabel: extract('acquisition.fields.activatedOn'),
    requirement: extract('acquisition.requirements.ACTIVATION'),
    hasActor: true,
    transaction: false
  },
  {
    code: 'DEPOSIT',
    label: extract('acquisition.stages.DEPOSIT'),
    area: null,
    dateLabel: extract('acquisition.fields.transactionDate'),
    requirement: extract('acquisition.requirements.DEPOSIT'),
    hasActor: false,
    transaction: true
  },
  {
    code: 'WITHDRAWAL',
    label: extract('acquisition.stages.WITHDRAWAL'),
    area: null,
    dateLabel: extract('acquisition.fields.transactionDate'),
    requirement: extract('acquisition.requirements.WITHDRAWAL'),
    hasActor: false,
    transaction: true
  }
];

const STATUS_PRESENTATION: Record<string, StatusPresentation> = {
  COMPLETED: { tone: 'completed', icon: 'check', label: extract('acquisition.statuses.COMPLETED') },
  CURRENT: { tone: 'current', icon: 'autorenew', label: extract('acquisition.statuses.CURRENT') },
  PENDING: { tone: 'pending', icon: 'schedule', label: extract('acquisition.statuses.PENDING') },
  BLOCKED: { tone: 'blocked', icon: 'block', label: extract('acquisition.statuses.BLOCKED') },
  CANCELLED: { tone: 'blocked', icon: 'cancel', label: extract('acquisition.statuses.CANCELLED') },
  CLOSED: { tone: 'blocked', icon: 'lock', label: extract('acquisition.statuses.CLOSED') },
  FAILED: { tone: 'blocked', icon: 'error', label: extract('acquisition.statuses.FAILED') },
  REJECTED: { tone: 'blocked', icon: 'cancel', label: extract('acquisition.statuses.REJECTED') },
  WITHDRAWN: { tone: 'blocked', icon: 'undo', label: extract('acquisition.statuses.WITHDRAWN') }
};

/** A status the dashboard does not know, or a stage the backend left out, is shown as pending and unavailable. */
const UNKNOWN_STATUS: StatusPresentation = {
  tone: 'pending',
  icon: 'help_outline',
  label: extract('acquisition.statuses.UNKNOWN')
};

export interface AcquisitionStageView {
  code: AcquisitionStageCode;
  label: string;
  area: string | null;
  dateLabel: string;
  tone: StageTone;
  icon: string;
  statusLabel: string;
  current: boolean;
  completed: boolean;
  /** The date as the backend sent it: a local date, or an offset date-time for recorded events. */
  date: string | null;
  dateHasTime: boolean;
  showActor: boolean;
  actorName: string | null;
  /** Requirement still open for an unfinished stage that is not blocked. */
  requirement: string | null;
  showReason: boolean;
  reason: string | null;
  accountStatusLabel: string | null;
  showTransaction: boolean;
  amount: number | null;
  formattedExactAmount: string | null;
  currencyCode: string | null;
  transactionId: number | null;
}

interface DashboardView {
  kind: 'dashboard';
  stages: AcquisitionStageView[];
  completedCount: number;
  current: AcquisitionStageView | null;
  blocked: AcquisitionStageView | null;
  allCompleted: boolean;
}

/** The board of a savings plugin that supports v1.3. */
interface JourneyView {
  kind: 'journey';
  dashboard: AcquisitionDashboard;
}

/** After 'generic' the last data of the account stays on screen; any other error removes it. */
type AcquisitionError = 'forbidden' | 'not-found' | 'mismatch' | 'other-account' | 'generic';

export type AcquisitionView =
  | DashboardView
  | JourneyView
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'unavailable' }
  | { kind: 'error'; error: AcquisitionError };

interface AccountKey {
  clientId: string;
  accountId: string;
}

interface AcquisitionState {
  view: AcquisitionView;
  /** When the board on screen was read. */
  readAt: string | null;
  /** The board on screen could not be refreshed, so it may be out of date. */
  refreshFailed: boolean;
}

const LOADING_VIEW: AcquisitionView = { kind: 'loading' };
const LOADING_STATE: AcquisitionState = { view: LOADING_VIEW, readAt: null, refreshFailed: false };
const FILE_INDEX_CLOSED: AcquisitionFileIndexView = { kind: 'closed' };

const ACCOUNT_CLIENT_MISMATCH = 'error.msg.acquisition.board.account.client.mismatch';

function hasData(view: AcquisitionView): boolean {
  return view.kind === 'journey' || view.kind === 'dashboard';
}

/** An outage keeps the last data of the same account, marked as such; anything else replaces it. */
function nextState(state: AcquisitionState, view: AcquisitionView): AcquisitionState {
  if (view.kind === 'error' && view.error === 'generic' && hasData(state.view)) {
    return { ...state, refreshFailed: true };
  }
  return { view, readAt: hasData(view) ? new Date().toISOString() : null, refreshFailed: false };
}

function errorOf(error: HttpErrorResponse | undefined): AcquisitionError {
  switch (error?.status) {
    case 403:
      return error.error?.errors?.some(
        (detail: { userMessageGlobalisationCode?: string }) =>
          detail?.userMessageGlobalisationCode === ACCOUNT_CLIENT_MISMATCH
      )
        ? 'mismatch'
        : 'forbidden';
    case 404:
      return 'not-found';
    default:
      return 'generic';
  }
}

function present<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined && (value as unknown) !== '';
}

function stageView(definition: StageDefinition, stage: AcquisitionStage | undefined, current: boolean) {
  const status: AcquisitionStageStatus | undefined = stage?.status;
  const presentation = (status && STATUS_PRESENTATION[status]) || UNKNOWN_STATUS;
  const completed = presentation.tone === 'completed';
  const blocked = presentation.tone === 'blocked';
  const details = stage?.details;
  const accountStatus = details?.accountStatus;

  return {
    code: definition.code,
    label: definition.label,
    area: definition.area,
    dateLabel: definition.dateLabel,
    tone: presentation.tone,
    icon: presentation.icon,
    statusLabel: presentation.label,
    current,
    completed,
    date: present(stage?.completedOn) ? stage.completedOn : null,
    dateHasTime: present(stage?.completedOn) && stage.completedOn.includes('T'),
    showActor: definition.hasActor,
    actorName: present(details?.actorName) ? details.actorName : null,
    requirement: stage && !completed && !blocked ? definition.requirement : null,
    showReason: blocked || present(details?.reason),
    reason: present(details?.reason) ? details.reason : null,
    accountStatusLabel:
      definition.code === 'ACTIVATION' && stage
        ? (present(accountStatus) && ACCOUNT_STATUS_LABELS[accountStatus]) || extract('acquisition.statuses.UNKNOWN')
        : null,
    showTransaction: definition.transaction && completed,
    amount: present(details?.amount) ? details.amount : null,
    formattedExactAmount: present(details?.amountExact) ? formatExactAmount(details.amountExact) : null,
    currencyCode: present(details?.currencyCode) ? details.currencyCode : null,
    transactionId: present(details?.transactionId) ? details.transactionId : null
  } satisfies AcquisitionStageView;
}

function dashboardView(board: AcquisitionBoard): DashboardView {
  const byCode = new Map(
    (board.stages ?? []).map((stage) => [
      stage.code,
      stage
    ])
  );
  const currentCode = present(board.currentStage)
    ? board.currentStage
    : (board.stages ?? []).find((stage) => stage.status === 'CURRENT')?.code;
  const stages = STAGES.map((definition) =>
    stageView(definition, byCode.get(definition.code), definition.code === currentCode)
  );
  const completedCount = stages.filter((stage) => stage.completed).length;

  return {
    kind: 'dashboard',
    stages,
    completedCount,
    current: stages.find((stage) => stage.current) ?? null,
    blocked: stages.find((stage) => stage.tone === 'blocked') ?? null,
    allCompleted: completedCount === stages.length
  };
}

function accountKey(accountData: { id?: unknown; clientId?: unknown } | null | undefined): AccountKey | null {
  const clientId = accountData?.clientId;
  const accountId = accountData?.id;
  return present(clientId) && present(accountId) ? { clientId: String(clientId), accountId: String(accountId) } : null;
}

/** A board that names another client or account must never be shown on this account. */
function belongsTo(board: AcquisitionBoard, key: AccountKey): boolean {
  return (
    (!present(board.clientId) || String(board.clientId) === key.clientId) &&
    (!present(board.accountId) || String(board.accountId) === key.accountId)
  );
}

@Component({
  selector: 'mifosx-acquisition-status',
  templateUrl: './acquisition-status.component.html',
  styleUrls: ['./acquisition-status.component.scss'],
  imports: [
    AcquisitionDashboardComponent,
    AcquisitionMomentPipe,
    DateFormatPipe,
    DatetimeFormatPipe,
    FormatNumberPipe,
    MatButton,
    MatCard,
    MatCardContent,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
    RouterLink,
    TranslatePipe
  ],
  providers: [
    DateFormatPipe,
    DatetimeFormatPipe,
    DecimalPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AcquisitionStatusComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly savingsService = inject(SavingsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly retry$ = new Subject<void>();
  private readonly fileIndexToggled$ = new Subject<boolean>();
  private applicationId: string | null = null;

  readonly tab = signal<AcquisitionState>(LOADING_STATE);
  /** Kept apart from the board, so that refreshing it neither closes the index nor reads it again. */
  readonly fileIndex = signal<AcquisitionFileIndexView>(FILE_INDEX_CLOSED);
  readonly totalStages = STAGES.length;

  ngOnInit(): void {
    // Savings and fixed deposit accounts use this tab. Following the parent route's data reloads the board when the
    // account changes under a reused component; switchMap drops the previous account's request so its answer can
    // never land here.
    const account$ = (this.route.parent ?? this.route).data.pipe(
      map((data) => accountKey(data?.['savingsAccountData'] ?? data?.['fixedDepositsAccountData'])),
      distinctUntilChanged((a, b) => a?.clientId === b?.clientId && a?.accountId === b?.accountId),
      shareReplay({ bufferSize: 1, refCount: true })
    );
    const isVisible = () => this.document.visibilityState !== 'hidden';
    const shown$ = fromEvent(this.document, 'visibilitychange').pipe(startWith(null), filter(isVisible));

    account$
      .pipe(
        switchMap((key) =>
          this.fileIndexToggled$.pipe(
            switchMap((open) => (open && key ? this.loadFileIndex(key) : of(FILE_INDEX_CLOSED))),
            startWith(FILE_INDEX_CLOSED)
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((fileIndex) => this.fileIndex.set(fileIndex));

    account$
      .pipe(
        switchMap((key) =>
          key
            ? shown$.pipe(
                // Reads at once when the page becomes visible again, in place of a read that is still running, then
                // every 30 seconds while it stays visible. The timer and Retry never start a second read.
                switchMap(() =>
                  merge(
                    interval(REFRESH_INTERVAL_MS).pipe(
                      startWith(0),
                      filter(isVisible),
                      map(() => this.loadBoard(key))
                    ),
                    this.retry$.pipe(map(() => this.loadBoard(key).pipe(startWith(LOADING_VIEW))))
                  ).pipe(exhaustMap((request) => request))
                ),
                scan(nextState, LOADING_STATE),
                startWith(LOADING_STATE)
              )
            : of<AcquisitionState>({ ...LOADING_STATE, view: { kind: 'unavailable' } })
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((state) => this.show(state));
  }

  retry(): void {
    this.retry$.next();
  }

  toggleFileIndex(open: boolean): void {
    this.fileIndexToggled$.next(open);
  }

  /** The index on screen belongs to one Opportunity, so it closes when that one changes or cannot be confirmed. */
  private show(state: AcquisitionState): void {
    const applicationId = state.view.kind === 'journey' ? state.view.dashboard.applicationId : null;
    if (applicationId !== this.applicationId) {
      this.applicationId = applicationId;
      this.fileIndexToggled$.next(false);
    }
    this.tab.set(state);
  }

  /** The backend logs each call as an access to the file of the customer. */
  private loadFileIndex(key: AccountKey): Observable<AcquisitionFileIndexView> {
    return this.savingsService.getAcquisitionFileIndex(key.clientId, key.accountId).pipe(
      timeout({ first: REQUEST_TIMEOUT_MS }),
      map((index): AcquisitionFileIndexView =>
        // The Opportunity changed since the board was read: the next refresh shows it.
        index && (index.applicationId === null || index.applicationId === this.applicationId)
          ? { kind: 'open', index }
          : { kind: 'error', message: extract('acquisition.fileIndex.error') }
      ),
      catchError((error: HttpErrorResponse) =>
        of<AcquisitionFileIndexView>({
          kind: 'error',
          message:
            error?.status === 403 ? extract('acquisition.errors.forbidden') : extract('acquisition.fileIndex.error')
        })
      ),
      startWith<AcquisitionFileIndexView>({ kind: 'loading' })
    );
  }

  private loadBoard(key: AccountKey): Observable<AcquisitionView> {
    return this.savingsService.getAcquisitionBoard(key.clientId, key.accountId).pipe(
      timeout({ first: REQUEST_TIMEOUT_MS }),
      map((board): AcquisitionView => {
        if (!board || !belongsTo(board, key)) {
          return { kind: 'error', error: 'other-account' };
        }
        if (board.dashboard) {
          return { kind: 'journey', dashboard: board.dashboard };
        }
        return board.stages?.length ? dashboardView(board) : { kind: 'empty' };
      }),
      catchError((error: HttpErrorResponse) => of<AcquisitionView>({ kind: 'error', error: errorOf(error) }))
    );
  }
}
