/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, NgClass, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatChip } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { _ as extract, TranslateService } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import {
  EMPTY,
  Subject,
  TimeoutError,
  catchError,
  distinctUntilChanged,
  filter,
  map,
  merge,
  of,
  startWith,
  switchMap,
  timeout
} from 'rxjs';
import { CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS, creditOriginationRefresh } from './credit-origination-refresh';
import {
  CreditOriginationSequence,
  CreditOriginationStageGuidance,
  originationSequence,
  stageGuidance
} from './credit-origination-guidance';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import {
  CREDIT_ORIGINATION_SCORE_WEIGHTS,
  CREDIT_ORIGINATION_TERMINAL_STATUSES,
  CreditOriginationBoard,
  CreditOriginationScoreComponent,
  CreditOriginationStage,
  isApplicationId,
  normalizeCreditOriginationBoard
} from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import {
  AGING_LABELS,
  CRM_SYNC_LABELS,
  CUSTOMER_PROFILE_LABELS,
  DECISION_LABELS,
  SCORE_OUTCOME_LABELS,
  COMPONENT_LABELS,
  COMPONENT_STATUS_LABELS,
  ENTRY_SOURCE_LABELS,
  evidenceSourceLabel,
  loanStatusLabel,
  sourceStatusLabel,
  stageLabel,
  stageStatusLabel,
  statusClass
} from './credit-origination-labels';

export type CreditOriginationError =
  'unauthorized' | 'forbidden' | 'not-found' | 'crm-unavailable' | 'network' | 'invalid' | 'generic';

export function creditOriginationError(error: unknown): CreditOriginationError {
  if (error instanceof TimeoutError) return 'network';
  const status = error instanceof HttpErrorResponse ? error.status : -1;
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404 || status === 405 || status === 501) return 'not-found';
  // A CRM prospect board needs a Twenty CRM projection observed within the last minute.
  if (status === 503) return 'crm-unavailable';
  return status === 0 ? 'network' : 'generic';
}

/** A link to an existing Mifos X screen; relative routes are resolved against the loan route. */
export interface CreditOriginationWorkflowLink {
  route: (string | number)[];
  label: string;
  icon: string;
  relative: boolean;
}

interface TimelineEntry {
  on: string;
  kind: string;
  stage: string;
  source?: string | null;
  actor?: string | number | null;
  decision?: string | null;
  humanDecision?: boolean;
}

