/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports. */
import { FormatNumberPipe } from '@pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AccountPosting, JournalTotals } from '../journal-lines';

/** Shows a journal entry as T-accounts, with a scale that compares both sides. */
@Component({
  selector: 'mifosx-journal-preview',
  templateUrl: './journal-preview.component.html',
  styleUrls: ['./journal-preview.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe
  ],
  providers: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JournalPreviewComponent {
  readonly postings = input.required<readonly AccountPosting[]>();
  readonly totals = input.required<JournalTotals>();
  readonly decimals = input.required<number>();

  /** The two bars of the scale. The higher side fills its bar. */
  readonly bars = computed(() => {
    const { debit, credit } = this.totals();
    const highest = Math.max(debit, credit);
    const share = (amount: number) => (highest > 0 ? (amount / highest) * 100 : 0);
    return [
      { side: 'Debit', amount: debit, share: share(debit) },
      { side: 'Credit', amount: credit, share: share(credit) }
    ];
  });
}
