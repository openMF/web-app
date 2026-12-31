/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';

import { AgingRange, AgingScale, dayPosition, formatDays, toSegments } from './aging-scale';

/**
 * The ranges of a delinquency bucket on a line of delinquent days, with the gaps between them.
 * Timelines with the same scale line up, so buckets can be compared below each other.
 */
@Component({
  selector: 'mifosx-aging-timeline',
  templateUrl: './aging-timeline.component.html',
  styleUrls: ['./aging-timeline.component.scss'],
  imports: [
    MatTooltip,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AgingTimelineComponent {
  readonly scale = input.required<AgingScale>();
  /** The ranges to show. Leave them out to show only the axis. */
  readonly ranges = input<readonly AgingRange[]>();
  /** Shows the numbers of days. */
  readonly axis = input(false);
  /** The day to mark with a line. */
  readonly day = input<number>();

  readonly segments = computed(() => toSegments(this.ranges() ?? [], this.scale()));
  readonly markedPosition = computed(() => {
    const day = this.day();
    return day == null || day > this.scale().end ? null : dayPosition(day, this.scale());
  });
  readonly formatDays = formatDays;
}
