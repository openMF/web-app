/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { TreasuryEvent } from '../treasury.models';
import { TreasuryCodeGroup, TreasuryLabelPipe, dimensionStatusGroup } from './treasury-label.pipe';

@Component({
  selector: 'mifosx-treasury-history',
  templateUrl: './treasury-history.component.html',
  styleUrl: './treasury-history.component.scss',
  imports: [
    DatetimeFormatPipe,
    TranslatePipe,
    TreasuryLabelPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryHistoryComponent {
  readonly events = input.required<TreasuryEvent[]>();
  readonly record = input(false);
  readonly evidence = input(false);

  statusGroup(event: TreasuryEvent): TreasuryCodeGroup {
    return this.record() ? 'statement' : dimensionStatusGroup(event.dimension);
  }
}
