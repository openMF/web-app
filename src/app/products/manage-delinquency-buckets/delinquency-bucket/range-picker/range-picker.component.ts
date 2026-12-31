/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

/** Custom Imports. */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AgingRange, formatDays, overlaps, sortRanges, toScale, toSegments } from '../aging-timeline/aging-scale';
import { AgingTimelineComponent } from '../aging-timeline/aging-timeline.component';

/**
 * Picks the ranges of a delinquency bucket on a timeline.
 *
 * Every range has a row with its days, and the bucket that the picked ranges make is on top. Ranges that
 * overlap a picked one can't be picked, because Fineract refuses a bucket with overlapping ranges.
 */
@Component({
  selector: 'mifosx-range-picker',
  templateUrl: './range-picker.component.html',
  styleUrls: ['./range-picker.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    AgingTimelineComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RangePickerComponent {
  /** All the ranges that exist. */
  readonly options = input.required<readonly AgingRange[]>();
  /** Ids of the picked ranges. */
  readonly pickedIds = model.required<readonly number[]>();

  readonly scale = computed(() => toScale(this.options()));
  readonly picked = computed(() => sortRanges(this.options().filter((range) => this.pickedIds().includes(range.id))));
  readonly rows = computed(() =>
    sortRanges(this.options()).map((range) => {
      const isPicked = this.pickedIds().includes(range.id);
      return {
        range,
        isPicked,
        days: formatDays(range.minimumAgeDays, range.maximumAgeDays),
        segment: toSegments([range], this.scale()).find((segment) => segment.range)!,
        conflicts: isPicked
          ? ''
          : this.picked()
              .filter((other) => overlaps(range, other))
              .map((other) => other.classification)
              .join(', ')
      };
    })
  );

  toggle(id: number) {
    const ids = this.pickedIds();
    this.pickedIds.set(
      ids.includes(id) ? ids.filter((pickedId) => pickedId !== id) : [
            ...ids,
            id
          ]
    );
  }

  clear() {
    this.pickedIds.set([]);
  }
}
