/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { TranslatePipe } from '@ngx-translate/core';

import type { CreditParametricScore } from '../../models/credit-origination-board.model';
import { SCORE_OUTCOME_LABELS, componentLabel, statusClass } from './credit-origination-labels';

/**
 * The scores that the pending blocks still allow, as the backend projects them. It never shows a final score: a
 * finalized one belongs to the score card.
 */
@Component({
  selector: 'mifosx-credit-origination-projection',
  templateUrl: './credit-origination-projection.component.html',
  styleUrls: [
    './credit-origination-panel.scss',
    './credit-origination-projection.component.scss'
  ],
  imports: [
    MatCard,
    MatCardContent,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditOriginationProjectionComponent {
  readonly score = input.required<CreditParametricScore>();

  protected readonly outcomeLabels = SCORE_OUTCOME_LABELS;
  protected readonly componentLabel = componentLabel;
  protected readonly statusClass = statusClass;
  /** Score bands of the specification, only to draw the scale. The outcomes come from the backend. */
  protected readonly bands = [
    { from: 0, to: 60, status: 'rejected' },
    { from: 60, to: 80, status: 'human-review' },
    { from: 80, to: 100, status: 'pre-approved' }
  ];
  protected readonly marks = [
    0,
    60,
    80,
    100
  ];
  protected readonly projection = computed(() => this.score().projection ?? null);
  /** One pending block lists every result it can have; several list the highest and lowest of each outcome. */
  protected readonly scenarios = computed(() => this.projection()?.scenarios ?? []);
}
