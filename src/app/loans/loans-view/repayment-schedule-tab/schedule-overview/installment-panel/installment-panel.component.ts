/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { Installment, STATE_ICONS, STATE_LABELS } from '../schedule';

/** Shows what an installment is made of and how much of each part is settled. */
@Component({
  selector: 'mifosx-installment-panel',
  templateUrl: './installment-panel.component.html',
  styleUrls: ['./installment-panel.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    FormatNumberPipe,
    MatIconButton,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InstallmentPanelComponent {
  readonly installment = input.required<Installment>();
  readonly hasPrevious = input(false);
  readonly hasNext = input(false);
  readonly stepped = output<-1 | 1>();
  readonly closed = output<void>();

  readonly stateLabels = STATE_LABELS;
  readonly stateIcons = STATE_ICONS;

  /** Waived and written off amounts are rare, so they only get a column when there are any. */
  readonly showWaived = computed(() => this.installment().waived > 0);
  readonly showWrittenOff = computed(() => this.installment().writtenOff > 0);

  readonly timing = computed(() => {
    const { daysLate, state } = this.installment();
    if (!daysLate) {
      return null;
    }
    if (state === 'OVERDUE') {
      return { labelKey: 'labels.inputs.Overdue', days: daysLate };
    }
    return daysLate > 0
      ? { labelKey: 'labels.inputs.Late', days: daysLate }
      : { labelKey: 'labels.inputs.In advance', days: -daysLate };
  });
}
