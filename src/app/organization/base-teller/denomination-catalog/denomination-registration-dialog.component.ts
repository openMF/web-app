/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, FormControl, ValidationErrors, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { finalize } from 'rxjs';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  BaseTellerService,
  DenominationCatalogEntry,
  DenominationCatalogType,
  ServicePaymentCurrencyOption
} from '../base-teller.service';

export interface DenominationRegistrationDialogData {
  /** Enabled organization currencies; registration is only possible in one of them. */
  currencies: ServicePaymentCurrencyOption[];
  /** Currency preselected from the catalog filter or the Cash Drawer Opening link. */
  currencyCode?: string | null;
  /**
   * The organization currencies could not be read (for example without READ_CURRENCY). The currency is then typed as
   * an ISO code, and the plugin confirms that it is enabled and checks the value's precision.
   */
  currencyLookupFailed?: boolean;
}

/** Result returned to the catalog page; never contains a denomination the backend did not confirm. */
export interface DenominationRegistrationDialogResult {
  registration?: DenominationCatalogEntry;
  /** The POST outcome is unknown; the caller must refresh the authoritative catalog. */
  uncertain?: boolean;
}

/** Backend codes (after the validation prefix) with a dedicated localized message. Others use the backend text. */
const SERVER_MESSAGES: Record<string, string> = {
  'identifier.too.long': 'denominationCatalog.errors.identifierLength',
  'identifier.invalid': 'denominationCatalog.errors.identifierPattern',
  'identifier.duplicate': 'denominationCatalog.errors.duplicateIdentifier',
  'currencyCode.not.enabled': 'denominationCatalog.errors.currencyNotEnabled',
  'value.positive': 'denominationCatalog.errors.positive',
  'value.precision.invalid': 'denominationCatalog.errors.decimal',
  'value.duplicate': 'denominationCatalog.errors.duplicateValue',
  'denominationType.invalid': 'denominationCatalog.errors.type',
  'request.reference.changed': 'denominationCatalog.errors.referenceChanged'
};
export const DENOMINATION_VALIDATION_PREFIX = 'validation.msg.baseTeller.denominationCatalog.';
/** Same bounds as the plugin: 13 integer digits and at most 6 fraction digits. */
const MAX_FRACTION_DIGITS = 6;
const IDENTIFIER_MAX_LENGTH = 100;
const CURRENCY_CODE_PATTERN = /^\s*[A-Za-z]{3}\s*$/;

