/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import {
  catchError,
  distinctUntilChanged,
  exhaustMap,
  fromEvent,
  interval,
  map,
  of,
  Observable,
  startWith,
  Subject,
  switchMap,
  timeout
} from 'rxjs';

import type {
  EnrollmentCrmState,
  EnrollmentDashboard,
  EnrollmentDashboardAging,
  EnrollmentDashboardStage,
  EnrollmentDecision
} from 'app/tasks/enrollment-dashboard.models';
import { EnrollmentCase, TasksService } from 'app/tasks/tasks.service';
import { EnrollmentFileIndexComponent, EnrollmentFileIndexView } from './enrollment-file-index.component';
import { ENROLLMENT_STAGES, EnrollmentStageDefinition } from './enrollment-labels';
import { EnrollmentRegulatoryComponent } from './enrollment-regulatory.component';
import { EnrollmentTimelineComponent } from './enrollment-timeline.component';

const REFRESH_INTERVAL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 25_000;

/** No prospect should go longer than this without action. */
const MAX_DAYS_WITHOUT_ACTION = 10;

const NOT_AVAILABLE = extract('enrollmentStatus.notAvailable');
const UNAVAILABLE = extract('enrollmentStatus.messages.unavailable');

const CRM_STATUS_LABELS: Record<EnrollmentCrmState, string> = {
  NEW: extract('enrollmentStatus.crmStatuses.NEW'),
  DATA_COLLECTED: extract('enrollmentStatus.crmStatuses.DATA_COLLECTED'),
  IDENTIFICATION_AND_TAX_DOCUMENTS: extract('enrollmentStatus.crmStatuses.IDENTIFICATION_AND_TAX_DOCUMENTS'),
  UNDER_VERIFICATION: extract('enrollmentStatus.crmStatuses.UNDER_VERIFICATION'),
  ACTION_REQUIRED: extract('enrollmentStatus.crmStatuses.ACTION_REQUIRED'),
  VERIFIED: extract('enrollmentStatus.crmStatuses.VERIFIED'),
  HUMAN_REVIEW: extract('enrollmentStatus.crmStatuses.HUMAN_REVIEW'),
  COMPLIANCE_REVIEW: extract('enrollmentStatus.crmStatuses.COMPLIANCE_REVIEW'),
  WON: extract('enrollmentStatus.crmStatuses.WON'),
  LOST: extract('enrollmentStatus.crmStatuses.LOST'),
  UNKNOWN: NOT_AVAILABLE
};

const KYC_LEVEL_LABELS: Record<NonNullable<EnrollmentDashboardStage['kycLevel']>, string> = {
  1: extract('enrollmentStatus.stages.kycLevel1'),
  2: extract('enrollmentStatus.stages.kycLevel2'),
  3: extract('enrollmentStatus.stages.kycLevel3')
};

const AGING_INDICATORS: Record<
  EnrollmentDashboardAging['trafficLight'],
  { color: string; label: string; icon: string } | null
> = {
  NONE: null,
  UNKNOWN: null,
  YELLOW: { color: 'yellow', label: extract('enrollmentStatus.statuses.PENDING'), icon: 'schedule' },
  ORANGE: { color: 'orange', label: extract('enrollmentStatus.traffic.needsAttention'), icon: 'warning_amber' },
  RED: { color: 'red', label: extract('enrollmentStatus.traffic.overdue'), icon: 'error_outline' }
};

const SOURCE_NOTICES: Record<EnrollmentDashboard['sourceStatus'], string | null> = {
  AVAILABLE: null,
  MISSING: extract('enrollmentStatus.messages.missing'),
  STALE: extract('enrollmentStatus.messages.stale'),
  UNAVAILABLE
};

type StageView = ReturnType<typeof stageView>;

