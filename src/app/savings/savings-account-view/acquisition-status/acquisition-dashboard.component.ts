/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type {
  AcquisitionDashboard,
  AcquisitionJourneyStage,
  AcquisitionRequirement
} from '../../models/acquisition-board.model';
import { AcquisitionFileIndexComponent, AcquisitionFileIndexView } from './acquisition-file-index.component';
import {
  ACCOUNT_STATUS_LABELS,
  CRM_STATE_LABELS,
  Chip,
  DOCUMENT_LABELS,
  JOURNEY_STAGES,
  LEGAL_FORM_LABELS,
  NOT_AVAILABLE,
  REQUIREMENT_CHIPS,
  SOURCE_LABELS,
  SOURCE_STATUS_CHIPS,
  STAGE_STATUS_CHIPS,
  Tone,
  UNKNOWN_CHIP,
  money
} from './acquisition-labels';
import { AcquisitionMomentPipe } from './acquisition-moment.pipe';
import { AcquisitionOperationsComponent } from './acquisition-operations.component';
import { AcquisitionTimelineComponent } from './acquisition-timeline.component';

/** No prospect should remain unattended for longer than this. */
const MAX_DAYS_WITHOUT_ACTION = 10;

const AGING_TONES: Record<string, Tone> = { YELLOW: 'yellow', ORANGE: 'orange', RED: 'red' };

type StageView = ReturnType<typeof stageView>;

interface Banner {
  tone: Tone;
  icon: string;
  title: string;
  /** Sentences of the banner; the parameters that are labels are translated by the template. */
  message: string;
  detail?: string | null;
  stageLabel?: string;
  days?: number | null;
}

function duration(stage: AcquisitionJourneyStage) {
  const minutes = stage.durationMinutes;
  if (minutes != null) {
    const hours = Math.floor(minutes / 60);
    return hours >= 24
      ? { label: extract('acquisition.duration.days'), values: { days: Math.floor(hours / 24), hours: hours % 24 } }
      : { label: extract('acquisition.duration.hours'), values: { hours, minutes: minutes % 60 } };
  }
  if (stage.durationDays != null) {
    return stage.durationDays === 0
      ? { label: extract('acquisition.duration.sameDay'), values: {} }
      : { label: extract('acquisition.duration.wholeDays'), values: { days: stage.durationDays } };
  }
  return null;
}

function stageView(definition: (typeof JOURNEY_STAGES)[number], index: number, dashboard: AcquisitionDashboard) {
  const data = dashboard.stages?.find((stage) => stage.code === definition.code);
  const chip = (data && STAGE_STATUS_CHIPS[data.status]) || STAGE_STATUS_CHIPS.UNAVAILABLE;
  const current = data?.status === 'CURRENT' || data?.status === 'ACTION_REQUIRED';
  const days = data?.aging?.days ?? null;
  const agingTone = AGING_TONES[data?.aging?.trafficLight ?? ''];
  const operations = dashboard.operations;
  const transaction =
    definition.code === 'DEPOSIT'
      ? operations?.firstDeposit
      : definition.code === 'WITHDRAWAL'
        ? operations?.firstWithdrawal
        : null;

  return {
    ...definition,
    number: index + 1,
    data,
    chip,
    current,
    completed: data?.status === 'COMPLETED',
    // The waiting time colours the marker, but a required action never looks calmer than its own status.
    markerTone: agingTone && !(data?.status === 'ACTION_REQUIRED' && agingTone === 'yellow') ? agingTone : chip.tone,
    days,
    // A stage that has not started has no dates, and the status of an unavailable one already says so.
    showDates:
      !!data &&
      data.status !== 'PENDING' &&
      data.status !== 'CANCELLED' &&
      (data.status !== 'UNAVAILABLE' || !!data.enteredAt || !!data.lastActionAt),
    lastActionUnknown: !!data?.aging && days === null,
    sourceLabel: data ? (SOURCE_LABELS[data.source] ?? NOT_AVAILABLE) : NOT_AVAILABLE,
    crmStateLabel:
      current && definition.code !== 'DEPOSIT' && definition.code !== 'WITHDRAWAL' && dashboard.crmState
        ? CRM_STATE_LABELS[dashboard.crmState]
        : null,
    responsible: [
      data?.responsibleOfficer,
      data?.responsibleDepartment
    ].filter(Boolean),
    duration: data ? duration(data) : null,
    transactionAmount: transaction
      ? `${transaction.type === 'DEPOSIT' ? '+' : '−'} ${money(transaction.amount, operations.currencyCode)}`
      : null
  };
}

