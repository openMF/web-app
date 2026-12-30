/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type { AcquisitionTimelineEvent } from '../../models/acquisition-board.model';
import {
  DOCUMENT_LABELS,
  EVENT_LABELS,
  JOURNEY_STAGES,
  NOT_AVAILABLE,
  SOURCE_LABELS,
  money
} from './acquisition-labels';
import { AcquisitionMomentPipe } from './acquisition-moment.pipe';

function eventView(event: AcquisitionTimelineEvent, currencyCode: string | null) {
  const stageIndex = JOURNEY_STAGES.findIndex((stage) => stage.code === event.stage);
  return {
    ...event,
    label: EVENT_LABELS[event.type] ?? NOT_AVAILABLE,
    documentLabel: event.document ? DOCUMENT_LABELS[event.document] : null,
    stageLabel: JOURNEY_STAGES[stageIndex]?.label ?? null,
    sourceLabel: SOURCE_LABELS[event.source] ?? NOT_AVAILABLE,
    money: money(event.amount, currencyCode),
    icon:
      event.type === 'ACTION_REQUIRED' || event.type === 'LOST'
        ? 'warning_amber'
        : event.humanDecision
          ? 'person'
          : event.transactionId != null
            ? 'payments'
            : event.source === 'MIFOS_X'
              ? 'account_balance'
              : 'settings'
  };
}

/** The events of Twenty CRM and Mifos X, newest first, as the backend ordered them. */
@Component({
  selector: 'mifosx-acquisition-timeline',
  templateUrl: './acquisition-timeline.component.html',
  styleUrls: [
    './acquisition-panel.scss',
    './acquisition-timeline.component.scss'
  ],
  imports: [
    AcquisitionMomentPipe,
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
export class AcquisitionTimelineComponent {
  readonly events = input.required<AcquisitionTimelineEvent[]>();
  readonly currencyCode = input<string | null>(null);
  /** Without a current Opportunity the list holds only what Mifos X recorded. */
  readonly crmAvailable = input.required<boolean>();

  protected readonly history = computed(() =>
    (this.events() ?? []).map((event) => eventView(event, this.currencyCode()))
  );
}