interface DashboardView {
  kind: 'dashboard';
  notice: string | null;
  observedAt: string | null;
  // Undefined when the backend does not support the field, null when the CRM did not supply a value.
  applicationId: EnrollmentDashboard['applicationId'];
  maskedIdHash: EnrollmentDashboard['maskedIdHash'];
  timeline: EnrollmentDashboard['timeline'];
  fileIndexSummary: EnrollmentDashboard['fileIndexSummary'];
  retention: EnrollmentDashboard['retention'];
  c0441: EnrollmentDashboard['c0441'];
  activeClientId: number | null;
  activatedOn: string | number[] | null;
  mifosIdPending: boolean;
  actionRequired: { stage: StageView; overdue: boolean } | null;
  stages: StageView[];
  missingSteps: { stage: StageView; requirement: string | null }[];
  decisions: EnrollmentDecision[] | null;
}

type EnrollmentView =
  DashboardView | { kind: 'loading' } | { kind: 'empty' | 'unavailable' | 'error'; message: string };

const LOADING_VIEW = { kind: 'loading' } as const;
const FILE_INDEX_CLOSED: EnrollmentFileIndexView = { kind: 'closed' };

function completedDuration(stage: EnrollmentDashboardStage | undefined) {
  const minutes = Math.floor((Date.parse(stage?.completedAt ?? '') - Date.parse(stage?.enteredAt ?? '')) / 60_000);
  if (!(minutes >= 0)) return null;
  const hours = Math.floor(minutes / 60);
  return hours >= 24
    ? { label: extract('enrollmentStatus.duration.days'), values: { days: Math.floor(hours / 24), hours: hours % 24 } }
    : { label: extract('enrollmentStatus.duration.hours'), values: { hours, minutes: minutes % 60 } };
}

function stageView(
  definition: EnrollmentStageDefinition,
  index: number,
  dashboard: EnrollmentDashboard | null,
  currentIndex: number,
  active: boolean
) {
  const data = dashboard?.stages?.find((stage) => stage.name === definition.name);
  const current = dashboard?.currentStage === definition.name;
  const crmState = current ? dashboard.crmState : null;
  const complete = definition.name === 'ACTIVATION' ? active : data?.status === 'COMPLETED';
  const inProgress = data?.status === 'IN_PROGRESS';
  const pending = !complete && currentIndex >= 0 && index > currentIndex;
  const actionRequired = crmState === 'ACTION_REQUIRED';
  const aging = data?.aging?.source === 'TWENTY_CRM_TIMELINE' && data.aging.days != null ? data.aging : null;
  const indicator = !complete && inProgress && aging ? AGING_INDICATORS[aging.trafficLight] : null;
  const isKyc = definition.name === 'BIOMETRICS_KYC';

  return {
    ...definition,
    number: index + 1,
    data,
    current,
    pending,
    // A verified stage has nothing left to do, even while the CRM has not moved on to the next one.
    finished: complete || crmState === 'VERIFIED',
    actionRequired,
    activationPending: crmState === 'WON' && !active,
    kycLevelLabel: data?.kycLevel
      ? KYC_LEVEL_LABELS[data.kycLevel]
      : isKyc && dashboard
        ? extract('enrollmentStatus.messages.kycLevelNotAvailable')
        : null,
    releaseRestricted: definition.name === 'COMPLIANCE' && !complete,
    duration: complete ? completedDuration(data) : null,
    days: aging?.days ?? null,
    indicator,
    statusLabel:
      (crmState && CRM_STATUS_LABELS[crmState]) ||
      (complete
        ? extract('enrollmentStatus.statuses.COMPLETED')
        : inProgress
          ? extract('enrollmentStatus.statuses.IN_PROGRESS')
          : pending
            ? extract('enrollmentStatus.statuses.PENDING')
            : NOT_AVAILABLE),
    markerColor: complete
      ? 'completed'
      : indicator?.color || (actionRequired ? 'orange' : inProgress ? 'current' : 'unknown'),
    markerIcon:
      (complete && 'check') ||
      indicator?.icon ||
      (actionRequired ? 'warning_amber' : inProgress ? 'schedule' : 'remove')
  };
}

