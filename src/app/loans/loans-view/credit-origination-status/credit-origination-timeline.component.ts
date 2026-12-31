/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatCard, MatCardContent } from '@angular/material/card';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { catchError, map, of, switchMap, timeout } from 'rxjs';

import {
  PortfolioDetail,
  PortfolioTimelineEntry,
  readPortfolioHistory
} from 'app/home/dashboard/commercial-panel/commercial-portfolio.model';
import type { CreditOriginationBoard } from '../../models/credit-origination-board.model';
import { LoansService, localCreditOriginationContext } from '../../loans.service';
import {
  COMPONENT_LABELS,
  DECISION_LABELS,
  evidenceSourceLabel,
  historyReasonLabel,
  sourceStatusLabel,
  stageLabel
} from './credit-origination-labels';
import { CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS } from './credit-origination-refresh';
import { CreditOriginationMomentPipe } from './credit-origination-moment.pipe';

/** One recorded event. `kind` is a translation key that may name the stage. */
export interface CreditOriginationTimelineEntry {
  on: string | null;
  /** `on` is a date without a time. */
  isDate?: boolean;
  kind: string;
  stage: string;
  subject?: string | null;
  status?: string | null;
  source?: string | null;
  actor?: string | number | null;
  decision?: string | null;
  reason?: string | null;
  humanDecision?: boolean;
}

type TimelineFilter = 'all' | 'stage' | 'human';

const PAGE = 20;

/** Event types of the history endpoint, with the labels the commercial portfolio already uses. */
const EVENT_LABELS: Record<string, string> = {
  STAGE_EVENT: extract('commercialPortfolio.events.STAGE_EVENT'),
  SCORE_COMPONENT_EVENT: extract('commercialPortfolio.events.SCORE_COMPONENT_EVENT'),
  PROSPECT_REGISTERED: extract('commercialPortfolio.events.PROSPECT_REGISTERED'),
  LOAN_SUBMITTED: extract('commercialPortfolio.events.LOAN_SUBMITTED'),
  LOAN_APPROVED: extract('commercialPortfolio.events.LOAN_APPROVED'),
  LOAN_DISBURSED: extract('commercialPortfolio.events.LOAN_DISBURSED'),
  CRM_STAGE_ENTERED: extract('commercialPortfolio.events.CRM_STAGE_ENTERED'),
  CRM_STAGE_COMPLETED: extract('commercialPortfolio.events.CRM_STAGE_COMPLETED'),
  CRM_STAGE_ACTION: extract('commercialPortfolio.events.CRM_STAGE_ACTION'),
  CRM_SCORE_COMPONENT: extract('commercialPortfolio.events.CRM_SCORE_COMPONENT'),
  CRM_DEPOSIT_OFFER: extract('commercialPortfolio.events.CRM_DEPOSIT_OFFER')
};

/** Loan dates of Fineract. Every other event has a time. */
const DATE_EVENTS = new Set([
  'LOAN_SUBMITTED',
  'LOAN_APPROVED',
  'LOAN_DISBURSED'
]);

function historyEntry(event: PortfolioTimelineEntry): CreditOriginationTimelineEntry {
  if (event.humanDecision) {
    // The history names a decision either as the event itself or as the subject of a CRM_HUMAN_DECISION event.
    const type = event.type === 'CRM_HUMAN_DECISION' ? (event.subject ?? '') : event.type;
    const decision = Object.hasOwn(DECISION_LABELS, type) ? DECISION_LABELS[type] : null;
    return {
      on: event.timestamp,
      kind: decision?.label ?? extract('creditOrigination.timeline.humanDecision'),
      stage: event.stage ?? decision?.stage ?? '',
      decision: event.decision ?? event.status,
      actor: event.actor,
      source: event.source,
      reason: event.reason,
      humanDecision: true
    };
  }
  return {
    on: event.timestamp,
    isDate: DATE_EVENTS.has(event.type),
    kind: Object.hasOwn(EVENT_LABELS, event.type)
      ? EVENT_LABELS[event.type]
      : extract('creditOrigination.timeline.recordedEvent'),
    stage: event.stage ?? '',
    subject: event.subject && Object.hasOwn(COMPONENT_LABELS, event.subject) ? COMPONENT_LABELS[event.subject] : null,
    status: event.status ? sourceStatusLabel(event.status) : null,
    actor: event.actor,
    source: event.source,
    reason: event.reason
  };
}

/**
 * The recorded history of the application, from the endpoint the commercial portfolio uses. It is read again with
 * every board the parent receives, so it follows the parent's refresh and needs no timer. Without a history (an older
 * plugin, or the CRM is unavailable) it lists the timestamps of the board and says so.
 */
@Component({
  selector: 'mifosx-credit-origination-timeline',
  templateUrl: './credit-origination-timeline.component.html',
  styleUrls: [
    './credit-origination-panel.scss',
    './credit-origination-timeline.component.scss'
  ],
  imports: [
    CreditOriginationMomentPipe,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatCard,
    MatCardContent,
    TranslatePipe
  ],
  providers: [
    DateFormatPipe,
    DatetimeFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditOriginationTimelineComponent {
  private readonly loansService = inject(LoansService);

  readonly board = input.required<CreditOriginationBoard>();
  /** Entries built from the board alone. */
  readonly boardEntries = input.required<CreditOriginationTimelineEntry[]>();
  readonly selectedStage = input<string | null>(null);

  protected readonly evidenceSourceLabel = evidenceSourceLabel;
  protected readonly historyReasonLabel = historyReasonLabel;
  protected readonly stageLabel = stageLabel;
  protected readonly history = signal<PortfolioDetail | null>(null);
  /** The last request failed, so the history shown is an earlier one. */
  protected readonly refreshFailed = signal(false);
  protected readonly filter = signal<TimelineFilter>('all');
  protected readonly limit = linkedSignal<TimelineFilter, number>({ source: this.filter, computation: () => PAGE });
  protected readonly stageNumber = computed(
    () => this.board().stages.findIndex((stage) => stage.code === this.selectedStage()) + 1
  );

  private readonly entries = computed(() => {
    const events = this.history()?.timeline;
    return events ? events.map(historyEntry) : this.boardEntries();
  });
  private readonly groups = computed((): Record<TimelineFilter, CreditOriginationTimelineEntry[]> => {
    const all = this.entries();
    return {
      all,
      stage: all.filter((entry) => entry.stage === this.selectedStage()),
      human: all.filter((entry) => entry.humanDecision)
    };
  });
  protected readonly counts = computed(() => {
    const { all, stage, human } = this.groups();
    return { all: all.length, stage: stage.length, human: human.length };
  });
  protected readonly filtered = computed(() => this.groups()[this.filter()]);
  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  constructor() {
    toObservable(this.board)
      .pipe(
        switchMap((board) => {
          const row = {
            creditApplicationId: board.creditApplicationId,
            applicationId: board.applicationId ?? null
          };
          const request = row.creditApplicationId
            ? this.loansService.getCreditApplicationHistory(row.creditApplicationId, localCreditOriginationContext())
            : this.loansService.getCreditProspectHistory(row.applicationId ?? '', localCreditOriginationContext());
          return request.pipe(
            timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS),
            map((response) => readPortfolioHistory(response, row)),
            catchError(() => of(null))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((history) => {
        // A failed refresh keeps the last history of this application and says so, like the board does.
        this.refreshFailed.set(!history);
        if (history) this.history.set(history);
      });
  }

  protected more(): void {
    this.limit.update((limit) => limit + PAGE);
  }
}
