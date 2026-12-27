/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormArray } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CodeOption, REQUIREMENT_TYPES, isKnownRequirementType } from '../service-catalog.service';
import { RequirementForm, createRequirementForm } from './requirement-form';

/** What the customer must present for a service. The parent form owns the values and saves them. */
@Component({
  selector: 'mifosx-requirements-editor',
  templateUrl: './requirements-editor.component.html',
  styleUrls: ['./requirements-editor.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    MatIcon,
    MatIconButton
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RequirementsEditorComponent {
  readonly requirements = input.required<FormArray<RequirementForm>>();
  /** `null` when the document types could not be read. */
  readonly documentTypes = input.required<CodeOption[] | null>();
  readonly canAdd = input(true);
  readonly canRemoveSaved = input(true);

  add(): void {
    this.requirements().push(createRequirementForm());
    this.requirements().markAsDirty();
  }

  remove(index: number): void {
    this.requirements().removeAt(index);
    this.requirements().markAsDirty();
  }

  drop(event: CdkDragDrop<unknown>): void {
    this.move(event.previousIndex, event.currentIndex);
  }

  move(from: number, to: number): void {
    const rows = this.requirements();
    if (from === to || to < 0 || to >= rows.length) {
      return;
    }
    const row = rows.at(from);
    rows.removeAt(from, { emitEvent: false });
    rows.insert(to, row);
    rows.markAsDirty();
  }

  canRemove(row: RequirementForm): boolean {
    return row.controls.id.value === null || this.canRemoveSaved();
  }

  /** Known types, plus the row's own when another client stored a different one. */
  typeOptions(row: RequirementForm): string[] {
    const current = row.controls.requirementType.value;
    const types: string[] = [...REQUIREMENT_TYPES];
    return !current || types.includes(current) ? types : [
          ...types,
          current
        ];
  }

  isKnownType(type: string): boolean {
    return isKnownRequirementType(type);
  }

  /** Active document types, plus those already selected, so saving never drops one silently. */
  documentOptions(row: RequirementForm): { id: number; name: string }[] {
    const selected = row.controls.documentTypeIds.value;
    const known = this.documentTypes() ?? [];
    return [
      ...known.filter((type) => type.active || selected.includes(type.id)),
      ...selected.filter((id) => !known.some((type) => type.id === id)).map((id) => ({ id, name: `#${id}` }))
    ];
  }
}