/** The requirements of the current stage, or an unfinished stage itself when none are listed, then the stages after it. */
function missingSteps(stages: StageView[], currentIndex: number): DashboardView['missingSteps'] {
  if (currentIndex < 0) return [];
  const [
    current,
    ...remaining
  ] = stages.slice(currentIndex);
  const requirements = current.data?.pendingRequirements ?? [];
  const missing: (string | null)[] = requirements.length || current.finished ? requirements : [null];
  return [
    ...missing.map((requirement) => ({ stage: current, requirement })),
    ...remaining.filter((stage) => stage.pending).map((stage) => ({ stage, requirement: null as string | null }))
  ];
}

function dashboardView(enrollmentCase: EnrollmentCase, clientId: string): DashboardView {
  const dashboard = enrollmentCase.enrollmentDashboard;
  const available = dashboard?.sourceStatus === 'AVAILABLE' ? dashboard : null;
  const active =
    available?.crmState === 'WON' &&
    available.status === 'COMPLETED' &&
    available.mifosClientActive === true &&
    available.mifosClientId != null &&
    String(available.mifosClientId) === clientId;
  // A lost Opportunity or an unknown CRM state has no current stage, so nothing can be said about what follows.
  // A won one is still enrolling until its client is active.
  const enrolling = !active && !!available?.crmState && ![
      'LOST',
      'UNKNOWN'
    ].includes(available.crmState);
  const currentIndex = enrolling ? ENROLLMENT_STAGES.findIndex((stage) => stage.name === available.currentStage) : -1;
  const stages = ENROLLMENT_STAGES.map((stage, index) => stageView(stage, index, available, currentIndex, active));
  const actionRequired = stages.find((stage) => stage.actionRequired);
  const supplied = <T>(value: T | null | undefined) => (available || value === undefined ? value : null);

  return {
    kind: 'dashboard',
    notice: available
      ? available.status === 'LOST'
        ? CRM_STATUS_LABELS.LOST
        : !available.crmState || available.crmState === 'UNKNOWN'
          ? UNAVAILABLE
          : null
      : ((dashboard && SOURCE_NOTICES[dashboard.sourceStatus]) ?? UNAVAILABLE),
    observedAt: dashboard?.sourceStatus === 'STALE' ? dashboard.sourceObservedAt : null,
    applicationId: supplied(dashboard?.applicationId),
    maskedIdHash: supplied(dashboard?.maskedIdHash),
    timeline: supplied(dashboard?.timeline),
    fileIndexSummary: supplied(dashboard?.fileIndexSummary),
    retention: supplied(dashboard?.retention),
    c0441: supplied(dashboard?.c0441),
    activeClientId: active ? available.mifosClientId : null,
    // Mifos X is the source of truth for the client once it is registered.
    activatedOn: active
      ? (enrollmentCase.enrollmentStages?.find((stage) => stage.name === 'ACTIVATION')?.completedAt ??
        stages.at(-1)?.data?.completedAt ??
        null)
      : null,
    mifosIdPending: enrolling && available.crmState !== 'WON',
    actionRequired: actionRequired
      ? { stage: actionRequired, overdue: (actionRequired.days ?? 0) > MAX_DAYS_WITHOUT_ACTION }
      : null,
    stages,
    missingSteps: missingSteps(stages, currentIndex),
    decisions: available?.humanDecisions ?? null
  };
}

