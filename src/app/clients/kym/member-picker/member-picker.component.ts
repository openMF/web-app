/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatChipGrid, MatChipInput, MatChipRemove, MatChipRow } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { debounceTime, distinctUntilChanged, filter, switchMap } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { KymService } from '../kym.service';
import { KymPerson } from '../kym.models';

/** Find a client of this cooperative by name and pick them: for recommenders, family members here and owners. */
@Component({
  selector: 'mifosx-kym-member-picker',
  template: `
    <mat-form-field class="picker">
      <mat-label>{{ label | translate }}</mat-label>
      @if (chosen) {
        <!-- The people picked so far stay inside the box, each with a cross to take them off. -->
        <mat-chip-grid #chips [attr.aria-label]="label | translate">
          @for (p of chosen; track p.clientId; let i = $index) {
            <mat-chip-row (removed)="removed.emit(i)">
              {{ p.name }} · {{ p.accountNo }}
              <button matChipRemove type="button" [attr.aria-label]="'kym.Remove' | translate">
                <mat-icon>cancel</mat-icon>
              </button>
            </mat-chip-row>
          }
          <input
            #chipInput
            [formControl]="search"
            [matChipInputFor]="chips"
            [matAutocomplete]="auto"
            [readonly]="full"
            autocomplete="off"
          />
        </mat-chip-grid>
      } @else {
        <input matInput [formControl]="search" [matAutocomplete]="auto" autocomplete="off" />
      }
      <mat-autocomplete #auto="matAutocomplete" [displayWith]="noText" (optionSelected)="pick($event.option.value)">
        @for (c of found(); track c.id) {
          <mat-option [value]="c" [disabled]="c.id === exclude">{{ c.displayName }} · {{ c.accountNo }}</mat-option>
        }
      </mat-autocomplete>
      <mat-hint>{{ 'kym.typeToSearch' | translate }}</mat-hint>
    </mat-form-field>
  `,
  styles: [
    `
      .picker {
        width: 100%;
      }
    `
  ],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatChipGrid,
    MatChipRow,
    MatChipRemove,
    MatChipInput,
    MatIcon
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class KymMemberPickerComponent {
  private kymService = inject(KymService);

  @Input() label = 'kym.Find a member';
  /** The member whose KYM this is: cannot pick themselves. */
  @Input() exclude: number | null = null;
  /**
   * The people picked so far, shown as chips inside the box. Left out, the picker is a plain search box and the
   * page lists the picked people itself.
   */
  @Input() chosen: KymPerson[] | null = null;
  /** How many may be picked; once reached, the box takes no more. */
  @Input() max: number | null = null;
  @Output() readonly picked = new EventEmitter<KymPerson>();
  /** The index in `chosen` of the person whose cross was pressed. */
  @Output() readonly removed = new EventEmitter<number>();

  /** The chip box's own text input, emptied once a member is picked. */
  @ViewChild('chipInput') private chipInput?: ElementRef<HTMLInputElement>;

  /** A picked member never shows as text in the box: only the letters still being typed do. */
  readonly noText = (value: unknown): string => (typeof value === 'string' ? value : '');

  get full(): boolean {
    return !!this.chosen && this.max != null && this.chosen.length >= this.max;
  }

  readonly search = new FormControl<string | { id: number; displayName: string; accountNo: string }>('');
  readonly found = signal<{ id: number; displayName: string; accountNo: string }[]>([]);

  constructor() {
    this.search.valueChanges
      .pipe(
        filter((v): v is string => typeof v === 'string' && v.trim().length >= 2),
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((v) => this.kymService.searchClients(v.trim())),
        takeUntilDestroyed(inject(DestroyRef))
      )
      .subscribe((r) => this.found.set(r));
  }

  pick(c: { id: number; displayName: string; accountNo: string }): void {
    if (this.full) {
      return;
    }
    this.picked.emit({ clientId: c.id, name: c.displayName, accountNo: c.accountNo });
    this.search.setValue('');
    this.found.set([]);
    // The letters typed to find them go too, so the box is ready for the next name.
    if (this.chipInput) {
      this.chipInput.nativeElement.value = '';
    }
  }
}
