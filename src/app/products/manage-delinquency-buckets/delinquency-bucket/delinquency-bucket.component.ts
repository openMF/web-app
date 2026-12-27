/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatPrefix } from '@angular/material/form-field';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports. */
import { map } from 'rxjs/operators';

/** Custom Imports. */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DelinquencyBucketBaseComponent } from '../delinquency-base.component';
import { AgingRange, formatDays, rangeOnDay, toScale, toSegments } from './aging-timeline/aging-scale';
import { AgingTimelineComponent } from './aging-timeline/aging-timeline.component';

interface DelinquencyBucket {
  id: number;
  name: string;
  bucketType?: { id: string };
  ranges?: AgingRange[];
}

/**
 * Delinquency Buckets component.
 *
 * Every bucket is a lane on one line of delinquent days, so their ranges can be compared. The slider
 * shows in which range of each bucket a loan falls after some number of days.
 */
@Component({
  selector: 'mifosx-delinquency-bucket',
  templateUrl: './delinquency-bucket.component.html',
  styleUrls: ['./delinquency-bucket.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    AgingTimelineComponent,
    FaIconComponent,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MatPrefix,
    MatSlider,
    MatSliderThumb
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DelinquencyBucketComponent extends DelinquencyBucketBaseComponent {
  private translateService = inject(TranslateService);

  readonly buckets = toSignal(
    this.route.data.pipe(map((data) => (data['delinquencyBuckets'] ?? []) as DelinquencyBucket[])),
    { initialValue: [] as DelinquencyBucket[] }
  );
  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(this.searchControl.valueChanges, { initialValue: '' });
  private readonly langChange = toSignal(this.translateService.onLangChange);

  /** One scale for all the buckets. It doesn't change with the search, so the lanes stay in place. */
  readonly scale = computed(() => toScale(this.buckets().flatMap((bucket) => bucket.ranges ?? [])));
  /** The delinquent days of the loan to look up. */
  readonly day = signal(1);
  readonly sliderDay = computed(() => Math.min(this.day(), this.scale().end));

  readonly lanes = computed(() => {
    // The search also looks in the translated types, so it has to run again in another language.
    this.langChange();
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    return this.buckets()
      .filter((bucket) => {
        const text = this.searchText(bucket);
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((bucket) => ({
        id: bucket.id,
        name: bucket.name,
        type: this.bucketTypeLabel(bucket.bucketType?.id ?? ''),
        queryParams: { bucketType: this.bucketType(bucket.bucketType?.id ?? '') || null },
        ranges: bucket.ranges ?? [],
        gaps: toSegments(bucket.ranges ?? [], this.scale())
          .filter((segment) => !segment.range)
          .map((segment) => formatDays(segment.from, segment.to))
          .join(', '),
        match: rangeOnDay(bucket.ranges ?? [], this.day())
      }));
  });

  /** Looks up another day. An empty or invalid field keeps the last one. */
  setDay(value: string | number) {
    const day = Math.floor(Number(value));
    if (day >= 1) {
      this.day.set(day);
    }
  }

  private searchText(bucket: DelinquencyBucket): string {
    const type = this.bucketTypeLabel(bucket.bucketType?.id ?? '');
    return [
      bucket.name,
      type && this.translateService.instant('labels.catalogs.' + type),
      ...(bucket.ranges ?? []).map((range) => range.classification)
    ]
      .join(' ')
      .toLowerCase();
  }
}
