/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelect } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';

import { TreasuryCodeGroup, TreasuryLabelPipe } from './treasury-label.pipe';

export interface TreasuryFilter {
  key: string;
  label?: string;
  group?: TreasuryCodeGroup;
  options?: readonly string[];
  /** Values that have a name of their own instead of a code, such as branches and people. */
  choices?: readonly { value: string; label: string }[];
}

export function treasuryFilterForm(builder: FormBuilder, filters: TreasuryFilter[]): FormGroup {
  return builder.group(
    Object.fromEntries(
      filters.map(({ key }) => [
        key,
        builder.control<string | Date | null>(null)
      ])
    )
  );
}

@Component({
  selector: 'mifosx-treasury-operations-filters',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatLabel,
    MatSuffix,
    MatInput,
    MatOption,
    MatSelect,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    TranslatePipe,
    TreasuryLabelPipe
  ],
  template: `
    <form [formGroup]="form()">
      @for (filter of filters(); track filter.key) {
        @if (filter.key.endsWith('Date')) {
          <!-- A field of its own: a block with several elements cannot fill the place of the suffix. -->
          <mat-form-field>
            <mat-label>{{ filter.label ?? 'treasury.fields.' + filter.key | translate }}</mat-label>
            <input matInput [formControlName]="filter.key" [matDatepicker]="calendar" />
            <mat-datepicker-toggle matSuffix [for]="calendar" />
            <mat-datepicker #calendar />
            <mat-error>{{ 'treasury.filters.dateInvalid' | translate }}</mat-error>
          </mat-form-field>
        } @else {
          <mat-form-field>
            <mat-label>{{ filter.label ?? 'treasury.fields.' + filter.key | translate }}</mat-label>
            @if (filter.options && filter.group) {
              <mat-select [formControlName]="filter.key">
                <mat-option>{{ 'treasury.filters.all' | translate }}</mat-option>
                @for (option of filter.options; track option) {
                  <mat-option [value]="option">{{ option | treasuryLabel: filter.group }}</mat-option>
                }
              </mat-select>
            } @else if (filter.choices) {
              <mat-select [formControlName]="filter.key">
                <mat-option>{{ 'treasury.filters.all' | translate }}</mat-option>
                @for (choice of filter.choices; track choice.value) {
                  <mat-option [value]="choice.value">{{ choice.label }}</mat-option>
                }
              </mat-select>
            } @else {
              <input matInput [formControlName]="filter.key" [type]="filter.key.endsWith('Id') ? 'number' : 'text'" />
            }
          </mat-form-field>
        }
      }
      <button mat-button type="button" (click)="form().reset()">
        {{ 'treasury.operations.clearFilters' | translate }}
      </button>
    </form>
  `,
  styleUrl: './treasury-operations-filters.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryOperationsFiltersComponent {
  readonly filters = input.required<TreasuryFilter[]>();
  readonly form = input.required<FormGroup>();
}