@Component({
  selector: 'mifosx-credit-origination-status',
  templateUrl: './credit-origination-status.component.html',
  styleUrls: ['./credit-origination-status.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatCardContent,
    MatChip,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
    NgClass,
    NgTemplateOutlet,
    RouterLink
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditOriginationStatusComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly route = inject(ActivatedRoute);
  private readonly loansService = inject(LoansService);
  private readonly auth = inject(AuthenticationService);
  private readonly translateService = inject(TranslateService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private readonly numberFormat = toSignal(
    this.translateService.onLangChange.pipe(map(({ lang }) => new Intl.NumberFormat(lang))),
    { initialValue: new Intl.NumberFormat(this.translateService.currentLang || 'en-US') }
  );

  readonly evidenceSourceLabel = evidenceSourceLabel;
  readonly loanStatusLabel = loanStatusLabel;
  readonly sourceStatusLabel = sourceStatusLabel;
  readonly stageLabel = stageLabel;
  readonly stageStatusLabel = stageStatusLabel;
  readonly statusClass = statusClass;
  readonly profileLabels = CUSTOMER_PROFILE_LABELS;
  readonly outcomeLabels = SCORE_OUTCOME_LABELS;
  readonly weights = CREDIT_ORIGINATION_SCORE_WEIGHTS;
  readonly mandatoryCodes = [
    'IDENTITY',
    'BANK_STATEMENTS',
    'LEGAL_DOCUMENTATION'
  ];

  /** A Fineract loan application, or a Twenty CRM application that has no Mifos X loan yet. */
  mode: 'loan' | 'prospect' = 'loan';
  board: CreditOriginationBoard | null = null;
  sequence: CreditOriginationSequence = originationSequence(null);
  isLoading = true;
  isRefreshing = false;
  isUnavailable = false;
  error: CreditOriginationError | null = null;
  selectedCode: string | null = null;

  mandatoryComponents: CreditOriginationScoreComponent[] = [];
  optionalComponents: CreditOriginationScoreComponent[] = [];
  scoreComponents: CreditOriginationScoreComponent[] | null = null;
  pendingScoreRequirements: string[] = [];
  timeline: TimelineEntry[] = [];
  completedCount = 0;

  ngOnInit(): void {
    // The prospect route carries the CRM Application ID itself; the loan route is a child of the loan.
    const prospect = this.route.snapshot?.paramMap?.has('applicationId') === true;
    this.mode = prospect ? 'prospect' : 'loan';
    const params = prospect ? this.route.paramMap : this.route.parent?.paramMap;
    if (!params) {
      this.showUnavailable();
      return;
    }
    // A new identifier cancels the previous request so another application's board is never shown.
    params
      .pipe(
        map((values) => values.get(prospect ? 'applicationId' : 'loanId')),
        distinctUntilChanged(),
        switchMap((id) => {
          this.setBoard(null);
          if (!id || !(prospect ? isApplicationId(id) : /^[1-9]\d*$/.test(id))) {
            this.showUnavailable();
            return EMPTY;
          }
          return merge(
            this.reload,
            creditOriginationRefresh(this.document).pipe(
              filter(
                () =>
                  !this.isLoading &&
                  !this.isRefreshing &&
                  this.error !== 'unauthorized' &&
                  this.error !== 'forbidden' &&
                  this.error !== 'not-found'
              )
            )
          ).pipe(
            startWith(undefined),
            switchMap(() => {
              this.isLoading = !this.board;
              this.isRefreshing = !!this.board;
              this.isUnavailable = false;
              this.error = null;
              this.changeDetectorRef.markForCheck();
              const request = prospect
                ? this.loansService.getCreditProspectOriginationBoard(id)
                : this.loansService.getCreditOriginationBoard(id);
              return request.pipe(
                timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS),
                map((response) => {
                  const board = normalizeCreditOriginationBoard(response);
                  // A CRM application that already has a loan is answered with that loan's board.
                  const matches = prospect ? board?.applicationId === id : board?.creditApplicationId === Number(id);
                  return board && matches ? board : ('invalid' as const);
                }),
                catchError((error: unknown) => of(creditOriginationError(error)))
              );
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (typeof result === 'string') {
          this.error = result;
          if (result !== 'network') this.setBoard(null);
        } else {
          this.setBoard(result);
        }
        this.isLoading = false;
        this.isRefreshing = false;
        this.changeDetectorRef.markForCheck();
      });
  }

  loadBoard(): void {
    this.reload.next();
  }

  formatCount(value: number): string {
    return this.numberFormat().format(value);
  }

  get productName(): string | null {
    const loan = this.route.parent?.snapshot?.data['loanDetailsData'];
    return loan?.loanProductName || loan?.product?.name || null;
  }

  get branchName(): string | null {
    const client = this.route.pathFromRoot?.find((route) => route.snapshot.data['clientViewData'])?.snapshot.data[
      'clientViewData'
    ];
    return client?.officeId === this.board?.officeId ? (client?.officeName ?? null) : null;
  }

  scoreComponent(code: string): CreditOriginationScoreComponent | undefined {
    return this.scoreComponents?.find((component) => component.code === code);
  }

  get selectedStage(): CreditOriginationStage | null {
    return this.board?.stages.find((stage) => stage.code === this.selectedCode) ?? null;
  }

  get currentStage(): CreditOriginationStage | null {
    return this.board?.stages.find((stage) => stage.code === this.board?.currentStage) ?? null;
  }

  selectStage(code: string): void {
    this.selectedCode = code;
  }

  isTerminal(status: string): boolean {
    return CREDIT_ORIGINATION_TERMINAL_STATUSES.includes(status);
  }

  guidance(code: string): CreditOriginationStageGuidance | null {
    return stageGuidance(code);
  }

  /** Server-reported pending requirements; null when the backend has no requirement model for the stage. */
  requirementsFor(stage: CreditOriginationStage): string[] | null {
    return (
      stage.pendingRequirements ??
      (stage.code === 'PARAMETRIC_SCORE' ? (this.board?.parametricScore?.pendingRequirements ?? null) : null)
    );
  }

  /** Earlier stages without recorded completion when this stage is recorded as completed ahead of them. */
  unverifiedBefore(code: string): string[] {
    return this.sequence.outOfSequence.find((entry) => entry.stage === code)?.unverified ?? [];
  }

  /** Earlier stages without recorded completion that a stage still waits for. */
  waitingFor(code: string): string[] {
    return this.sequence.waitingFor[code] ?? [];
  }

  /** The existing screen where the stage's work is done, if the user may open it. */
  workflowLink(code: string): CreditOriginationWorkflowLink | null {
    const board = this.board;
    const loan = this.mode === 'loan';
    switch (stageGuidance(code)?.workflow) {
      case 'client':
        return board?.clientId && this.hasPermission('READ_CLIENT')
          ? {
              route: [
                '/clients',
                board.clientId,
                'general'
              ],
              label: extract('creditOrigination.actions.client'),
              icon: 'person',
              relative: false
            }
          : null;
      case 'documents':
        return loan && this.hasPermission('READ_DOCUMENT')
          ? {
              route: ['../loan-documents'],
              label: extract('creditOrigination.actions.documents'),
              icon: 'folder_open',
              relative: true
            }
          : null;
      case 'account':
        return loan
          ? {
              route: ['../general'],
              label: extract('creditOrigination.actions.account'),
              icon: 'description',
              relative: true
            }
          : null;
      case 'transactions':
        return loan
          ? {
              route: ['../transactions'],
              label: extract('creditOrigination.actions.transactions'),
              icon: 'receipt_long',
              relative: true
            }
          : null;
      default:
        return null;
    }
  }

  /** The individual board of the loan a CRM application is linked to. */
  get loanBoardRoute(): (string | number)[] | null {
    const board = this.board;
    return this.mode === 'prospect' && board?.clientId && board.creditApplicationId ? [
          '/clients',
          board.clientId,
          'loans-accounts',
          board.creditApplicationId,
          'origination-status'
        ] : null;
  }

  componentLabel(code: string): string {
    return Object.hasOwn(COMPONENT_LABELS, code)
      ? COMPONENT_LABELS[code]
      : extract('creditOrigination.scoring.unknownComponent');
  }

  componentStatusLabel(status: string | null): string {
    return (
      (status && Object.hasOwn(COMPONENT_STATUS_LABELS, status) ? COMPONENT_STATUS_LABELS[status] : null) ??
      extract('creditOrigination.statuses.UNKNOWN')
    );
  }

  syncLabel(status: string | null | undefined): string {
    return status && Object.hasOwn(CRM_SYNC_LABELS, status)
      ? CRM_SYNC_LABELS[status]
      : extract('creditOrigination.unavailable');
  }

  scoringStatus(component: CreditOriginationScoreComponent | undefined): string | null {
    return component?.evaluation?.trim() || component?.status || null;
  }

  hasInactivityMetric(trafficLight: string | null | undefined): boolean {
    return (
      trafficLight === 'NONE' ||
      trafficLight === 'YELLOW' ||
      trafficLight === 'ORANGE' ||
      trafficLight === 'RED' ||
      trafficLight === 'UNKNOWN' ||
      trafficLight === 'NOT_APPLICABLE'
    );
  }

  trafficLabel(trafficLight: string, fallback: string): string {
    if (trafficLight === 'YELLOW') return extract('creditOrigination.aging.traffic.YELLOW');
    if (trafficLight === 'ORANGE') return extract('creditOrigination.aging.traffic.ORANGE');
    if (trafficLight === 'RED') return extract('creditOrigination.aging.traffic.RED');
    return this.agingLabel(fallback);
  }

  agingLabel(status: string): string {
    return Object.hasOwn(AGING_LABELS, status) ? AGING_LABELS[status] : AGING_LABELS['UNKNOWN'];
  }

  entrySourceLabel(source: string): string {
    return Object.hasOwn(ENTRY_SOURCE_LABELS, source)
      ? ENTRY_SOURCE_LABELS[source]
      : extract('creditOrigination.aging.sources.OTHER');
  }

  /** Mandatory components the backend reports as missing, so they can be named in the card. */
  isMissing(code: string): boolean {
    return this.pendingScoreRequirements.includes(code);
  }

  private hasPermission(permission: string): boolean {
    const granted = this.auth.getCredentials()?.permissions ?? [];
    return (
      !environment.productionModeEnableRBAC ||
      granted.includes('ALL_FUNCTIONS') ||
      granted.includes(permission) ||
      (permission.startsWith('READ_') && granted.includes('ALL_FUNCTIONS_READ'))
    );
  }

  private setBoard(board: CreditOriginationBoard | null): void {
    const selection = this.selectedCode === this.board?.currentStage ? null : this.selectedCode;
    this.board = board;
    this.sequence = originationSequence(board);
    const stages = board?.stages ?? [];
    this.completedCount = stages.filter((stage) => stage.status === 'COMPLETED').length;
    this.selectedCode = stages.some((stage) => stage.code === selection)
      ? selection
      : (board?.currentStage ?? stages[0]?.code ?? null);
    const scoreStage = stages.find((stage) => stage.code === 'PARAMETRIC_SCORE');
    const scoring = scoreStage?.scoreComponents ?? null;
    this.scoreComponents = scoring;
    this.pendingScoreRequirements =
      board?.parametricScore?.pendingRequirements ?? scoreStage?.pendingRequirements ?? [];
    const nonWeighted = (scoring ?? []).filter(
      (component) => !this.weights.some((weight) => weight.code === component.code)
    );
    this.mandatoryComponents = nonWeighted.filter(
      (component) =>
        (component.kind === 'FILTER' || component.required) && !this.mandatoryCodes.includes(component.code)
    );
    this.optionalComponents = nonWeighted.filter(
      (component) =>
        !component.required &&
        component.kind !== 'FILTER' &&
        component.applicability !== 'NOT_APPLICABLE' &&
        !this.mandatoryCodes.includes(component.code)
    );
    const stageTimeline = stages.flatMap((stage): TimelineEntry[] => {
      const actor = stage.details?.actorName ?? stage.details?.actorId;
      // Only list an update that is distinct from the completion it records.
      const completedOn = stage.completedOn;
      const lastUpdatedOn = stage.lastUpdatedOn;
      const updatedOn =
        lastUpdatedOn && (!completedOn || Date.parse(lastUpdatedOn) !== Date.parse(completedOn)) ? lastUpdatedOn : null;
      return [
        { on: stage.enteredOn, kind: extract('creditOrigination.timeline.entered') },
        {
          on: stage.completedOn,
          kind: extract('creditOrigination.timeline.completed'),
          actor: updatedOn ? null : actor
        },
        { on: updatedOn, kind: extract('creditOrigination.timeline.updated'), actor }
      ].flatMap(({ on, ...event }) =>
        on
          ? [
              {
                ...event,
                on,
                stage: stage.code,
                source: stage.details?.source
              }
            ]
          : []
      );
    });
    const decisionTimeline = (board?.humanDecisions ?? []).map((decision): TimelineEntry => {
      const type = Object.hasOwn(DECISION_LABELS, decision.type) ? DECISION_LABELS[decision.type] : null;
      return {
        on: decision.decidedAt,
        stage: type?.stage ?? '',
        kind: type?.label ?? extract('creditOrigination.timeline.humanDecision'),
        actor: decision.responsibleUser,
        source: decision.source,
        decision: decision.decision,
        humanDecision: true
      };
    });
    this.timeline = [
      ...stageTimeline,
      ...decisionTimeline
    ].sort((left, right) => Date.parse(right.on) - Date.parse(left.on));
  }

  private showUnavailable(): void {
    this.isLoading = false;
    this.isRefreshing = false;
    this.isUnavailable = true;
    this.error = null;
    this.setBoard(null);
    this.changeDetectorRef.markForCheck();
  }
}