@Component({
  selector: 'mifosx-denomination-registration-dialog',
  templateUrl: './denomination-registration-dialog.component.html',
  styleUrls: ['./denomination-registration-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DenominationRegistrationDialogComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private baseTellerService = inject(BaseTellerService);
  private dialogRef =
    inject<MatDialogRef<DenominationRegistrationDialogComponent, DenominationRegistrationDialogResult>>(MatDialogRef);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  readonly data = inject<DenominationRegistrationDialogData>(MAT_DIALOG_DATA);

  readonly types: DenominationCatalogType[] = [
    'BANKNOTE',
    'COIN'
  ];
  readonly currencies = this.data.currencies ?? [];
  /** No currency list to choose from: the ISO code is typed and validated by the plugin. */
  readonly manualCurrency = !this.currencies.length && !!this.data.currencyLookupFailed;

  form = this.formBuilder.group({
    identifier: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(IDENTIFIER_MAX_LENGTH),
        Validators.pattern(/^\s*[A-Za-z0-9][A-Za-z0-9._-]*\s*$/)
      ]
    }),
    currencyCode: new FormControl<string | null>(this.initialCurrency(), [
      Validators.required,
      ...(this.manualCurrency ? [Validators.pattern(CURRENCY_CODE_PATTERN)] : [])
    ]),
    value: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control: AbstractControl) => this.validateDecimal(control)
      ]
    }),
    denominationType: new FormControl<DenominationCatalogType | null>(null, Validators.required),
    active: new FormControl<boolean>(true, { nonNullable: true })
  });

  isSubmitting = false;
  /** Set when the POST outcome is unknown; only a catalog refresh can resolve it. */
  isUncertain = false;
  formMessage = '';
  serverErrors: Partial<Record<string, { key: string; params?: Record<string, unknown> }>> = {};

  /** Fraction digits the selected currency allows, capped at the plugin's six. */
  get decimalPlaces(): number {
    const selected = this.currencies.find((currency) => currency.code === this.form.controls.currencyCode.value);
    const places = selected?.decimalPlaces;
    return Number.isInteger(places) && places! >= 0 ? Math.min(places!, MAX_FRACTION_DIGITS) : MAX_FRACTION_DIGITS;
  }

  ngOnInit(): void {
    this.form.controls.currencyCode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.form.controls.value.updateValueAndValidity());
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formMessage && !this.isUncertain) {
        this.formMessage = '';
      }
    });
  }

  serverError(control: string): { key: string; params?: Record<string, unknown> } | undefined {
    return this.serverErrors[control];
  }

  register(): void {
    if (this.isSubmitting || this.isUncertain) {
      return;
    }
    this.clearServerErrors();
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.formMessage = 'denominationCatalog.errors.validation';
      return;
    }
    this.formMessage = '';
    this.isSubmitting = true;
    this.dialogRef.disableClose = true;
    const value = this.form.getRawValue();
    // The fields must still describe the pending request when its errors come back.
    this.form.disable({ emitEvent: false });
    this.baseTellerService
      .registerDenomination({
        identifier: value.identifier.trim().toUpperCase(),
        currencyCode: (value.currencyCode ?? '').trim().toUpperCase(),
        value: value.value.trim(),
        denominationType: value.denominationType as DenominationCatalogType,
        active: value.active
      })
      .pipe(
        finalize(() => {
          this.isSubmitting = false;
          this.dialogRef.disableClose = this.isUncertain;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (registration) => {
          if (registration?.id === undefined || registration?.id === null) {
            // A success without an identity is not an authoritative confirmation.
            this.form.enable({ emitEvent: false });
            this.markUncertain();
            return;
          }
          this.dialogRef.close({ registration });
        },
        error: (error: unknown) => {
          // Enable first: enabling re-runs the validators, which would drop the server errors set below.
          this.form.enable({ emitEvent: false });
          this.handleError(error);
        }
      });
  }

  cancel(): void {
    if (this.isSubmitting) {
      return;
    }
    this.dialogRef.close(this.isUncertain ? { uncertain: true } : undefined);
  }

  refreshCatalog(): void {
    this.dialogRef.close({ uncertain: true });
  }

  private initialCurrency(): string | null {
    const currencies = this.data.currencies ?? [];
    if (!currencies.length && this.data.currencyLookupFailed) {
      return this.data.currencyCode ?? null;
    }
    if (this.data.currencyCode && currencies.some((currency) => currency.code === this.data.currencyCode)) {
      return this.data.currencyCode;
    }
    return currencies.length === 1 ? currencies[0].code : null;
  }

  /** Exact decimal check on the typed text, without floating point. */
  private validateDecimal(control: AbstractControl): ValidationErrors | null {
    const value = String(control.value ?? '').trim();
    if (!value) {
      // Validators.required accepts whitespace; an amount that trims to nothing is still missing.
      return { required: true };
    }
    const places = this.decimalPlaces;
    const pattern = places > 0 ? new RegExp(`^\\d{1,13}(\\.\\d{1,${places}})?$`) : /^\d{1,13}$/;
    if (!pattern.test(value)) {
      return { decimal: { places } };
    }
    return /[1-9]/.test(value) ? null : { positive: true };
  }

  private handleError(error: unknown): void {
    const response = error instanceof HttpErrorResponse ? error : undefined;
    const status = response?.status ?? 0;
    if (status === 404 || status === 405 || status === 501) {
      this.formMessage = 'denominationCatalog.errors.unsupported';
      return;
    }
    if (status === 0 || status >= 500) {
      this.markUncertain();
      return;
    }
    if (status === 401 || status === 403) {
      this.formMessage = 'denominationCatalog.errors.registerForbidden';
      return;
    }
    const errors: Array<{
      parameterName?: string;
      userMessageGlobalisationCode?: string;
      defaultUserMessage?: string;
      args?: Array<{ value?: unknown }>;
    }> = response?.error?.errors ?? [];
    const general: string[] = [];
    errors.forEach((item) => {
      const code = (item.userMessageGlobalisationCode ?? '').replace(DENOMINATION_VALIDATION_PREFIX, '');
      const key = SERVER_MESSAGES[code] ?? item.defaultUserMessage ?? 'denominationCatalog.errors.generic';
      const params = code === 'value.precision.invalid' ? { places: item.args?.[0]?.value } : undefined;
      const parameter = item.parameterName ?? '';
      const control = parameter === 'active' ? null : this.form.get(parameter);
      if (control) {
        this.serverErrors[parameter] = { key, params };
        control.setErrors({ ...(control.errors ?? {}), server: true });
        control.markAsTouched();
      } else {
        general.push(key);
      }
    });
    this.formMessage =
      general[0] ?? (errors.length ? 'denominationCatalog.errors.validation' : 'denominationCatalog.errors.generic');
    this.cdr.markForCheck();
  }

  private clearServerErrors(): void {
    Object.keys(this.serverErrors).forEach((parameter) => {
      const control = this.form.get(parameter);
      if (control?.hasError('server')) {
        const { server: _server, ...rest } = control.errors ?? {};
        control.setErrors(Object.keys(rest).length ? rest : null);
      }
    });
    this.serverErrors = {};
  }

  private markUncertain(): void {
    this.isUncertain = true;
    this.formMessage = 'denominationCatalog.errors.uncertain';
  }
}