function banner(dashboard: AcquisitionDashboard, stages: StageView[]): Banner | null {
  switch (dashboard.sourceStatus) {
    case 'AVAILABLE':
      break;
    case 'STALE':
      return {
        ...SOURCE_STATUS_CHIPS.STALE,
        title: extract('acquisition.banner.stale.title'),
        message: extract('acquisition.banner.stale.message')
      };
    case 'NOT_LINKED':
      return {
        ...SOURCE_STATUS_CHIPS.NOT_LINKED,
        title: extract('acquisition.banner.notLinked.title'),
        message: extract('acquisition.banner.notLinked.message')
      };
    case 'AMBIGUOUS':
      return {
        ...SOURCE_STATUS_CHIPS.AMBIGUOUS,
        title: extract('acquisition.banner.ambiguous.title'),
        message: extract('acquisition.banner.ambiguous.message')
      };
    default:
      return {
        ...SOURCE_STATUS_CHIPS.UNAVAILABLE,
        title: extract('acquisition.banner.unavailable.title'),
        message: extract('acquisition.banner.unavailable.message')
      };
  }
  if (dashboard.status === 'LOST') {
    return {
      tone: 'red',
      icon: 'cancel',
      title: extract('acquisition.banner.lost.title'),
      message: extract('acquisition.banner.lost.message')
    };
  }
  if (!dashboard.crmState || dashboard.crmState === 'UNKNOWN') {
    return {
      tone: 'orange',
      icon: 'help_outline',
      title: extract('acquisition.banner.unknownState.title'),
      message: extract('acquisition.banner.unknownState.message')
    };
  }
  const blocked = stages.find((stage) => stage.data?.status === 'BLOCKED');
  if (blocked) {
    return {
      tone: 'red',
      icon: 'block',
      title: extract('acquisition.summary.blocked'),
      message: extract('acquisition.banner.blocked.message'),
      stageLabel: blocked.label
    };
  }
  const current = stages.find((stage) => stage.current);
  const overdue = (current?.days ?? 0) > MAX_DAYS_WITHOUT_ACTION;
  if (current?.data?.status === 'ACTION_REQUIRED') {
    return {
      tone: overdue ? 'red' : 'orange',
      icon: 'warning_amber',
      title: extract('acquisition.actionRequired'),
      message: overdue ? extract('acquisition.banner.overdue.message') : extract('acquisition.daysWithoutAction'),
      detail: current.data.actionRequiredReason,
      stageLabel: current.label,
      days: current.days
    };
  }
  if (current && overdue) {
    return {
      tone: 'red',
      icon: 'error_outline',
      title: extract('acquisition.banner.overdue.title'),
      message: extract('acquisition.banner.overdue.message'),
      stageLabel: current.label,
      days: current.days
    };
  }
  if (current?.code === 'ACTIVATION') {
    return {
      tone: 'orange',
      icon: 'hourglass_empty',
      title: extract('acquisition.banner.pendingActivation.title'),
      message: extract('acquisition.banner.pendingActivation.message')
    };
  }
  if (dashboard.account?.status === 'ACTIVE' && dashboard.operations?.firstDeposit) {
    return {
      tone: 'completed',
      icon: 'check_circle',
      title: extract('acquisition.banner.operating.title'),
      message: extract('acquisition.banner.operating.message')
    };
  }
  return null;
}

function requirementView(requirement: AcquisitionRequirement) {
  return {
    ...requirement,
    label: DOCUMENT_LABELS[requirement.document] ?? NOT_AVAILABLE,
    chip: REQUIREMENT_CHIPS[requirement.status] ?? UNKNOWN_CHIP
  };
}

function journeyView(dashboard: AcquisitionDashboard) {
  const stages = JOURNEY_STAGES.map((stage, index) => stageView(stage, index, dashboard));
  const account = dashboard.account;
  const legalForm = account?.legalForm ?? null;
  return {
    stages,
    completedCount: stages.filter((stage) => stage.completed).length,
    banner: banner(dashboard, stages),
    accountStatusLabel: ACCOUNT_STATUS_LABELS[account?.status] ?? NOT_AVAILABLE,
    legalFormLabel: legalForm ? LEGAL_FORM_LABELS[legalForm] : NOT_AVAILABLE,
    balance: money(account?.balance, account?.currencyCode),
    availableBalance: money(account?.availableBalance, account?.currencyCode),
    crmChip: SOURCE_STATUS_CHIPS[dashboard.sourceStatus] ?? SOURCE_STATUS_CHIPS.UNAVAILABLE,
    requirements: (dashboard.requirements ?? []).map(requirementView),
    requirementsNote:
      legalForm === 'PERSON'
        ? extract('acquisition.requirementsPanel.person')
        : legalForm === 'ENTITY'
          ? extract('acquisition.requirementsPanel.entity')
          : extract('acquisition.requirementsPanel.unknown')
  };
}

/** The v1.3 journey of one deposit account: Twenty CRM up to Won, Mifos X from then on. It only shows data. */
@Component({
  selector: 'mifosx-acquisition-dashboard',
  templateUrl: './acquisition-dashboard.component.html',
  styleUrls: [
    './acquisition-panel.scss',
    './acquisition-dashboard.component.scss'
  ],
  imports: [
    AcquisitionFileIndexComponent,
    AcquisitionMomentPipe,
    AcquisitionOperationsComponent,
    AcquisitionTimelineComponent,
    MatCard,
    MatCardContent,
    MatIcon,
    TranslatePipe
  ],
  providers: [
    DateFormatPipe,
    DatetimeFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AcquisitionDashboardComponent {
  readonly dashboard = input.required<AcquisitionDashboard>();
  /** When the account was last read from Mifos X. */
  readonly readAt = input<string | null>(null);
  readonly refreshFailed = input(false);
  readonly fileIndex = input<AcquisitionFileIndexView>({ kind: 'closed' });
  readonly fileIndexToggled = output<boolean>();

  protected readonly journey = computed(() => journeyView(this.dashboard()));
  protected readonly totalStages = JOURNEY_STAGES.length;
  protected readonly agingLegend = [
    { tone: 'yellow', label: extract('acquisition.aging.yellow') },
    { tone: 'orange', label: extract('acquisition.aging.orange') },
    { tone: 'red', label: extract('acquisition.aging.red') }
  ];
}
