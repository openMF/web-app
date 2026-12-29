/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { Dates } from 'app/core/utils/dates';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { STATE_ICONS } from '../access-matrix/access-matrix.component';
import {
  AccessColumn,
  AccessMap,
  AccessRelation,
  AccessRow,
  AccessSelection,
  AccessState,
  ALL_TARGETS_ID,
  cellKey,
  EntityMapping
} from '../entity-access';

/** The dates of a mapping. Both can be left empty. */
export interface MappingPeriod {
  startDate: Date | null;
  endDate: Date | null;
}

/**
 * Describes what is selected in the matrix: one cell with its dates, an office or role with all it can use,
 * or a product or charge with everyone who can use it. Without a selection it sums up the matrix.
 */
@Component({
  selector: 'mifosx-access-details',
  templateUrl: './access-details.component.html',
  styleUrls: ['./access-details.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatIconButton
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccessDetailsComponent {
  private dates = inject(Dates);

  readonly relation = input.required<AccessRelation>();
  readonly selection = input.required<AccessSelection>();
  readonly rows = input.required<AccessRow[]>();
  readonly columns = input.required<AccessColumn[]>();
  readonly access = input.required<AccessMap>();
  /** The saved mappings, by the key of their cell. */
  readonly mappings = input.required<ReadonlyMap<string, EntityMapping>>();
  /** The mappings that have not started yet or have ended, by the key of their cell. */
  readonly periods = input<ReadonlyMap<string, 'upcoming' | 'expired'>>(new Map());
  /** Translation key for each state. */
  readonly stateLabels = input.required<Record<AccessState, string>>();
  /** While several cells are being changed, the panel only informs. */
  readonly editing = input(false);
  readonly saving = input(false);
  /** Without it there is no form for the dates of a mapping, so they are shown as text. */
  readonly canUpdate = input(false);

  readonly closed = output<void>();
  readonly selectCell = output<Required<AccessSelection>>();
  readonly create = output<MappingPeriod>();
  readonly update = output<MappingPeriod>();
  readonly remove = output<void>();

  readonly icons = STATE_ICONS;
  readonly minDate = new Date(2000, 0, 1);
  readonly maxDate = new Date(2100, 0, 1);

  readonly periodForm = new FormGroup({
    startDate: new FormControl<Date | null>(null),
    endDate: new FormControl<Date | null>(null)
  });

  /** The states to explain. Roles have no tree, and their mappings restrict nobody else. */
  readonly legend = computed<AccessState[]>(() => (this.relation().holder === 'office' ? [
          'linked',
          'inherited',
          'open',
          'none'
        ] : [
          'linked',
          'none'
        ]));

  readonly totals = computed(() => {
    const access = this.access();
    const linked = this.columns().filter((column) => access.holdersOf(column.id).length).length;
    return { linked, rest: this.columns().length - linked, all: this.columns().length };
  });

  readonly cell = computed(() => {
    const { row, column } = this.selection();
    if (!row || !column) {
      return null;
    }
    const state = this.access().stateOf(row, column.id);
    const sourceId = state === 'inherited' ? this.access().sourceOf(row, column.id) : undefined;
    const key = cellKey(row.id, column.id);
    return {
      row,
      column,
      state,
      source: this.rows().find((other) => other.id === sourceId)?.name,
      mapping: this.mappings().get(key),
      period: this.periods().get(key),
      // Fineract only accepts existing products and charges here.
      canAdd: column.id !== ALL_TARGETS_ID
    };
  });

  /** What the selected office or role can use. */
  readonly targets = computed(() => {
    const { row, column } = this.selection();
    if (!row || column) {
      return [];
    }
    return this.columns()
      .map((target) => ({ row, column: target, state: this.access().stateOf(row, target.id) }))
      .filter(({ state }) => state !== 'none');
  });

  /** The offices or roles that are mapped to the selected product or charge. */
  readonly holders = computed(() => {
    const { row, column } = this.selection();
    if (row || !column) {
      return [];
    }
    return this.rows()
      .filter((holder) => this.access().isLinked(holder.id, column.id))
      .map((holder) => ({ row: holder, column }));
  });

  readonly isOpen = computed(() => {
    const { row, column } = this.selection();
    return !row && !!column && this.access().isOpen(column.id);
  });

  constructor() {
    let shownKey: string | null = null;
    // Show the saved dates of another cell, or of the same one unless its dates were changed and not saved yet.
    effect(() => {
      const cell = this.cell();
      const key = cell && cellKey(cell.row.id, cell.column.id);
      if (key === shownKey && this.periodForm.dirty) {
        return;
      }
      shownKey = key;
      const mapping = cell?.mapping;
      untracked(() =>
        this.periodForm.reset({ startDate: this.toDate(mapping?.startDate), endDate: this.toDate(mapping?.endDate) })
      );
    });
    // The dates cannot be changed while they are being saved.
    effect(() => {
      const saving = this.saving();
      untracked(() => (saving ? this.periodForm.disable() : this.periodForm.enable()));
    });
  }

  /** Whether the dates were changed and not saved yet. */
  hasUnsavedDates(): boolean {
    return this.periodForm.dirty;
  }

  /** Lets the saved dates replace the entered ones when the mappings are loaded again. */
  markDatesSaved() {
    this.periodForm.markAsPristine();
  }

  submit() {
    if (this.periodForm.invalid || this.saving()) {
      this.periodForm.markAllAsTouched();
      return;
    }
    const period = this.periodForm.getRawValue();
    if (this.cell()?.mapping) {
      this.update.emit(period);
    } else {
      this.create.emit(period);
    }
  }

  private toDate(value: EntityMapping['startDate']): Date | null {
    return value ? this.dates.parseDate(value) : null;
  }
}
