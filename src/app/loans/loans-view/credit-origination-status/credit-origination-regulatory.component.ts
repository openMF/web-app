/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type { CreditOriginationRegulatory } from '../../models/credit-origination-board.model';
import {
  bureauBadge,
  bureauReasonLabel,
  extensionReasonLabel,
  fileDocumentLabel,
  fileStatusBadge,
  regulatoryReasonLabel,
  requirementBadge,
  retentionBadge
} from './credit-origination-labels';

/** The regulatory rules as the backend evaluates them for this application. None of them changes the score. */
@Component({
  selector: 'mifosx-credit-origination-regulatory',
  templateUrl: './credit-origination-regulatory.component.html',
  styleUrls: [
    './credit-origination-panel.scss',
    './credit-origination-regulatory.component.scss'
  ],
  imports: [
    DateFormatPipe,
    DatetimeFormatPipe,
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
export class CreditOriginationRegulatoryComponent {
  readonly regulatory = input.required<CreditOriginationRegulatory>();

  protected readonly bureauReasonLabel = bureauReasonLabel;
  protected readonly regulatoryReasonLabel = regulatoryReasonLabel;
  protected readonly extensionReasonLabel = extensionReasonLabel;
  protected readonly fileDocumentLabel = fileDocumentLabel;
  protected readonly fileStatusBadge = fileStatusBadge;

  protected readonly bureauBadge = computed(() => {
    const bureau = this.regulatory().updatedBureau;
    return bureau && (bureau.blocks ? requirementBadge(bureau.status, bureau.blocks) : bureauBadge(bureau.status));
  });
  protected readonly c0441Badge = computed(() => {
    const c0441 = this.regulatory().c0441;
    if (!c0441) return null;
    // A date before the rule takes effect is not a permanent exemption.
    return c0441.reason === 'BEFORE_EFFECTIVE_DATE'
      ? { label: extract('creditOrigination.regulatory.notYetApplicable'), status: 'unknown' }
      : requirementBadge(c0441.status, c0441.blocks);
  });
  protected readonly microcreditBadge = computed(() => {
    const microcredit = this.regulatory().microcredit;
    return microcredit && requirementBadge(microcredit.status);
  });
  protected readonly retentionBadge = computed(() => {
    const retention = this.regulatory().retention;
    return retention && retentionBadge(retention.status);
  });
}
