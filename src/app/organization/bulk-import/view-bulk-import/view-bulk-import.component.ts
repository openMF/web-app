/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { EMPTY, Subject, of, timer } from 'rxjs';
import { catchError, exhaustMap, finalize, switchMap, take, takeWhile, tap } from 'rxjs/operators';

/** Custom Services */
import { OrganizationService } from '../../organization.service';
import { BulkImportService } from '../bulk-import.service';

/** Custom Imports */
import { downloadBlob } from 'app/core/utils/file-download.utils';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  ImportRun,
  RUN_STATUS_ICONS,
  RUN_STATUS_LABELS,
  countRows,
  sortRuns,
  statusOf
} from '../bulk-import-presentation';
import { ImportDropZoneComponent } from '../import-drop-zone/import-drop-zone.component';
import { ImportHistoryComponent } from '../import-history/import-history.component';
import { ImportRowsBarComponent } from '../import-rows-bar/import-rows-bar.component';
import { ImportFileCheck } from '../workbook/import-file-check';
import { BulkImport, findBulkImport } from './bulk-imports';

/** How often, and how many times, the imports are read again while the server works on one. */
export const POLL_INTERVAL_MS = 3000;
export const POLL_LIMIT = 40;

export type LegalForm = 'Person' | 'Entity';

const LEGAL_FORM_TYPES: Record<LegalForm, string> = {
  Person: 'CLIENTS_PERSON',
  Entity: 'CLIENTS_ENTITY'
};

/**
 * View Bulk Import Component.
 *
 * Imports one kind of record in three steps: download the template, choose the filled file, which is checked
 * before it is sent, and upload it. The earlier imports are listed below, with why rows failed.
 */
