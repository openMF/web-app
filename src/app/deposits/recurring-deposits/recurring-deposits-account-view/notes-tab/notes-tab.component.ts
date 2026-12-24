/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SavingsService } from 'app/savings/savings.service';
import { EntityNotesTabComponent } from 'app/shared/tabs/entity-notes-tab/entity-notes-tab.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-notes-tab',
  templateUrl: './notes-tab.component.html',
  styleUrls: ['./notes-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    EntityNotesTabComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NotesTabComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private savingsService = inject(SavingsService);
  private authenticationService = inject(AuthenticationService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild(EntityNotesTabComponent) notesTab: EntityNotesTabComponent;

  entityId: string;
  username: string;
  entityNotes: any;

  constructor() {
    const savedCredentials = this.authenticationService.getCredentials();
    this.username = savedCredentials.username;
    this.entityId = this.route.parent.snapshot.params['recurringDepositAccountId'];
    this.addNote = this.addNote.bind(this);
    this.editNote = this.editNote.bind(this);
    this.deleteNote = this.deleteNote.bind(this);
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { recurringDepositAccountNotes: any }) => {
        this.entityNotes = data.recurringDepositAccountNotes;
        this.cdr.markForCheck();
      });
  }

  ngOnInit() {
    this.route.parent.params.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const accountId = params['recurringDepositAccountId'];
      const accountChanged = this.entityId !== accountId;
      this.entityId = accountId;
      if (accountChanged && this.notesTab) {
        this.notesTab.noteForm.reset();
      }
    });
  }

  addNote(noteContent: any) {
    const accountId = this.entityId;
    this.savingsService.createSavingsNote(accountId, noteContent).subscribe({
      next: (response: any) => {
        if (accountId !== this.entityId) {
          return;
        }
        if (this.entityNotes.some((entityNote: any) => entityNote.id === response.resourceId)) {
          return;
        }
        this.entityNotes = [
          ...this.entityNotes,
          {
            id: response.resourceId,
            createdByUsername: this.username,
            createdOn: new Date(),
            note: noteContent.note
          }
        ];
        this.cdr.markForCheck();
      },
      error: () => {
        if (accountId !== this.entityId) {
          return;
        }
        if (!this.notesTab.noteForm.value.note) {
          this.notesTab.noteForm.patchValue(noteContent);
        }
        this.cdr.markForCheck();
      }
    });
  }

  editNote(noteId: string, noteContent: any, index: number) {
    const accountId = this.entityId;
    this.savingsService.editSavingsNote(accountId, noteId, noteContent).subscribe(() => {
      if (accountId !== this.entityId) {
        return;
      }
      this.entityNotes = this.entityNotes.map((entityNote: any) =>
        entityNote.id === noteId ? { ...entityNote, note: noteContent.note } : entityNote
      );
      this.cdr.markForCheck();
    });
  }

  deleteNote(noteId: string, index: number) {
    const accountId = this.entityId;
    this.savingsService.deleteSavingsNote(accountId, noteId).subscribe(() => {
      if (accountId !== this.entityId) {
        return;
      }
      this.entityNotes = this.entityNotes.filter((entityNote: any) => entityNote.id !== noteId);
      this.cdr.markForCheck();
    });
  }
}
