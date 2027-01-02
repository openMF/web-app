/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ValidationErrors } from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle
} from '@angular/material/dialog';
import { MatProgressBar } from '@angular/material/progress-bar';

/** rxjs Imports */
import { EMPTY, catchError, switchMap, takeUntil } from 'rxjs';

/** Custom Imports */
import {
  ALIAS_MAX_LENGTH,
  ALIAS_TYPES,
  ALIAS_TYPES_WITH_SUB_ID,
  AccountAlias,
  AliasAccountResponse,
  aliasTypeLabel,
  aliasValueProblem,
  normalizeAliasValue
} from 'app/savings/models/account-alias.model';
import { SavingsAliasesService } from 'app/savings/savings-aliases.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

export interface AddAliasDialogData {
  externalId: string;
  /** Types the account already has: it can have one alias of each type. */
  usedTypes: string[];
}

/** The dialog closes with this only after the server accepted the alias. */
export interface AddAliasDialogResult {
  response: AliasAccountResponse;
}

/** Why the alias was not saved, as the last part of a `savingsAliases.failure` key. */
type AddFailure = 'checkFailed' | 'linkedHere' | 'linkedElsewhere' | 'typeTaken' | 'refused' | 'unknown';

const DUPLICATE_TYPE_CODE = 'error.msg.interop.duplicate.account.identifier';

/**
 * Links a new alias to a savings account, after checking that no other account has it.
 */
@Component({
  selector: 'mifosx-add-alias-dialog',
  templateUrl: './add-alias-dialog.component.html',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    MatProgressBar
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AddAliasDialogComponent {
  private dialogRef = inject<MatDialogRef<AddAliasDialogComponent, AddAliasDialogResult>>(MatDialogRef);
  private aliasesService = inject(SavingsAliasesService);
  private destroyRef = inject(DestroyRef);
  private document = inject(DOCUMENT);
  private formBuilder = inject(FormBuilder);
  readonly data = inject<AddAliasDialogData>(MAT_DIALOG_DATA);

  readonly types = ALIAS_TYPES;
  readonly typeLabel = aliasTypeLabel;
  readonly maxLength = ALIAS_MAX_LENGTH;

  readonly form = this.formBuilder.nonNullable.group({
    idType: [
      '',
      (control: AbstractControl<string>) => this.typeError(control.value)
    ],
    idValue: [
      '',
      (control: AbstractControl<string>) => this.valueError(control)
    ],
    subIdOrType: [
      '',
      (control: AbstractControl<string>) => this.subIdError(control)
    ]
  });

  private readonly selectedType = toSignal(this.form.controls.idType.valueChanges, { initialValue: '' });
  readonly hasSubId = computed(() => ALIAS_TYPES_WITH_SUB_ID.includes(this.selectedType()));

  /** `checking` while the owner is looked up, `saving` once the alias is sent. */
  readonly step = signal<'idle' | 'checking' | 'saving'>('idle');
  readonly failure = signal<AddFailure | null>(null);
  /** Account that already has the alias. */
  readonly otherAccount = signal<string | null>(null);
  /** Field that was left when the form was locked. */
  private focused: HTMLElement | null = null;

  constructor() {
    // The rules for the value depend on the type.
    this.form.controls.idType.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.form.controls.idValue.updateValueAndValidity();
      this.form.controls.subIdOrType.updateValueAndValidity();
    });
    // A message about the previous values would be wrong for the new ones.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.failure.set(null));
  }

  /** Shows the value the way it will be saved. */
  normalizeValue(): void {
    const control = this.form.controls.idValue;
    const normalized = normalizeAliasValue(this.form.controls.idType.value, control.value);
    if (normalized !== control.value) {
      control.setValue(normalized);
    }
  }

  submit(): void {
    if (this.step() !== 'idle') {
      return;
    }
    this.normalizeValue();
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }
    const alias = this.alias();
    this.failure.set(null);
    this.step.set('checking');
    // Locked until the answer, so the alias on the screen is the one that is saved.
    this.focused = this.document.activeElement as HTMLElement | null;
    this.form.disable({ emitEvent: false });
    this.aliasesService
      .findOwner(alias)
      .pipe(
        catchError(() => this.fail('checkFailed')),
        switchMap((owner) => {
          if (owner !== null) {
            this.otherAccount.set(owner);
            return this.fail(owner === this.data.externalId ? 'linkedHere' : 'linkedElsewhere');
          }
          // Closing the dialog now would hide whether the alias was saved.
          this.step.set('saving');
          this.dialogRef.disableClose = true;
          return this.aliasesService
            .addAlias(this.data.externalId, alias)
            .pipe(catchError((error: HttpErrorResponse) => this.fail(saveFailure(error))));
        }),
        // Closing the dialog during the lookup stops here, so the alias is not sent. The component lives on
        // until the closing animation ends, so its end alone would be too late.
        takeUntil(this.dialogRef.beforeClosed()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => this.dialogRef.close({ response }));
  }

  private alias(): AccountAlias {
    const { idType, idValue, subIdOrType } = this.form.getRawValue();
    const subId = this.hasSubId() ? normalizeAliasValue(null, subIdOrType) : '';
    return { idType, idValue: normalizeAliasValue(idType, idValue), ...(subId ? { subIdOrType: subId } : {}) };
  }

  /** Shows the failure and unlocks the form for another try. */
  private fail(failure: AddFailure): typeof EMPTY {
    this.step.set('idle');
    this.dialogRef.disableClose = false;
    // Without an event, which would remove the message.
    this.form.enable({ emitEvent: false });
    this.failure.set(failure);
    // A locked field loses the keyboard focus.
    if (this.document.activeElement !== this.focused) {
      this.focused?.focus();
    }
    return EMPTY;
  }

  private typeError(idType: string): ValidationErrors | null {
    if (!idType) {
      return { problem: 'type' };
    }
    return this.data.usedTypes.includes(idType) ? { problem: 'typeTaken' } : null;
  }

  private valueError(control: AbstractControl<string>): ValidationErrors | null {
    const idType = control.parent?.get('idType')?.value;
    const problem = aliasValueProblem(idType, normalizeAliasValue(idType, control.value));
    return problem ? { problem } : null;
  }

  private subIdError(control: AbstractControl<string>): ValidationErrors | null {
    const value = normalizeAliasValue(null, control.value);
    if (!value || !ALIAS_TYPES_WITH_SUB_ID.includes(control.parent?.get('idType')?.value)) {
      return null;
    }
    const problem = aliasValueProblem(null, value);
    return problem ? { problem } : null;
  }
}

function saveFailure(error: HttpErrorResponse): AddFailure {
  const body = error.error;
  const codes = [
    body?.userMessageGlobalisationCode,
    ...(Array.isArray(body?.errors) ? body.errors.map((item: any) => item?.userMessageGlobalisationCode) : [])
  ];
  if (codes.includes(DUPLICATE_TYPE_CODE)) {
    return 'typeTaken';
  }
  // Without an answer, or with a server error, the alias may be saved all the same.
  return error.status >= 400 && error.status < 500 ? 'refused' : 'unknown';
}