@Component({
  selector: 'mifosx-enrollment-status',
  templateUrl: './enrollment-status.component.html',
  styleUrls: ['./enrollment-status.component.scss'],
  imports: [
    DecimalPipe,
    DateFormatPipe,
    DatetimeFormatPipe,
    EnrollmentFileIndexComponent,
    EnrollmentRegulatoryComponent,
    EnrollmentTimelineComponent,
    MatCard,
    MatCardContent,
    MatIcon,
    MatProgressSpinner,
    NgTemplateOutlet,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EnrollmentStatusComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly tasksService = inject(TasksService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  private readonly fileIndexToggled = new Subject<boolean>();

  readonly view = signal<EnrollmentView>(LOADING_VIEW);
  /** Kept apart from the dashboard, so that refreshing it neither closes the details nor reads them again. */
  readonly fileIndex = signal<EnrollmentFileIndexView>(FILE_INDEX_CLOSED);
  readonly decisionLabels: Record<EnrollmentDecision['type'], string> = {
    HUMAN_REVIEW: extract('enrollmentStatus.decisions.humanReview'),
    CREDIT_BUREAU_AUTHORIZATION: extract('enrollmentStatus.decisions.creditBureau'),
    AML_DECISION: extract('enrollmentStatus.decisions.aml'),
    ONBOARDING_APPROVAL: extract('enrollmentStatus.decisions.onboardingApproval')
  };

  ngOnInit(): void {
    const visible$ = fromEvent(this.document, 'visibilitychange').pipe(
      startWith(null),
      map(() => this.document.visibilityState === 'visible'),
      distinctUntilChanged()
    );

    const clientId$ = (this.route.parent ?? this.route).paramMap.pipe(
      map((params) => params.get('clientId')),
      distinctUntilChanged()
    );

    clientId$
      .pipe(
        switchMap((clientId) =>
          this.fileIndexToggled.pipe(
            switchMap((open) => (open && clientId ? this.loadFileIndex(clientId) : of(FILE_INDEX_CLOSED))),
            startWith(FILE_INDEX_CLOSED)
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((fileIndex) => this.fileIndex.set(fileIndex));

    clientId$
      .pipe(
        switchMap((clientId) => {
          if (!clientId) {
            return of<EnrollmentView>({ kind: 'error', message: extract('enrollmentStatus.errors.clientNotFound') });
          }
          return visible$.pipe(
            switchMap((visible) =>
              visible
                ? interval(REFRESH_INTERVAL_MS).pipe(
                    startWith(0),
                    exhaustMap(() => this.loadDashboard(clientId)),
                    startWith(LOADING_VIEW)
                  )
                : of(LOADING_VIEW)
            )
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((view) => this.view.set(view));
  }

  toggleFileIndex(open: boolean): void {
    this.fileIndexToggled.next(open);
  }

  /** The backend logs each call as an access to the client's file. */
  private loadFileIndex(clientId: string): Observable<EnrollmentFileIndexView> {
    return this.tasksService.getEnrollmentFileIndex(clientId).pipe(
      timeout({ first: REQUEST_TIMEOUT_MS }),
      map((index): EnrollmentFileIndexView => ({ kind: 'open', index })),
      catchError((error) =>
        of<EnrollmentFileIndexView>({
          kind: 'error',
          message:
            error?.status === 403
              ? extract('enrollmentStatus.errors.forbidden')
              : error?.status === 404
                ? extract('enrollmentStatus.fileIndex.notFound')
                : extract('enrollmentStatus.fileIndex.error')
        })
      ),
      startWith<EnrollmentFileIndexView>({ kind: 'loading' })
    );
  }

  private loadDashboard(clientId: string) {
    return this.tasksService.getEnrollmentCases({ view: 'enrollment', clientId, offset: 0, limit: 1 }).pipe(
      timeout({ first: REQUEST_TIMEOUT_MS }),
      map((response): EnrollmentView => {
        const enrollmentCase = response?.pageItems?.find((item) => String(item.clientId) === clientId);
        return enrollmentCase
          ? dashboardView(enrollmentCase, clientId)
          : { kind: 'empty', message: extract('enrollmentStatus.empty') };
      }),
      catchError((error) => {
        if (error?.status === 404) return of<EnrollmentView>({ kind: 'unavailable', message: UNAVAILABLE });
        return of<EnrollmentView>({
          kind: 'error',
          message:
            error?.status === 403
              ? extract('enrollmentStatus.errors.forbidden')
              : extract('enrollmentStatus.errors.generic')
        });
      })
    );
  }
}
