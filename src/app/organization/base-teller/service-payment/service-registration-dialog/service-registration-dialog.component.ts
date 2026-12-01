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
import { AbstractControl, FormBuilder, FormControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { finalize, forkJoin, merge } from 'rxjs';

import { GLAccount } from 'app/shared/models/general.model';
import { GlAccountSelectorComponent } from 'app/shared/accounting/gl-account-selector/gl-account-selector.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  BaseTellerService,
  FineractId,
  ServicePaymentCommissionType,
  ServicePaymentCurrencyOption,
  ServicePaymentServiceRegistration,
  ServicePaymentServiceRegistrationRequest
} from '../../base-teller.service';

/** Result returned to the payment screen; never contains a service the backend did not confirm. */
export interface ServiceRegistrationDialogResult {
  registration?: ServicePaymentServiceRegistration;
  /** The POST outcome is unknown; the caller must refresh the authoritative catalog. */
  uncertain?: boolean;
}

type AccountRole = 'cash' | 'settlement' | 'commission' | 'vat';

/** Native Fineract GL account type ids; the backend applies the same posting-role rules. */
const ACCOUNT_TYPES: Record<AccountRole, number[]> = {
  cash: [1],
  settlement: [
    2,
    1
  ],
  commission: [4],
  vat: [2]
};

/** Backend validation codes with a dedicated localized message. Others use the backend text. */
const SERVER_MESSAGES: Record<string, string> = {
  'code.duplicate': 'servicePayment.registration.errors.duplicateCode',
  'currencyCode.not.enabled': 'servicePayment.registration.errors.currencyNotEnabled',
  'currencyCode.denominations.missing': 'servicePayment.registration.errors.missingDenominations',
  'active.cash.payment.type.missing': 'servicePayment.registration.errors.missingCashPaymentType',
  'commissionValue.precision.invalid': 'servicePayment.registration.errors.precision',
  'request.reference.changed': 'servicePayment.registration.errors.referenceChanged'
};
const GL_ACCOUNT_RULES = [
  'not.found',
  'disabled',
  'usage.invalid',
  'manual.entries.not.allowed',
  'type.invalid',
  'same.as.cash'
];
const VALIDATION_PREFIX = 'validation.msg.baseTeller.serviceCatalog.';

/** Exact decimal check without floating point: digits with at most `places` fraction digits. */
function decimalValidator(places: () => number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = String(control.value ?? '').trim();
    if (!value) {
      return null;
    }
    const pattern = places() > 0 ? new RegExp(`^\\d{1,13}(\\.\\d{1,${places()}})?$`) : /^\d{1,13}$/;
    return pattern.test(value) ? null : { decimal: { places: places() } };
  };
}

function positiveValidator(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return !value || /[1-9]/.test(value) ? null : { positive: true };
}

/** Percentages use the calculator's percent units, so 100 is the upper bound. */
function percentValidator(control: AbstractControl): ValidationErrors | null {
  const match = String(control.value ?? '')
    .trim()
    .match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) {
    return null;
  }
  const whole = BigInt(match[1]);
  const fraction = /[1-9]/.test(match[2] ?? '');
  return whole < 100n || (whole === 100n && !fraction) ? null : { percentRange: true };
}

