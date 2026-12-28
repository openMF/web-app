/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

/** rxjs Imports */
import { finalize } from 'rxjs/operators';

/** Custom Imports */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoanRate, RATE_APPLIES_TO_LOAN, RATE_DECIMALS } from 'app/shared/loan/loan-rates/loan-rate';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ProductsService } from '../../products.service';

/**
 * Creates a loan rate, or edits the one resolved by the route.
 */
@Component({
  selector: 'mifosx-loan-rate-form',
  templateUrl: './loan-rate-form.component.html',
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanRateFormComponent {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private formBuilder = inject(FormBuilder);
  private productsService = inject(ProductsService);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);
  private cdr = inject(ChangeDetectorRef);

  /** Rate being edited; not set when a rate is created. */
  readonly loanRate: LoanRate | undefined = this.route.snapshot.data['loanRate'];
  /** Names of the other rates, to stop a duplicate. */
  private readonly takenNames = new Set<string>(
    (this.route.snapshot.data['loanRates'] ?? [])
      .filter((rate: LoanRate) => rate.id !== this.loanRate?.id)
      .map((rate: LoanRate) => this.normalize(rate.name))
  );
  readonly maxDecimals = RATE_DECIMALS;

  /** Whether a request is on its way, so a second click does not send another. */
  submitting = false;

  loanRateForm = this.formBuilder.group({
    name: [
      this.loanRate?.name ?? '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(250),
        (control: FormControl<string>) => this.uniqueName(control)
      ]
    ],
    percentage: [
      this.loanRate?.percentage ?? null,
      [
        Validators.required,
        Validators.min(0),
        // Eight digits before the decimal point is the most the server can store.
        Validators.pattern(/^-?\d{1,8}(\.\d{1,2})?$/)
      ]
    ],
    active: [this.loanRate?.active ?? true]
  });

  /**
   * Saves the rate and opens it.
   */
  submit(): void {
    if (this.loanRateForm.invalid || this.submitting) {
      return;
    }
    const { name, percentage, active } = this.loanRateForm.getRawValue();
    const payload = {
      name: name!.trim(),
      // Sent as a number: Fineract reads a text amount with the request locale.
      percentage: Number(percentage),
      active: !!active,
      locale: this.settingsService.language.code
    };
    this.submitting = true;
    const request = this.loanRate
      ? this.productsService.updateLoanRate(this.loanRate.id, payload)
      : this.productsService.createLoanRate({ ...payload, productApply: RATE_APPLIES_TO_LOAN });
    request
      .pipe(
        finalize(() => {
          this.submitting = false;
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response: { resourceId: number }) => {
        if (this.pendingApproval.handle(response, ['/products/loan-rates'])) {
          return;
        }
        this.router.navigate([
          '/products/loan-rates',
          response.resourceId
        ]);
      });
  }

  /** Fineract saves a second rate with the same name, and nobody could tell the two apart on a loan. */
  private uniqueName(control: FormControl<string>): ValidationErrors | null {
    return this.takenNames.has(this.normalize(control.value)) ? { duplicate: true } : null;
  }

  private normalize(name: string | null): string {
    return (name ?? '').trim().toLowerCase();
  }
}