@Component({
  selector: 'mifosx-view-bulk-import',
  templateUrl: './view-bulk-import.component.html',
  styleUrls: ['./view-bulk-import.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DateFormatPipe,
    FaIconComponent,
    ImportDropZoneComponent,
    ImportHistoryComponent,
    ImportRowsBarComponent,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatProgressBar
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewBulkImportComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private organizationService = inject(OrganizationService);
  private bulkImportService = inject(BulkImportService);
  private destroyRef = inject(DestroyRef);

  readonly statusLabels = RUN_STATUS_LABELS;
  readonly statusIcons = RUN_STATUS_ICONS;

  readonly bulkImport: BulkImport = findBulkImport(this.route.snapshot.params['import-name']);
  readonly hasLegalForm = this.bulkImport.formFields === 3;
  /** The import that was opened from the overview. */
  readonly openRun = Number(this.route.snapshot.queryParams?.['run']) || null;

  readonly officeData = signal<any[]>([]);
  readonly staffData = signal<any[]>([]);
  readonly runs = signal<ImportRun[]>([]);
  readonly loadingRuns = signal(false);
  readonly runsFailed = signal(false);

  // ===== Template =====
  readonly templateForm = new FormGroup({
    officeId: new FormControl<number | ''>('', { nonNullable: true }),
    staffId: new FormControl<number | ''>('', { nonNullable: true }),
    legalForm: new FormControl<LegalForm | ''>('', { nonNullable: true })
  });
  private readonly templateLegalForm = toSignal(this.templateForm.controls.legalForm.valueChanges, {
    initialValue: this.templateForm.controls.legalForm.value
  });
  readonly downloading = signal(false);
  readonly canDownload = computed(() => !this.downloading() && (!this.hasLegalForm || !!this.templateLegalForm()));

  // ===== File =====
  readonly file = signal<File | null>(null);
  /** The result of checking the file; null while it is checked. */
  readonly check = signal<ImportFileCheck | null>(null);

  /** The legal form of the clients in the file, when the file says it. */
  readonly detectedLegalForm = computed<LegalForm | null>(() => {
    const sheet = this.check()?.sheetName;
    if (sheet === 'ClientEntity' || sheet === 'ClientPerson') {
      return sheet === 'ClientEntity' ? 'Entity' : 'Person';
    }
    const name = this.file()?.name.toLowerCase() ?? '';
    if (name.includes('entity')) {
      return 'Entity';
    }
    return name.includes('person') ? 'Person' : null;
  });
  readonly uploadLegalForm = new FormControl<LegalForm | null>(null);
  private readonly chosenLegalForm = toSignal(this.uploadLegalForm.valueChanges, { initialValue: null });
  private readonly legalForm = computed(() => this.detectedLegalForm() ?? this.chosenLegalForm());

  // ===== Upload =====
  readonly uploading = signal(false);
  readonly canUpload = computed(() => {
    const check = this.check();
    return !!check && !check.blocked && !this.uploading() && (!this.hasLegalForm || !!this.legalForm());
  });
  private readonly uploadedId = signal<number | null>(null);
  /** The import that was started on this page, once the server lists it. */
  readonly uploaded = computed(() => {
    const run = this.runs().find((entry) => entry.importId === this.uploadedId());
    return run ? { run, status: statusOf(run), counts: countRows(run) } : null;
  });

  private readonly poll = new Subject<void>();
  /** Numbers of the last read that was started, and of the one whose imports are shown. */
  private startedRead = 0;
  private shownRead = 0;

  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: any) => {
      this.officeData.set(data.offices ?? []);
      this.runs.set(sortRuns<ImportRun>(data.imports ?? []));
    });
    this.loadStaffOfOffice();
    this.pollUntilFinished();
    if (this.runs().some((run) => statusOf(run) === 'IN_PROGRESS')) {
      this.poll.next();
    }

    const droppedFile = this.bulkImportService.takeFile(this.bulkImport);
    if (droppedFile) {
      this.onFile(droppedFile);
    }
  }

  /** Lists the staff of the chosen office. */
  private loadStaffOfOffice(): void {
    this.templateForm.controls.officeId.valueChanges
      .pipe(
        tap(() => {
          this.templateForm.controls.staffId.reset();
          this.staffData.set([]);
        }),
        switchMap((officeId) =>
          officeId && this.bulkImport.formFields >= 2
            ? this.organizationService.getStaff(officeId).pipe(catchError(() => of([])))
            : EMPTY
        ),
        takeUntilDestroyed()
      )
      .subscribe((staff) => this.staffData.set(staff ?? []));
  }

  downloadTemplate(): void {
    if (!this.canDownload()) {
      return;
    }
    const { officeId, staffId, legalForm } = this.templateForm.getRawValue();
    this.downloading.set(true);
    this.organizationService
      .getImportTemplate(this.bulkImport.urlSuffix, officeId, staffId, legalForm ? LEGAL_FORM_TYPES[legalForm] : '')
      .pipe(
        take(1),
        finalize(() => this.downloading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (response?.body?.byteLength) {
            const type = response.headers?.get('Content-Type') ?? '';
            const name = [
              this.bulkImport.name,
              legalForm,
              'template'
            ]
              .filter(Boolean)
              .join('-')
              .replace(/\s+/g, '-');
            downloadBlob(new Blob([response.body], { type }), `${name.toLowerCase()}.xls`);
          }
        },
        // The error has already been shown.
        error: () => {}
      });
  }

  async onFile(file: File): Promise<void> {
    this.file.set(file);
    this.check.set(null);
    this.uploadedId.set(null);
    this.uploadLegalForm.setValue(this.templateForm.controls.legalForm.value || null);
    const check = await this.bulkImportService.checkFile(file, this.bulkImport);
    // Another file may have been chosen in the meantime.
    if (this.file() === file) {
      this.check.set(check);
    }
  }

  removeFile(): void {
    this.file.set(null);
    this.check.set(null);
  }

  /** Opens the import that the chosen file belongs to, and takes the file there. */
  openOtherImport(bulkImport: BulkImport): void {
    this.bulkImportService.holdFile(bulkImport, this.file()!);
    this.router.navigate(
      [
        '..',
        bulkImport.name
      ],
      { relativeTo: this.route }
    );
  }

  uploadTemplate(): void {
    const file = this.file();
    if (!file || !this.canUpload()) {
      return;
    }
    const legalForm = this.hasLegalForm ? this.legalForm() : null;
    this.uploading.set(true);
    // Not tied to the page: leaving it does not stop the import.
    this.organizationService
      .uploadImportDocument(file, this.bulkImport.urlSuffix, legalForm ? LEGAL_FORM_TYPES[legalForm] : '')
      .pipe(
        take(1),
        finalize(() => this.uploading.set(false))
      )
      .subscribe({
        next: (importId) => {
          this.removeFile();
          this.uploadedId.set(Number(importId) || null);
          this.refreshRuns();
          this.poll.next();
        },
        // The error has already been shown. The file stays, so it can be sent again.
        error: () => {}
      });
  }

  refreshRuns(): void {
    this.loadingRuns.set(true);
    this.readRuns()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadingRuns.set(false));
  }

  /** Reads the imports. A refresh and the polling can overlap, so an answer older than the shown one is dropped. */
  private readRuns() {
    const read = ++this.startedRead;
    return this.bulkImportService.getRuns(this.bulkImport).pipe(
      tap((runs) => {
        if (read > this.shownRead) {
          this.shownRead = read;
          this.runs.set(runs);
          this.runsFailed.set(false);
        }
      }),
      catchError(() => {
        if (read > this.shownRead) {
          this.runsFailed.set(true);
        }
        return of(null);
      })
    );
  }

  /** Reads the imports again until the server has finished them, or has not for two minutes. */
  private pollUntilFinished(): void {
    this.poll
      .pipe(
        switchMap(() =>
          timer(POLL_INTERVAL_MS, POLL_INTERVAL_MS).pipe(
            take(POLL_LIMIT),
            exhaustMap(() => this.readRuns()),
            takeWhile((runs) => !runs || runs.some((run) => statusOf(run) === 'IN_PROGRESS'))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe();
  }
}
