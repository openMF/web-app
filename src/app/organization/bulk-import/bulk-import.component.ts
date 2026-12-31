/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { finalize } from 'rxjs/operators';

/** Custom Services */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { BulkImportService, ImportHistory } from './bulk-import.service';

/** Environment */
import { environment } from '../../../environments/environment';

/** Custom Imports */
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  ActivityEntry,
  BULK_IMPORT_STAGES,
  RUN_STATUS_ICONS,
  RUN_STATUS_LABELS,
  addRowCounts,
  countRows,
  sortRuns,
  statusOf
} from './bulk-import-presentation';
import { ImportDropZoneComponent } from './import-drop-zone/import-drop-zone.component';
import { ImportRowsBarComponent } from './import-rows-bar/import-rows-bar.component';
import { BulkImport, BulkImports } from './view-bulk-import/bulk-imports';

/** How many of the latest imports are listed. */
export const ACTIVITY_SHOWN = 6;

/**
 * Bulk Import component.
 *
 * Shows every kind of record that can be imported, in the order a migration needs them, with how the last
 * import of each went. A filled template that is dropped here opens in the import it belongs to.
 */
@Component({
  selector: 'mifosx-bulk-import',
  templateUrl: './bulk-import.component.html',
  styleUrls: ['./bulk-import.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DateFormatPipe,
    FaIconComponent,
    ImportDropZoneComponent,
    ImportRowsBarComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BulkImportComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private bulkImportService = inject(BulkImportService);
  private destroyRef = inject(DestroyRef);
  private permissions: string[] = inject(AuthenticationService).getCredentials()?.permissions ?? [];

  readonly statusLabels = RUN_STATUS_LABELS;
  readonly statusIcons = RUN_STATUS_ICONS;

  /** The imports the user may see. */
  readonly bulkImports = BulkImports.filter((bulkImport) => this.mayView(bulkImport));

  readonly histories = signal<ImportHistory[]>([]);
  readonly loading = signal(false);

  /** The dropped file, when it is not a template or belongs to more than one import. */
  readonly unmatchedFile = signal<{ file: File; matches: BulkImport[] } | null>(null);
  /** The file whose import is being looked up; null once the user has left the page. */
  private latestFile: File | null = null;

  /** The steps with their imports. Steps the user can't see anything of are left out. */
  readonly stages = computed(() => {
    const histories = new Map(
      this.histories().map(
        (history) => [
            history.bulkImport.name,
            history.runs
          ] as const
      )
    );
    return BULK_IMPORT_STAGES.map(({ stage, label }) => ({
      stage,
      label,
      cards: this.bulkImports
        .filter((bulkImport) => bulkImport.stage === stage)
        .map((bulkImport) => {
          const runs = histories.get(bulkImport.name);
          const last = runs?.[0];
          return {
            bulkImport,
            unavailable: runs === null,
            loading: runs === undefined,
            last: last ? { run: last, status: statusOf(last), counts: countRows(last) } : null
          };
        })
    })).filter((entry) => entry.cards.length);
  });

  readonly activity = computed(() => {
    const entries: (ActivityEntry & { importId: number })[] = this.histories().flatMap(({ bulkImport, runs }) =>
      (runs ?? []).map((run) => ({ bulkImport, run, importId: run.importId }))
    );
    return sortRuns(entries)
      .slice(0, ACTIVITY_SHOWN)
      .map(({ bulkImport, run }) => ({ bulkImport, run, status: statusOf(run), counts: countRows(run) }));
  });

  readonly totals = computed(() => addRowCounts(this.histories().flatMap(({ runs }) => runs ?? [])));
  readonly runCount = computed(() => this.histories().reduce((sum, { runs }) => sum + (runs?.length ?? 0), 0));
  readonly someUnavailable = computed(() => this.histories().some(({ runs }) => runs === null));

  constructor() {
    this.destroyRef.onDestroy(() => (this.latestFile = null));
    this.loadHistories();
  }

  loadHistories(): void {
    this.loading.set(true);
    this.bulkImportService
      .getHistories(this.bulkImports)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((history) =>
        this.histories.update((histories) => [
          ...histories.filter((entry) => entry.bulkImport !== history.bulkImport),
          history
        ])
      );
  }

  /** Opens the import that a file belongs to, with the file ready to upload. */
  async onFile(file: File): Promise<void> {
    this.latestFile = file;
    this.unmatchedFile.set(null);
    const matches = await this.bulkImportService.findImports(file, this.bulkImports);
    // Another file may have been chosen, or the page left, in the meantime.
    if (this.latestFile !== file) {
      return;
    }
    if (matches.length === 1) {
      this.openWith(matches[0], file);
    } else {
      this.unmatchedFile.set({ file, matches });
    }
  }

  openWith(bulkImport: BulkImport, file: File): void {
    this.bulkImportService.holdFile(bulkImport, file);
    this.router.navigate([bulkImport.name], { relativeTo: this.route });
  }

  /** The same rule as the `mifosxHasPermission` directive, for reading only the imports that are shown. */
  private mayView({ viewPermission }: BulkImport): boolean {
    return (
      !environment.productionModeEnableRBAC ||
      this.permissions.includes('ALL_FUNCTIONS') ||
      this.permissions.includes(viewPermission) ||
      (viewPermission.startsWith('READ_') && this.permissions.includes('ALL_FUNCTIONS_READ'))
    );
  }
}
