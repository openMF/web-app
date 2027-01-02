/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  UntypedFormGroup,
  UntypedFormBuilder,
  Validators,
  UntypedFormControl,
  ReactiveFormsModule
} from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** rxjs Imports */
import { EMPTY } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';

/** Custom Services */
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PositiveNumberDirective } from 'app/directives/positive-number.directive';
import { greaterThanZeroValidator } from 'app/shared/validators/working-capital-pricing.validator';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Add Recurring Deposits Charge component.
 * Recurring deposits endpoint is not supported so using Savings endpoint.
 */
@Component({
  selector: 'mifosx-add-charge-recurring-deposits-account',
  templateUrl: './add-charge-recurring-deposits-account.component.html',
  styleUrls: ['./add-charge-recurring-deposits-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    PositiveNumberDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AddChargeRecurringDepositsAccountComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private savingsService = inject(SavingsService);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private pendingApproval = inject(PendingApprovalService);

  /** Minimum Due Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Due Date allowed. */
  maxDate = new Date();
  /** Add Recurring Deposits Charge form. */
  recurringDepositsChargeForm: UntypedFormGroup;
  /** True while the charge is being added, so a second click can't add it again. */
  isSubmitting = false;
  /** savings charge options. */
  savingsChargeOptions: any;
  /** savings Id of the savings account. */
  recurringDepositAccountId: string;
  /** Details of the selected charge; null until they have loaded. */
  chargeDetails: any;

  /**
   * Retrieves charge template data from `resolve`
   * @param {FormBuilder} formBuilder Form Builder
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {Dates} dateUtils Date Utils
   * @param {SavingsService} savingsService Savings Service
   */
  constructor() {
    this.route.data.subscribe((data: { recurringDepositsAccountActionData: any }) => {
      this.savingsChargeOptions = data.recurringDepositsAccountActionData.chargeOptions;
    });
    this.recurringDepositAccountId = this.route.parent.snapshot.params['recurringDepositAccountId'];
  }

  /**
   * Creates the Recurring Deposits Charge form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.maxFutureDate;
    this.createRecurringDepositsChargeForm();
    this.buildDependencies();
  }

  buildDependencies() {
    this.recurringDepositsChargeForm.controls.chargeId.valueChanges
      .pipe(
        // The previous charge's details must not be shown or sent with this one.
        tap(() => {
          this.chargeDetails = null;
          this.changeDetectorRef.markForCheck();
        }),
        switchMap((chargeId) => this.savingsService.getChargeTemplate(chargeId).pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((data: any) => {
        this.chargeDetails = data;
        if (data.chargeTimeType.value === 'Withdrawal Fee' || data.chargeTimeType.value === 'Saving No Activity Fee') {
          this.chargeDetails.dueDateNotRequired = true;
        }
        if (data.chargeTimeType.value === 'Annual Fee' || data.chargeTimeType.value === 'Monthly Fee') {
          this.chargeDetails.chargeTimeTypeAnnualOrMonth = true;
        }
        if (!this.chargeDetails.dueDateNotRequired && !this.chargeDetails.chargeTimeTypeAnnualOrMonth) {
          this.recurringDepositsChargeForm.addControl('dueDate', new UntypedFormControl('', Validators.required));
        } else {
          this.recurringDepositsChargeForm.removeControl('dueDate');
        }
        if (!this.chargeDetails.dueDateNotRequired && this.chargeDetails.chargeTimeTypeAnnualOrMonth) {
          this.recurringDepositsChargeForm.addControl('feeOnMonthDay', new UntypedFormControl('', Validators.required));
        } else {
          this.recurringDepositsChargeForm.removeControl('feeOnMonthDay');
        }
        if (data.chargeTimeType.value === 'Monthly Fee') {
          this.recurringDepositsChargeForm.setControl(
            'feeInterval',
            new UntypedFormControl(data.feeInterval, [
              Validators.required,
              Validators.min(1),
              Validators.max(12),
              Validators.pattern('^[1-9]\\d*$')
            ])
          );
        } else {
          this.recurringDepositsChargeForm.removeControl('feeInterval');
        }
        this.recurringDepositsChargeForm.patchValue({
          amount: data.amount,
          chargeCalculationType: data.chargeCalculationType.id,
          chargeTimeType: data.chargeTimeType.id
        });
        // The fields below the charge are drawn from this answer.
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Creates the Recurring Deposits Charge form.
   */
  createRecurringDepositsChargeForm() {
    this.recurringDepositsChargeForm = this.formBuilder.group({
      chargeId: [
        '',
        Validators.required
      ],
      amount: [
        '',
        [
          Validators.required,
          greaterThanZeroValidator()
        ]
      ],
      chargeCalculationType: [{ value: '', disabled: true }],
      chargeTimeType: [{ value: '', disabled: true }]
    });
  }

  /**
   * Submits savings charge.
   */
  submit() {
    // The fields to send depend on the selected charge's details, so wait until they have loaded.
    if (this.isSubmitting || !this.chargeDetails) {
      return;
    }
    const savingsCharge = { ...this.recurringDepositsChargeForm.value };
    savingsCharge.locale = this.settingsService.language.code;
    if (!savingsCharge.feeInterval) {
      savingsCharge.feeInterval = this.chargeDetails.feeInterval;
    }
    if (this.chargeDetails.dueDateNotRequired !== true) {
      if (this.chargeDetails.chargeTimeTypeAnnualOrMonth) {
        const monthDayFormat = 'MMMM-dd'; // TODO: Update once language and date settings are setup
        savingsCharge.monthDayFormat = monthDayFormat;
        if (savingsCharge.feeOnMonthDay) {
          const prevDate = this.recurringDepositsChargeForm.value.feeOnMonthDay;
          savingsCharge.feeOnMonthDay = this.dateUtils.formatDate(prevDate, monthDayFormat);
        }
      } else {
        const dateFormat = this.settingsService.dateFormat;
        savingsCharge.dateFormat = dateFormat;
        if (savingsCharge.dueDate) {
          const prevDate = this.recurringDepositsChargeForm.value.dueDate;
          savingsCharge.dueDate = this.dateUtils.formatDate(prevDate, dateFormat);
        }
      }
    }
    // Set only once the request is built, so a failure while building it leaves Submit usable.
    this.isSubmitting = true;
    this.savingsService.createSavingsCharge(this.recurringDepositAccountId, 'charges', savingsCharge).subscribe({
      next: (response: any) => {
        this.pendingApproval.handle(response);
        this.router.navigate(['../../'], { relativeTo: this.route });
      },
      error: () => {
        this.isSubmitting = false;
        this.changeDetectorRef.markForCheck();
      }
    });
  }
}
