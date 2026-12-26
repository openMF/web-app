/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';

import { ServiceRequirement, ServiceRequirementInput } from '../service-catalog.service';

export type RequirementForm = FormGroup<{
  /** `null` until the requirement is saved. */
  id: FormControl<number | null>;
  displayOrder: FormControl<number | null>;
  requirementType: FormControl<string>;
  name: FormControl<string>;
  description: FormControl<string>;
  mandatory: FormControl<boolean>;
  documentTypeIds: FormControl<number[]>;
}>;

/** Required text: the backend trims values, so spaces alone count as empty. */
export function requiredText(maxLength: number): ValidatorFn[] {
  return [
    Validators.required,
    Validators.pattern(/\S/),
    Validators.maxLength(maxLength)
  ];
}

export function createRequirementForm(requirement?: ServiceRequirement): RequirementForm {
  const text = (value: string | null | undefined, validators: ValidatorFn[] = []) =>
    new FormControl(value ?? '', { nonNullable: true, validators });
  return new FormGroup({
    id: new FormControl(requirement?.id ?? null),
    displayOrder: new FormControl(requirement?.displayOrder ?? null),
    requirementType: text(requirement?.requirementType, [Validators.required]),
    name: text(requirement?.name, requiredText(255)),
    description: text(requirement?.description),
    mandatory: new FormControl(requirement?.mandatory ?? true, { nonNullable: true }),
    documentTypeIds: new FormControl(requirement?.documentTypeIds ?? [], { nonNullable: true })
  });
}

/**
 * Display orders that make the backend return the requirements in the order shown. It sorts by order, then ID, so a
 * saved requirement keeps its order whenever it already sorts after the previous one.
 */
export function displayOrders(rows: { id: number | null; displayOrder: number | null }[]): number[] {
  let last = { order: -1, id: null as number | null };
  return rows.map(({ id, displayOrder }) => {
    const inPlace =
      displayOrder !== null &&
      (displayOrder > last.order || (displayOrder === last.order && id !== null && last.id !== null && id > last.id));
    last = { order: inPlace ? displayOrder : last.order + 1, id };
    return last.order;
  });
}

export function toRequirementInput(form: RequirementForm, displayOrder: number): ServiceRequirementInput {
  const value = form.getRawValue();
  return {
    requirementType: value.requirementType,
    name: value.name.trim(),
    description: value.description.trim() || null,
    mandatory: value.mandatory,
    displayOrder,
    // The backend returns the IDs sorted; the order of selection means nothing.
    documentTypeIds: [...value.documentTypeIds].sort((a, b) => a - b)
  };
}
