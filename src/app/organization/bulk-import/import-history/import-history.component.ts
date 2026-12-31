/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Services */
import { OrganizationService } from '../../organization.service';

/** Custom Imports */
import { downloadBlob } from 'app/core/utils/file-download.utils';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  ImportRun,
  RUN_FILTERS,
  RUN_FILTER_LABELS,
  RUN_STATUS_ICONS,
  RUN_STATUS_LABELS,
  RunFilter,
  countRows,
  matchesRunFilter,
  statusOf
} from '../bulk-import-presentation';
import { ImportFailureReasonsComponent } from '../import-failure-reasons/import-failure-reasons.component';
import { ImportRowsBarComponent } from '../import-rows-bar/import-rows-bar.component';

/** How many imports are listed at first, and how many "Show more" adds. */
export const RUNS_PER_PAGE = 10;

/**
 * Import History Component.
 *
 * Lists the earlier imports of one kind of record. An import opens to show why rows failed.
 */
@Component({
  selector: 'mifosx-import-history',
  templateUrl: './import-history.component.html',
  styleUrls: ['./import-history.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DateFormatPipe,
    FaIconComponent,
    ImportFailureReasonsComponent,
    ImportRowsBarComponent,
    MatChipListbox,
    MatChipOption
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportHistoryComponent {
  private organizationService = inject(OrganizationService);
  private destroyRef = inject(DestroyRef);

  readonly runs = input.required<ImportRun[]>();
  readonly loading = input(false);
  /** Whether the list could not be read again, so it may be out of date. */
  readonly failed = input(false);
  /** The import to open at first. */
  readonly openRun = input<number | null>(null);
  readonly refresh = output<void>();

  readonly filters = RUN_FILTERS;
  readonly filterLabels = RUN_FILTER_LABELS;
  readonly statusLabels = RUN_STATUS_LABELS;
  readonly statusIcons = RUN_STATUS_ICONS;

  readonly filterControl = new FormControl<RunFilter>('ALL', { nonNullable: true });
  private readonly filter = toSignal(this.filterControl.valueChanges.pipe(map((filter) => filter ?? 'ALL')), {
    initialValue: this.filterControl.value
  });

  readonly expandedId = linkedSignal(() => this.openRun());
  readonly limit = signal(RUNS_PER_PAGE);
  /** The import whose result file is being downloaded. */
  readonly downloadingId = signal<number | null>(null);

  readonly filterCounts = computed(() => {
    const counts = {} as Record<RunFilter, number>;
    for (const filter of RUN_FILTERS) {
      counts[filter] = this.runs().filter((run) => matchesRunFilter(filter, run)).length;
    }
    return counts;
  });

  readonly matching = computed(() =>
    this.runs()
      .filter((run) => matchesRunFilter(this.filter(), run))
      .map((run) => ({ run, status: statusOf(run), counts: countRows(run) }))
  );

  readonly shown = computed(() => {
    const matching = this.matching();
    // An import that was opened from the overview can be further down.
    const opened = matching.findIndex((entry) => entry.run.importId === this.openRun());
    return matching.slice(0, Math.max(this.limit(), opened + 1));
  });

  toggle(run: ImportRun): void {
    this.expandedId.update((id) => (id === run.importId ? null : run.importId));
  }

  showMore(): void {
    this.limit.set(this.shown().length + RUNS_PER_PAGE);
  }

  /** Downloads the file with the result of each row. */
  downloadResult(run: ImportRun): void {
    if (this.downloadingId() !== null) {
      return;
    }
    this.downloadingId.set(run.importId);
    this.organizationService
      .getImportDocument(run.importId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.downloadingId.set(null);
          if (response?.body?.byteLength) {
            const type = response.headers?.get('Content-Type') ?? '';
            downloadBlob(new Blob([response.body], { type }), run.name || `import-${run.importId}.xls`);
          }
        },
        error: () => this.downloadingId.set(null)
      });
  }
}
