/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatProgressBar } from '@angular/material/progress-bar';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { switchMap } from 'rxjs/operators';

/** Custom Services */
import { OrganizationService } from '../../organization.service';
import { BulkImportService } from '../bulk-import.service';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ImportRun, countRows } from '../bulk-import-presentation';
import { FailureReason } from '../workbook/import-result';

/** How many rows are listed for each reason before "Show more". */
export const ROWS_SHOWN_PER_REASON = 6;

/**
 * Import Failure Reasons Component.
 *
 * Reads the result file of an import and lists why rows were not imported, with the rows of each reason.
 */
@Component({
  selector: 'mifosx-import-failure-reasons',
  templateUrl: './import-failure-reasons.component.html',
  styleUrls: ['./import-failure-reasons.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatProgressBar
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ImportFailureReasonsComponent implements OnInit {
  private organizationService = inject(OrganizationService);
  private bulkImportService = inject(BulkImportService);
  private destroyRef = inject(DestroyRef);

  readonly run = input.required<ImportRun>();

  readonly rowsShown = ROWS_SHOWN_PER_REASON;
  /** The reasons found in the file; null while it is read, or when it could not be read. */
  readonly reasons = signal<FailureReason[] | null>(null);
  readonly loading = signal(false);
  readonly expandedReasons = signal<ReadonlySet<string>>(new Set());

  /** Failed rows that the file gives no reason for. */
  readonly unexplained = computed(() => {
    const explained = (this.reasons() ?? []).reduce((sum, reason) => sum + reason.rows.length, 0);
    return Math.max(0, countRows(this.run()).failed - explained);
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.organizationService
      .getImportDocument(this.run().importId)
      .pipe(
        switchMap((response) => this.bulkImportService.readFailureReasons(response.body)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (reasons) => {
          this.reasons.set(reasons);
          this.loading.set(false);
        },
        error: () => {
          this.reasons.set(null);
          this.loading.set(false);
        }
      });
  }

  showAllRows(reason: FailureReason): void {
    this.expandedReasons.update((expanded) => new Set(expanded).add(reason.reason));
  }
}
