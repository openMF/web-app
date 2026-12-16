/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { distribution, positionLabel } from './legal-figure-labels';
import { Summary } from './legal-figures.models';

@Component({
  selector: 'mifosx-figure-summary',
  imports: [
    DecimalPipe,
    MatCard,
    MatCardContent,
    MatIcon,
    TranslatePipe
  ],
  templateUrl: './legal-figure-summary.component.html',
  styleUrls: [
    './legal-figures.shared.scss',
    './legal-figure-summary.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureSummaryComponent {
  summary = input.required<Summary>();
  readonly ownership = computed(() => distribution(this.summary()));
  readonly positions = computed(() =>
    this.summary()
      .positions.flatMap((holder) =>
        [
          holder.boardPosition,
          holder.executivePosition
        ].flatMap((position) => {
          if (!position) return [];
          const other = position.code === 'OTHER' ? holder.executivePositionOther : null;
          return [{ key: other ? '' : positionLabel(position, holder.gender), value: other || position.description }];
        })
      )
      .slice(0, 4)
  );
}
