/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressBar } from '@angular/material/progress-bar';

/** rxjs Imports */
import { Observable, concatMap, distinctUntilChanged, finalize, from, map, mergeMap, of, switchMap, timer } from 'rxjs';
import { catchError } from 'rxjs/operators';

/** Custom Imports */
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { OfficeBooks, openSince } from '../closing-calendar';
import { ClosingEntriesService } from '../closing-entries.service';

export interface CloseBooksData {
  offices: OfficeBooks[];
  /** Offices to start with. */
  officeIds: number[];
  /** Date to start with. */
  through: Date;
  /** Latest date the books can be closed through. */
  today: Date;
}

type CloseResult = 'closed' | 'pending' | 'failed';

/** Requests that count entries at the same time. */
const COUNT_REQUESTS = 4;

/** Milliseconds without a change before the entries are counted. */
const COUNT_DELAY = 250;

/**
 * Closes the books of one or more offices through a date.
 *
 * Fineract closes one office per request, so they are sent one after the other. When some of them fail,
 * the dialog stays open and only those are sent again. It returns true when any office was closed.
 */
@Component({
  selector: 'mifosx-close-books-dialog',
  templateUrl: './close-books-dialog.component.html',
  styleUrls: ['./close-books-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkTextareaAutosize,
    FaIconComponent,
    MatDialogModule,
    MatProgressBar
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CloseBooksDialogComponent {
  private closingEntriesService = inject(ClosingEntriesService);
  private destroyRef = inject(DestroyRef);
  private dialogRef = inject<MatDialogRef<CloseBooksDialogComponent, boolean>>(MatDialogRef);
  readonly data = inject<CloseBooksData>(MAT_DIALOG_DATA);

  readonly form = new FormGroup({
    officeIds: new FormControl(this.data.officeIds, { nonNullable: true, validators: Validators.required }),
    through: new FormControl<Date | null>(this.data.through, Validators.required),
    comments: new FormControl('', { nonNullable: true })
  });
  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue()
  });

  readonly running = signal(false);
  private readonly results = signal(new Map<number, CloseResult>());
  private readonly counts = signal(new Map<number, number | null>());
  /** Whether some requests were sent. The offices and the date are kept then, so that a retry sends the same. */
  readonly sent = computed(() => this.results().size > 0);

  /** The selected offices, with what happens to each one. */
  readonly rows = computed(() => {
    const { officeIds, through } = this.value();
    return this.data.offices
      .filter((office) => officeIds.includes(office.id))
      .map((office) => ({
        office,
        from: openSince(office),
        result: this.results().get(office.id) ?? null,
        // Fineract refuses a date that is not after the last closing date.
        alreadyClosed:
          !this.results().has(office.id) && !!through && !!office.closedThrough && office.closedThrough >= through,
        entries: this.counts().get(office.id) ?? null
      }));
  });
  /** Offices that are still to be sent. */
  readonly toClose = computed(() =>
    this.rows().filter((row) => !row.alreadyClosed && (row.result === null || row.result === 'failed'))
  );
  private readonly anyClosed = computed(() => [...this.results().values()].includes('closed'));
  readonly hasFailed = computed(() => this.rows().some((row) => row.result === 'failed'));
  readonly progress = computed(() => {
    const rows = this.rows().filter((row) => !row.alreadyClosed);
    return rows.length ? (rows.filter((row) => row.result).length / rows.length) * 100 : 0;
  });

  constructor() {
    toObservable(this.value)
      .pipe(
        // Typing a comment doesn't change the counts.
        distinctUntilChanged((a, b) => a.officeIds === b.officeIds && a.through === b.through),
        switchMap(({ officeIds, through }) => {
          // The old counts are removed at once. Only the new requests wait.
          this.counts.set(new Map());
          const offices = through ? this.data.offices.filter((office) => officeIds.includes(office.id)) : [];
          return timer(COUNT_DELAY).pipe(
            switchMap(() => from(offices.filter((office) => !office.closedThrough || office.closedThrough < through))),
            mergeMap(
              (office) =>
                this.closingEntriesService
                  .countEntries(office.id, office.closedThrough && openSince(office), through)
                  .pipe(map((count) => ({ id: office.id, count }))),
              COUNT_REQUESTS
            )
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ id, count }) => this.counts.update((counts) => new Map(counts).set(id, count)));
  }

  /** Closes the offices one after the other. */
  submit(): void {
    const { through, comments } = this.form.getRawValue();
    const officeIds = this.toClose().map((row) => row.office.id);
    if (this.running() || this.form.invalid || !officeIds.length) {
      return;
    }
    this.running.set(true);
    this.dialogRef.disableClose = true;
    this.form.disable({ emitEvent: false });
    from(officeIds)
      .pipe(
        concatMap((id) => this.closeOffice(id, through, comments.trim()).pipe(map((result) => ({ id, result })))),
        finalize(() => {
          this.running.set(false);
          // Escape and the backdrop don't tell the page that an office was closed. The Close button does.
          this.dialogRef.disableClose = this.anyClosed();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ id, result }) => this.results.update((results) => new Map(results).set(id, result)),
        complete: () => {
          // Requests that failed or wait for a checker are shown, so the user doesn't take them for closed.
          if (this.rows().every((row) => row.alreadyClosed || row.result === 'closed')) {
            this.finish();
          }
        }
      });
  }

  /** Closes the dialog, and tells whether any office was closed. */
  finish(): void {
    this.dialogRef.close(this.anyClosed());
  }

  private closeOffice(id: number, through: Date, comments: string): Observable<CloseResult> {
    return this.closingEntriesService.close(id, through, comments).pipe(
      map((response): CloseResult => (isPendingApproval(response) ? 'pending' : 'closed')),
      catchError(() => of<CloseResult>('failed'))
    );
  }
}
