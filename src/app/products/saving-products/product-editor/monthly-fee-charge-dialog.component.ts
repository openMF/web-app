/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { finalize } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from 'app/products/products.service';
import { policyError, policyPermission, serverErrors } from './policy-workflow.component';
import { validMoney } from './product-policy.model';

/** Native enum IDs of the only charge shape the policy accepts (see eligibleFee). */
const SAVINGS = 2,
  SPECIFIED_DUE_DATE = 2,
  FLAT = 1;
interface ChargeOption {
  id: number;
  value: string;
}
interface ChargeCurrency {
  code: string;
  name: string;
  decimalPlaces: number;
}
export type FeeChargeResult =
  | { status: 'created'; chargeId: number }
  | { status: 'pending'; commandId: number | null }
  | { status: 'uncertain'; name: string };

/** Only an authoritative resource ID counts as created; maker-checker IDs belong to a rolled-back write. */
export function feeChargeResult(
  response: { resourceId?: unknown; commandId?: unknown; rollbackTransaction?: unknown } | null,
  name: string
): FeeChargeResult {
  const id = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : null);
  const chargeId = id(response?.resourceId);
  if (response?.rollbackTransaction === true || (!chargeId && id(response?.commandId)))
    return { status: 'pending', commandId: id(response?.commandId) };
  return chargeId ? { status: 'created', chargeId } : { status: 'uncertain', name };
}

@Component({
  selector: 'mifosx-monthly-fee-charge-dialog',
  templateUrl: './monthly-fee-charge-dialog.component.html',
  styleUrls: ['./product-editor.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatProgressBarModule
  ]
})
export class MonthlyFeeChargeDialogComponent {
  private ref = inject<MatDialogRef<MonthlyFeeChargeDialogComponent, FeeChargeResult>>(MatDialogRef);
  private products = inject(ProductsService);
  private auth = inject(AuthenticationService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  settings: {
    appliesTo: ChargeOption;
    time: ChargeOption;
    calculation: ChargeOption;
    currency: ChargeCurrency;
  } | null = null;
  loading = false;
  busy = false;
  unsupported = false;
  uncertain = false;
  /** The trimmed name of the last submitted charge, so an unknown outcome can be traced in the catalog. */
  private attempted = '';
  error = '';
  details: string[] = [];
  readonly form = inject(FormBuilder).nonNullable.group({
    name: [
      '',
      [
        Validators.required,
        Validators.maxLength(100),
        (control: AbstractControl) => (String(control.value).trim() ? null : { required: true })
      ]
    ],
    amount: [
      '',
      [
        Validators.required,
        // Positive, within the native template's currency digits and the 13 integer digits Fineract stores.
        (control: AbstractControl) =>
          !control.value ||
          (validMoney(control.value, this.settings?.currency.decimalPlaces ?? 0) && /[1-9]/.test(control.value))
            ? null
            : { amount: true }
      ]
    ]
  });
  constructor() {
    this.loadTemplate();
  }
  get digits() {
    return Math.min(this.settings?.currency.decimalPlaces ?? 0, 6);
  }
  loadTemplate() {
    if (this.loading) return;
    this.loading = true;
    this.error = '';
    this.details = [];
    this.products
      .getChargesTemplate()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (template) => {
          const option = (options: ChargeOption[] | undefined, id: number) =>
            options?.find((candidate) => candidate.id === id);
          const settings = {
            appliesTo: option(template?.chargeAppliesToOptions, SAVINGS),
            time: option(template?.savingsChargeTimeTypeOptions, SPECIFIED_DUE_DATE),
            calculation: option(template?.savingsChargeCalculationTypeOptions, FLAT),
            currency: (template?.currencyOptions as ChargeCurrency[] | undefined)?.find((c) => c.code === 'MXN')
          };
          // Never substitute another charge type: without this exact combination nothing can be created.
          this.unsupported =
            Object.values(settings).some((value) => !value) || !Number.isInteger(settings.currency?.decimalPlaces);
          this.settings = this.unsupported ? null : (settings as MonthlyFeeChargeDialogComponent['settings']);
          this.form.controls.amount.updateValueAndValidity();
        },
        error: (error) => {
          this.error = policyError(error);
          this.details = serverErrors(error);
        }
      });
  }
  submit() {
    this.form.markAllAsTouched();
    if (
      this.busy ||
      this.uncertain ||
      !this.settings ||
      this.form.invalid ||
      !policyPermission(this.auth, 'CREATE_CHARGE')
    )
      return;
    this.busy = true;
    this.ref.disableClose = true;
    this.error = '';
    this.details = [];
    const { name, amount } = this.form.getRawValue();
    this.attempted = name.trim();
    this.products
      .createCharge({
        name: this.attempted,
        currencyCode: this.settings.currency.code,
        amount,
        chargeAppliesTo: SAVINGS,
        chargeTimeType: SPECIFIED_DUE_DATE,
        chargeCalculationType: FLAT,
        active: true,
        penalty: false,
        // Fineract parses string amounts with this locale; the validated amount always uses a dot decimal.
        locale: 'en'
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.busy = false;
          this.ref.disableClose = this.uncertain;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (response) => this.ref.close(feeChargeResult(response, this.attempted)),
        error: (error) => this.failed(error)
      });
  }
  cancel() {
    if (this.busy) return;
    this.ref.close(this.uncertain ? { status: 'uncertain', name: this.attempted } : undefined);
  }
  private failed(error: unknown) {
    this.details = serverErrors(error);
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    const body = error instanceof HttpErrorResponse ? error.error : null;
    const codes = [
      body?.userMessageGlobalisationCode,
      ...(Array.isArray(body?.errors)
        ? body.errors.map((e: { userMessageGlobalisationCode?: string }) => e?.userMessageGlobalisationCode)
        : [])
    ];
    if (codes.includes('error.msg.charge.duplicate.name')) {
      this.error = 'SavingsEditor.FeeDuplicateName';
      this.form.controls.name.setErrors({ duplicate: true });
      return;
    }
    // A lost or unreadable response, or a server failure, leaves the outcome unknown: never resend automatically.
    this.uncertain = status === 0 || status === 408 || (status >= 200 && status < 300) || status >= 500;
    this.error = this.uncertain
      ? 'SavingsEditor.FeeCreationUnknown'
      : status === 401 || status === 403
        ? 'SavingsEditor.Denied'
        : 'SavingsEditor.FeeCreationFailed';
  }
}
