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
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';

/** rxjs Imports */
import { finalize, of, startWith, switchMap } from 'rxjs';

/** Custom Imports */
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AccountingService } from '../../accounting.service';
import { OfficeBooks, OfficeClosure, addDays, booksStatus, openDays, openSince } from '../closing-calendar';
import { ClosingEntriesService } from '../closing-entries.service';

/** Closures shown before Show more. */
const SHOWN_CLOSURES = 6;

/** Details of an office: what is still open, its sub-offices, and its closures. */
@Component({
  selector: 'mifosx-office-books',
  templateUrl: './office-books.component.html',
  styleUrls: ['./office-books.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkTextareaAutosize,
    FaIconComponent,
    MatIconButton,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OfficeBooksComponent {
  private accountingService = inject(AccountingService);
  private closingEntriesService = inject(ClosingEntriesService);
  private destroyRef = inject(DestroyRef);
  private pendingApproval = inject(PendingApprovalService);

  readonly office = input.required<OfficeBooks>();
  readonly subOffices = input.required<OfficeBooks[]>();
  /** Date the calendar compares the offices with. */
  readonly through = input.required<Date>();
  readonly today = input.required<Date>();
  /** Whether the closures are up to date, so that they can be acted on. */
  readonly ready = input.required<boolean>();

  readonly closed = output<void>();
  /** The user wants to close the books of these offices. */
  readonly closeBooks = output<number[]>();
  /** A closure was changed or removed. */
  readonly changed = output<void>();

  readonly status = computed(() => booksStatus(this.office(), this.through()));
  readonly openSince = computed(() => openSince(this.office()));
  readonly openDays = computed(() => openDays(this.office(), this.today()));
  /** Sub-offices that still take entries dated up to the date. */
  readonly openSubOffices = computed(() =>
    this.subOffices().filter((office) => [
        'behind',
        'never'
      ].includes(booksStatus(office, this.through())))
  );

  /** Entries that no closure locks yet. Undefined while they are counted, null when they can't be read. */
  readonly entries = toSignal(
    toObservable(computed(() => ({ office: this.office(), today: this.today() }))).pipe(
      switchMap(({ office, today }) =>
        openDays(office, today) === 0
          ? of(0)
          : this.closingEntriesService
              .countEntries(office.id, office.closedThrough && openSince(office), today)
              .pipe(startWith(undefined))
      )
    )
  );

  readonly showAll = signal(false);
  readonly shownClosures = computed(() =>
    this.showAll() ? this.office().closures : this.office().closures.slice(0, SHOWN_CLOSURES)
  );

  /** Closure with its comment open for editing. */
  readonly editing = signal<number | null>(null);
  readonly comments = new FormControl('', { nonNullable: true });
  /** Whether the user is asked to confirm. Another latest closure, as in another office, has to be asked about again. */
  readonly reopening = linkedSignal({ source: () => this.office().closures[0]?.id, computation: () => false });
  readonly saving = signal(false);

  /** The days that take entries again once the latest closure is removed. */
  readonly reopenedDays = computed(() => {
    const [
      latest,
      previous
    ] = this.office().closures;
    return { from: previous ? addDays(previous.date, 1) : null, to: latest?.date };
  });

  closeSubOffices(): void {
    this.closeBooks.emit(this.openSubOffices().map((office) => office.id));
  }

  edit(closure: OfficeClosure): void {
    this.reopening.set(false);
    this.comments.setValue(closure.comments ?? '');
    this.editing.set(closure.id);
  }

  saveComments(closure: OfficeClosure): void {
    this.send(this.accountingService.updateAccountingClosure(`${closure.id}`, { comments: this.comments.value }));
  }

  askToReopen(): void {
    this.editing.set(null);
    this.reopening.set(true);
  }

  /** Removes the latest closure. Fineract doesn't remove the earlier ones while there is a later one. */
  reopen(): void {
    this.send(this.accountingService.deleteAccountingClosure(`${this.office().closures[0].id}`));
  }

  private send(request: ReturnType<AccountingService['deleteAccountingClosure']>): void {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    request
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          this.editing.set(null);
          this.reopening.set(false);
          // A change that waits for a checker leaves the closure as it is.
          if (!this.pendingApproval.handle(response)) {
            this.changed.emit();
          }
        },
        // The error is already shown by the interceptor. The form stays open for another try.
        error: () => {}
      });
  }
}
