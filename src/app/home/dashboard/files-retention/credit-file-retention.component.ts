/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe, TranslateService, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';
import {
  extensionReasonLabel,
  regulatoryReasonLabel
} from 'app/loans/loans-view/credit-origination-status/credit-origination-labels';
import { CreditFileRetention } from 'app/loans/models/credit-origination-board.model';
import { periodBetween, periodProgress } from './regulatory-file.model';
import { deletionBlockLabel, fileBadge } from './regulatory-labels';

/**
 * How long the file of a credit is kept, from the dates the server calculates. The panel deletes nothing: the button
 * only shows the state of the protection, which the backend enforces for the documents Mifos X holds.
 */
@Component({
  selector: 'mifosx-credit-file-retention',
  templateUrl: './credit-file-retention.component.html',
  styleUrl: './credit-file-retention.component.scss',
  imports: [
    DateFormatPipe,
    MatButton,
    MatIcon,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditFileRetentionComponent {
  private readonly translate = inject(TranslateService);
  private readonly languageChange = toSignal(this.translate.onLangChange);

  readonly retention = input.required<CreditFileRetention>();
  /** The business date, as an ISO local date. */
  readonly today = input.required<string>();

  protected readonly regulatoryReasonLabel = regulatoryReasonLabel;
  protected readonly extensionReasonLabel = extensionReasonLabel;
  protected readonly badge = computed(() => fileBadge('retentionStatus', this.retention().status));
  protected readonly blockLabel = computed(() => deletionBlockLabel(this.retention().deletionBlock));

  protected readonly period = computed(() => {
    const { terminatedOn: from, retainUntil: to } = this.retention();
    if (!from || !to || to <= from) return null;
    const firstYear = Number(from.slice(0, 4));
    const count = Number(to.slice(0, 4)) - firstYear;
    return {
      from,
      to,
      progress: periodProgress(from, to, this.today()),
      // A long extension keeps the labels apart.
      years: Array.from({ length: count + 1 }, (_, index) => firstYear + index).filter(
        (year, index) => index === count || index % Math.ceil(count / 10) === 0
      )
    };
  });

  /** The time left in whole calendar units, worded by the browser in the language of the user. */
  protected readonly remaining = computed(() => {
    this.languageChange();
    const until = this.retention().retainUntil;
    const left = until ? periodBetween(this.today(), until) : null;
    if (!left) return null;
    const language = this.translate.currentLang || 'en-US';
    const units = (
      [
        [
          'year',
          left.years
        ],
        [
          'month',
          left.months
        ],
        [
          'day',
          left.days
        ]
      ] as const
    )
      .filter(
        ([
          ,
          value
        ]) => value > 0
      )
      .map(
        ([
          unit,
          value
        ]) => new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'long' }).format(value)
      );
    return new Intl.ListFormat(language, { type: 'unit' }).format(units);
  });

  /** What the disabled button says. The date alone does not end a hold or an unverified state. */
  protected readonly deleteLabel = computed(() => {
    const { deletionBlock, retainUntil } = this.retention();
    if (!deletionBlock) return extract('labels.buttons.Delete');
    return deletionBlock === 'RETENTION_ACTIVE' && retainUntil
      ? extract('filesRetention.deletion.blockedUntil')
      : extract('filesRetention.deletion.blocked');
  });
}