@Component({
  selector: 'mifosx-service-registration-dialog',
  templateUrl: './service-registration-dialog.component.html',
  styleUrls: ['./service-registration-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
    GlAccountSelectorComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ServiceRegistrationDialogComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private baseTellerService = inject(BaseTellerService);
  private dialogRef =
    inject<MatDialogRef<ServiceRegistrationDialogComponent, ServiceRegistrationDialogResult>>(MatDialogRef);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  readonly commissionTypes: ServicePaymentCommissionType[] = [
    'NONE',
    'FIXED',
    'PERCENTAGE'
  ];

  form = this.formBuilder.group({
    code: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(50),
        Validators.pattern(/^\s*[A-Za-z0-9][A-Za-z0-9_-]*\s*$/)
      ]
    }),
    name: new FormControl<string>('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(150),
        Validators.pattern(/\S/)
      ]
    }),
    currencyCode: new FormControl<string | null>(null, Validators.required),
    active: new FormControl<boolean>(true, { nonNullable: true }),
    commissionType: new FormControl<ServicePaymentCommissionType>('NONE', { nonNullable: true }),
    commissionValue: new FormControl<string>({ value: '', disabled: true }, { nonNullable: true }),
    commissionVatRate: new FormControl<string>({ value: '', disabled: true }, { nonNullable: true }),
    cashGlAccountId: new FormControl<FineractId | null>(null, Validators.required),
    settlementGlAccountId: new FormControl<FineractId | null>(null, Validators.required),
    commissionGlAccountId: new FormControl<FineractId | null>({ value: null, disabled: true }),
    vatGlAccountId: new FormControl<FineractId | null>({ value: null, disabled: true })
  });

  currencies: ServicePaymentCurrencyOption[] = [];
  accounts: Record<AccountRole, GLAccount[]> = { cash: [], settlement: [], commission: [], vat: [] };
  isLoadingOptions = true;
  optionsError = false;
  isSubmitting = false;
  /** Set when the POST outcome is unknown; resubmitting could only be resolved by a catalog refresh. */
  isUncertain = false;
  formMessage = '';
  serverErrors: Partial<Record<string, string>> = {};

  get isCommissionCharged(): boolean {
    return this.form.controls.commissionType.value !== 'NONE';
  }

  get isVatCharged(): boolean {
    return this.isCommissionCharged && /[1-9]/.test(this.form.controls.commissionVatRate.value ?? '');
  }

  get currencyDecimalPlaces(): number {
    const selected = this.currencies.find((currency) => currency.code === this.form.controls.currencyCode.value);
    return selected?.decimalPlaces ?? 2;
  }

  ngOnInit(): void {
    merge(
      this.form.controls.commissionType.valueChanges,
      this.form.controls.commissionVatRate.valueChanges,
      this.form.controls.currencyCode.valueChanges
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyConditionalRules());
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.formMessage && !this.isUncertain) {
        this.formMessage = '';
      }
    });
    this.applyConditionalRules();
    this.loadOptions();
  }

  loadOptions(): void {
    this.isLoadingOptions = true;
    this.optionsError = false;
    forkJoin({
      currencies: this.baseTellerService.getServicePaymentCurrencies(),
      accounts: this.baseTellerService.getServicePaymentGlAccounts()
    })
      .pipe(
        finalize(() => {
          this.isLoadingOptions = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: ({ currencies, accounts }) => {
          this.currencies = currencies.selectedCurrencyOptions ?? [];
          // The API already filters; keep the UI safe if an older server ignores the parameters.
          const postable = (accounts ?? []).filter(
            (account) => !account.disabled && account.manualEntriesAllowed !== false && account.usage?.id !== 2
          );
          (Object.keys(ACCOUNT_TYPES) as AccountRole[]).forEach((role) => {
            this.accounts[role] = postable.filter((account) => ACCOUNT_TYPES[role].includes(Number(account.type?.id)));
          });
          if (this.currencies.length === 1) {
            this.form.controls.currencyCode.setValue(this.currencies[0].code);
          }
        },
        error: () => {
          this.optionsError = true;
        }
      });
  }

  serverError(control: string): string | undefined {
    return this.serverErrors[control];
  }

  register(): void {
    if (this.isSubmitting || this.isUncertain || this.isLoadingOptions) {
      return;
    }
    // A previous backend error (for example missing denominations) must not block a retry.
    this.clearServerErrors();
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.formMessage = 'servicePayment.registration.errors.validation';
      return;
    }
    this.formMessage = '';
    this.isSubmitting = true;
    this.dialogRef.disableClose = true;
    this.baseTellerService
      .registerServicePaymentService(this.buildRequest())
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
            this.markUncertain();
            return;
          }
          this.dialogRef.close({ registration });
        },
        error: (error: unknown) => this.handleError(error)
      });
  }

  cancel(): void {
    if (this.isSubmitting) {
      return;
    }
    // After an uncertain outcome the caller must still refresh the authoritative catalog.
    this.dialogRef.close(this.isUncertain ? { uncertain: true } : undefined);
  }

  refreshCatalog(): void {
    this.dialogRef.close({ uncertain: true });
  }

  private buildRequest(): ServicePaymentServiceRegistrationRequest {
    const value = this.form.getRawValue();
    const charged = value.commissionType !== 'NONE';
    const vatRate = charged ? value.commissionVatRate.trim() : '';
    return {
      code: value.code.trim(),
      name: value.name.trim().replace(/\s+/g, ' '),
      active: value.active,
      currencyCode: value.currencyCode ?? '',
      commissionType: value.commissionType,
      commissionValue: charged ? value.commissionValue.trim() : null,
      commissionVatRate: vatRate || null,
      cashGlAccountId: value.cashGlAccountId as FineractId,
      settlementGlAccountId: value.settlementGlAccountId as FineractId,
      commissionGlAccountId: charged ? value.commissionGlAccountId : null,
      vatGlAccountId: this.isVatCharged ? value.vatGlAccountId : null
    };
  }

  private applyConditionalRules(): void {
    const controls = this.form.controls;
    const type = controls.commissionType.value;
    if (type === 'NONE') {
      this.disable(controls.commissionValue, '');
      this.disable(controls.commissionVatRate, '');
      this.disable(controls.commissionGlAccountId, null);
    } else {
      controls.commissionValue.setValidators([
        Validators.required,
        positiveValidator,
        decimalValidator(() => (type === 'FIXED' ? this.currencyDecimalPlaces : 6)),
        ...(type === 'PERCENTAGE' ? [percentValidator] : [])
      ]);
      controls.commissionVatRate.setValidators([
        decimalValidator(() => 6),
        percentValidator
      ]);
      controls.commissionGlAccountId.setValidators(Validators.required);
      this.enable(controls.commissionValue);
      this.enable(controls.commissionVatRate);
      this.enable(controls.commissionGlAccountId);
    }
    if (this.isVatCharged) {
      controls.vatGlAccountId.setValidators(Validators.required);
      this.enable(controls.vatGlAccountId);
    } else {
      this.disable(controls.vatGlAccountId, null);
    }
    controls.commissionValue.updateValueAndValidity({ emitEvent: false });
    controls.commissionVatRate.updateValueAndValidity({ emitEvent: false });
    controls.commissionGlAccountId.updateValueAndValidity({ emitEvent: false });
    controls.vatGlAccountId.updateValueAndValidity({ emitEvent: false });
    this.cdr.markForCheck();
  }

  private enable(control: AbstractControl): void {
    if (control.disabled) {
      control.enable({ emitEvent: false });
    }
  }

  private disable<T>(control: FormControl<T>, empty: T): void {
    control.clearValidators();
    control.setValue(empty, { emitEvent: false });
    control.disable({ emitEvent: false });
  }

  private handleError(error: unknown): void {
    const response = error instanceof HttpErrorResponse ? error : undefined;
    const status = response?.status ?? 0;
    if (status === 404 || status === 405 || status === 501) {
      this.formMessage = 'servicePayment.registration.errors.unsupported';
      return;
    }
    if (status === 0 || status >= 500) {
      this.markUncertain();
      return;
    }
    if (status === 403) {
      this.formMessage = 'servicePayment.registration.errors.forbidden';
      return;
    }
    const errors: Array<{
      parameterName?: string;
      userMessageGlobalisationCode?: string;
      defaultUserMessage?: string;
    }> = response?.error?.errors ?? [];
    const general: string[] = [];
    errors.forEach((item) => {
      const code = (item.userMessageGlobalisationCode ?? '').replace(VALIDATION_PREFIX, '');
      const parameter = item.parameterName ?? '';
      const message = this.messageFor(code, parameter, item.defaultUserMessage);
      const control = this.form.get(parameter);
      if (control && parameter !== 'active') {
        this.serverErrors[parameter] = message;
        control.setErrors({ ...(control.errors ?? {}), server: true });
        control.markAsTouched();
      } else {
        general.push(message);
      }
    });
    this.formMessage =
      general[0] ??
      (errors.length ? 'servicePayment.registration.errors.validation' : 'servicePayment.registration.errors.generic');
    this.cdr.markForCheck();
  }

  private messageFor(code: string, parameter: string, fallback?: string): string {
    if (SERVER_MESSAGES[code]) {
      return SERVER_MESSAGES[code];
    }
    if (
      parameter.endsWith('GlAccountId') &&
      parameter !== 'cashGlAccountId' &&
      GL_ACCOUNT_RULES.some((rule) => code.endsWith(rule))
    ) {
      return 'servicePayment.registration.errors.glAccount';
    }
    return fallback || 'servicePayment.registration.errors.generic';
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
    this.formMessage = 'servicePayment.registration.errors.uncertain';
  }
}
