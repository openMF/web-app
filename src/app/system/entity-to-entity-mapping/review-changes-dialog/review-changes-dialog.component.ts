/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AccessChange, AccessColumn, AccessMap, AccessRow, PendingChange } from '../entity-access';

export interface ReviewChangesData {
  changes: PendingChange[];
  rows: AccessRow[];
  columns: AccessColumn[];
  /** Who can use what now. */
  before: AccessMap;
  /** Who can use what once the changes are saved. */
  after: AccessMap;
}

/** Who can use a product or charge: every office, or the named ones. */
interface Audience {
  open: boolean;
  names: string[];
}

/**
 * Lists the changes per product or charge before they are saved.
 *
 * It shows who can use each one before and after, because the first mapping takes it away from all the other
 * offices, and removing the last one gives it to all of them.
 */
@Component({
  selector: 'mifosx-review-changes-dialog',
  templateUrl: './review-changes-dialog.component.html',
  styleUrls: ['./review-changes-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatDialogModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReviewChangesDialogComponent {
  readonly data = inject<ReviewChangesData>(MAT_DIALOG_DATA);

  private readonly rowNames = new Map(
    this.data.rows.map((row) => [
      row.id,
      row.name
    ])
  );

  readonly groups = computed(() => {
    const changed = new Set(this.data.changes.map((change) => change.toId));
    return this.data.columns
      .filter((column) => changed.has(column.id))
      .map((column) => ({
        column,
        added: this.namesOf(column.id, 'add'),
        removed: this.namesOf(column.id, 'remove'),
        before: this.audienceOf(this.data.before, column.id),
        after: this.audienceOf(this.data.after, column.id)
      }));
  });

  private namesOf(toId: number, type: AccessChange): string[] {
    return this.data.changes
      .filter((change) => change.toId === toId && change.type === type)
      .map((change) => this.nameOf(change.fromId));
  }

  private audienceOf(access: AccessMap, toId: number): Audience {
    return { open: access.isOpen(toId), names: access.holdersOf(toId).map((id) => this.nameOf(id)) };
  }

  private nameOf(id: number): string {
    return this.rowNames.get(id) ?? `#${id}`;
  }
}
