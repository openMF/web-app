/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { Observable, Subject, catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import {
  AcquisitionBoard,
  AcquisitionStage,
  AcquisitionStageCode,
  AcquisitionStageStatus
} from '../../models/acquisition-board.model';
import { SavingsService } from '../../savings.service';

function extract(key: string): string {
  return key;
}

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

/** Savings account statuses as `SavingsAccountStatusType` names them. */
const ACCOUNT_STATUS_LABELS: Record<string, string> = {
  SUBMITTED_AND_PENDING_APPROVAL: extract('acquisition.accountStatuses.SUBMITTED_AND_PENDING_APPROVAL'),
  APPROVED: extract('acquisition.accountStatuses.APPROVED'),
  ACTIVE: extract('acquisition.accountStatuses.ACTIVE'),
  TRANSFER_IN_PROGRESS: extract('acquisition.accountStatuses.TRANSFER_IN_PROGRESS'),
  TRANSFER_ON_HOLD: extract('acquisition.accountStatuses.TRANSFER_ON_HOLD'),
  WITHDRAWN_BY_APPLICANT: extract('acquisition.accountStatuses.WITHDRAWN_BY_APPLICANT'),
  REJECTED: extract('acquisition.accountStatuses.REJECTED'),
  CLOSED: extract('acquisition.accountStatuses.CLOSED'),
  PRE_MATURE_CLOSURE: extract('acquisition.accountStatuses.PRE_MATURE_CLOSURE'),
  MATURED: extract('acquisition.accountStatuses.MATURED')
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

type AcquisitionError = 'forbidden' | 'not-found' | 'generic';

export type AcquisitionView =
  | DashboardView
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'unavailable' }
  | { kind: 'error'; error: AcquisitionError };

interface AccountKey {
  clientId: string;
  accountId: string;
}

const LOADING_VIEW: AcquisitionView = { kind: 'loading' };

function present<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined && (value as unknown) !== '';
}

function formatExactAmount(amount: string): string {
  const [
    whole,
    fraction = ''
  ] = amount.split('.');
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const significantFraction = fraction.replace(/0+$/, '');
  return significantFraction ? `${groupedWhole}.${significantFraction}` : groupedWhole;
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
  providers: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AcquisitionStatusComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly savingsService = inject(SavingsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly retry$ = new Subject<void>();

  readonly view = signal<AcquisitionView>(LOADING_VIEW);
  readonly totalStages = STAGES.length;

  ngOnInit(): void {
    // Following the parent route's data reloads the board when the account changes under a reused
    // component; switchMap drops the previous account's request so its answer can never land here.
    (this.route.parent ?? this.route).data
      .pipe(
        map((data) => accountKey(data?.['savingsAccountData'])),
        distinctUntilChanged((a, b) => a?.clientId === b?.clientId && a?.accountId === b?.accountId),
        switchMap((key) =>
          key
            ? this.retry$.pipe(
                startWith(undefined),
                switchMap(() => this.loadBoard(key))
              )
            : of<AcquisitionView>({ kind: 'unavailable' })
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((view) => this.view.set(view));
  }

  retry(): void {
    this.retry$.next();
  }

  private loadBoard(key: AccountKey): Observable<AcquisitionView> {
    return this.savingsService.getAcquisitionBoard(key.clientId, key.accountId).pipe(
      map((board): AcquisitionView => {
        if (!board || !belongsTo(board, key)) {
          return { kind: 'error', error: 'generic' };
        }
        return board.stages?.length ? dashboardView(board) : { kind: 'empty' };
      }),
      catchError((error: HttpErrorResponse) =>
        of<AcquisitionView>({
          kind: 'error',
          error: error?.status === 403 ? 'forbidden' : error?.status === 404 ? 'not-found' : 'generic'
        })
      ),
      startWith(LOADING_VIEW)
    );
  }
}
