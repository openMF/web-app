/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnChanges,
  OnInit,
  Input,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, FormControl, ReactiveFormsModule } from '@angular/forms';
import { SettingsService } from 'app/settings/settings.service';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDivider } from '@angular/material/divider';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  lienLimitToClear,
  overdraftWithinLienLimitValidator,
  syncLienControls
} from 'app/shared/validators/lien-limit.validator';

/**
 * Savings Account Terms Step
 */
@Component({
  selector: 'mifosx-savings-account-terms-step',
  templateUrl: './savings-account-terms-step.component.html',
  styleUrls: ['./savings-account-terms-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatTooltip,
    MatDivider,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsAccountTermsStepComponent implements OnChanges, OnInit {
  private formBuilder = inject(FormBuilder);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  private static readonly OVERDRAFT_CONTROL_NAMES = [
    'minOverdraftForInterestCalculation',
    'nominalAnnualInterestRateOverdraft',
    'overdraftLimit'
  ] as const;

  /** Tracks whether the initial product template emission in edit mode has been handled. */
  private hasSkippedInitialProductPatch = false;

  /** Savings Account and Product Template */
  @Input() savingsAccountProductTemplate: any;
  /** Savings Account Template */
  @Input() savingsAccountTemplate: any;

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Savings Account Terms Form */
  savingsAccountTermsForm: FormGroup;
  /** Lockin Period Frequency Type Data */
  lockinPeriodFrequencyTypeData: any;
  /** Interest Compounding Period Type Data */
  interestCompoundingPeriodTypeData: any;
  /** Interest Posting Period Type Data */
  interestPostingPeriodTypeData: any;
  /** Interest Calculation Type Data */
  interestCalculationTypeData: any;
  /** Interest Calculation Days in Year Data */
  interestCalculationDaysInYearTypeData: any;

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.createSavingsAccountTermsForm();
    this.buildDependencies();
  }

  ngOnChanges() {
    if (!this.savingsAccountProductTemplate) {
      return;
    }

    this.setOptions();

    if (this.savingsAccountTemplate && !this.hasSkippedInitialProductPatch) {
      this.hasSkippedInitialProductPatch = true;
      const matchesSavedProduct =
        this.savingsAccountProductTemplate.savingsProductId === undefined ||
        this.savingsAccountProductTemplate.savingsProductId === this.savingsAccountTemplate.savingsProductId;
      if (matchesSavedProduct) {
        // In edit mode, preserve the existing account's saved terms on initial load instead of
        // overwriting them with product template defaults.
        this.savingsAccountTermsForm.patchValue({
          currencyCode: this.savingsAccountProductTemplate.currency?.code,
          decimal: this.savingsAccountProductTemplate.currency?.decimalPlaces,
          minBalanceForInterestCalculation: this.savingsAccountProductTemplate.minBalanceForInterestCalculation
        });
        this.changeDetectorRef.markForCheck();
        return;
      }
    }

    const allowOverdraft = Boolean(this.savingsAccountProductTemplate.allowOverdraft);
    this.setOverdraftControls(allowOverdraft);

    this.savingsAccountTermsForm.patchValue({
      currencyCode: this.savingsAccountProductTemplate.currency?.code,
      decimal: this.savingsAccountProductTemplate.currency?.decimalPlaces,
      minBalanceForInterestCalculation: this.savingsAccountProductTemplate.minBalanceForInterestCalculation,
      nominalAnnualInterestRate: this.savingsAccountProductTemplate.nominalAnnualInterestRate,
      interestCompoundingPeriodType: this.savingsAccountProductTemplate.interestCompoundingPeriodType?.id,
      interestPostingPeriodType: this.savingsAccountProductTemplate.interestPostingPeriodType?.id,
      interestCalculationType: this.savingsAccountProductTemplate.interestCalculationType?.id,
      interestCalculationDaysInYearType: this.savingsAccountProductTemplate.interestCalculationDaysInYearType?.id,
      minRequiredOpeningBalance: this.savingsAccountProductTemplate.minRequiredOpeningBalance ?? '',
      lockinPeriodFrequency: this.savingsAccountProductTemplate.lockinPeriodFrequency ?? '',
      lockinPeriodFrequencyType: this.savingsAccountProductTemplate.lockinPeriodFrequencyType?.id ?? '',
      allowOverdraft,
      overdraftLimit: this.savingsAccountProductTemplate.overdraftLimit ?? '',
      minOverdraftForInterestCalculation: this.savingsAccountProductTemplate.minOverdraftForInterestCalculation ?? '',
      nominalAnnualInterestRateOverdraft: this.savingsAccountProductTemplate.nominalAnnualInterestRateOverdraft ?? '',
      lienAllowed: Boolean(this.savingsAccountProductTemplate.lienAllowed),
      maxAllowedLienLimit: this.savingsAccountProductTemplate.maxAllowedLienLimit ?? '',
      enforceMinRequiredBalance: Boolean(this.savingsAccountProductTemplate.enforceMinRequiredBalance),
      minRequiredBalance: this.savingsAccountProductTemplate.minRequiredBalance ?? '',
      withdrawalFeeForTransfers: Boolean(this.savingsAccountProductTemplate.withdrawalFeeForTransfers)
    });
    this.changeDetectorRef.markForCheck();
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    if (this.savingsAccountTemplate) {
      const allowOverdraft = Boolean(this.savingsAccountTemplate.allowOverdraft);
      this.setOverdraftControls(allowOverdraft);

      this.savingsAccountTermsForm.patchValue({
        nominalAnnualInterestRate: this.savingsAccountTemplate.nominalAnnualInterestRate,
        interestCompoundingPeriodType: this.savingsAccountTemplate.interestCompoundingPeriodType?.id,
        interestPostingPeriodType: this.savingsAccountTemplate.interestPostingPeriodType?.id,
        interestCalculationType: this.savingsAccountTemplate.interestCalculationType?.id,
        interestCalculationDaysInYearType: this.savingsAccountTemplate.interestCalculationDaysInYearType?.id,
        minRequiredOpeningBalance: this.savingsAccountTemplate.minRequiredOpeningBalance,
        withdrawalFeeForTransfers: this.savingsAccountTemplate.withdrawalFeeForTransfers,
        lockinPeriodFrequency: this.savingsAccountTemplate.lockinPeriodFrequency,
        lockinPeriodFrequencyType: this.savingsAccountTemplate.lockinPeriodFrequencyType?.id,
        allowOverdraft,
        minOverdraftForInterestCalculation: this.savingsAccountTemplate.minOverdraftForInterestCalculation,
        nominalAnnualInterestRateOverdraft: this.savingsAccountTemplate.nominalAnnualInterestRateOverdraft,
        overdraftLimit: this.savingsAccountTemplate.overdraftLimit,
        lienAllowed: Boolean(this.savingsAccountTemplate.lienAllowed),
        maxAllowedLienLimit: this.savingsAccountTemplate.maxAllowedLienLimit,
        enforceMinRequiredBalance: this.savingsAccountTemplate.enforceMinRequiredBalance,
        minRequiredBalance: this.savingsAccountTemplate.minRequiredBalance
      });
      this.changeDetectorRef.markForCheck();
    }
  }

  /**
   * Creates savings account terms form.
   */
  createSavingsAccountTermsForm() {
    this.savingsAccountTermsForm = this.formBuilder.group({
      currencyCode: [{ value: '', disabled: true }],
      decimal: [{ value: '', disabled: true }],
      nominalAnnualInterestRate: [
        '',
        [
          Validators.required,
          Validators.min(0)
        ]
      ],
      interestCompoundingPeriodType: [
        '',
        Validators.required
      ],
      interestPostingPeriodType: [
        '',
        Validators.required
      ],
      interestCalculationType: [
        '',
        Validators.required
      ],
      interestCalculationDaysInYearType: [
        '',
        Validators.required
      ],
      minRequiredOpeningBalance: [
        '',
        Validators.min(0)
      ],
      withdrawalFeeForTransfers: [false],
      lockinPeriodFrequency: [
        '',
        Validators.min(0)
      ],
      lockinPeriodFrequencyType: [''],
      allowOverdraft: [false],
      lienAllowed: [false],
      enforceMinRequiredBalance: [false],
      minRequiredBalance: [
        '',
        Validators.min(0)
      ],
      minBalanceForInterestCalculation: [{ value: '', disabled: true }]
    });
  }

  /**
   * Sets all select dropdown options.
   */
  setOptions() {
    this.lockinPeriodFrequencyTypeData = this.savingsAccountProductTemplate.lockinPeriodFrequencyTypeOptions;
    this.interestCompoundingPeriodTypeData = this.savingsAccountProductTemplate.interestCompoundingPeriodTypeOptions;
    this.interestPostingPeriodTypeData = this.savingsAccountProductTemplate.interestPostingPeriodTypeOptions;
    this.interestCalculationTypeData = this.savingsAccountProductTemplate.interestCalculationTypeOptions;
    this.interestCalculationDaysInYearTypeData =
      this.savingsAccountProductTemplate.interestCalculationDaysInYearTypeOptions;
  }

  /**
   * Ensures overdraft form controls exist when overdraft is enabled and removes them otherwise.
   */
  private setOverdraftControls(allowOverdraft: boolean): void {
    for (const controlName of SavingsAccountTermsStepComponent.OVERDRAFT_CONTROL_NAMES) {
      if (allowOverdraft) {
        if (!this.savingsAccountTermsForm.contains(controlName)) {
          const validators = controlName === 'overdraftLimit' ? [
                  Validators.min(0),
                  overdraftWithinLienLimitValidator
                ] : [Validators.min(0)];
          this.savingsAccountTermsForm.addControl(controlName, new FormControl('', validators));
          this.savingsAccountTermsForm.get(controlName).updateValueAndValidity({ emitEvent: false });
        }
      } else if (this.savingsAccountTermsForm.contains(controlName)) {
        this.savingsAccountTermsForm.removeControl(controlName);
      }
    }
  }

  /**
   * Subscribes to value changes and sets new form controls accordingly.
   */
  buildDependencies() {
    const nominalInterestControl = this.savingsAccountTermsForm.get('nominalAnnualInterestRate');
    if (nominalInterestControl) {
      nominalInterestControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
        if (typeof value === 'number' && value < 0) {
          nominalInterestControl.setValue(0, { emitEvent: false });
        }
      });
    }
    this.savingsAccountTermsForm
      .get('allowOverdraft')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((allowOverdraft: any) => {
        this.setOverdraftControls(Boolean(allowOverdraft));
        this.changeDetectorRef.markForCheck();
      });
    this.savingsAccountTermsForm
      .get('lienAllowed')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        syncLienControls(this.savingsAccountTermsForm);
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Returns savings account terms form value.
   */
  get savingsAccountTerms() {
    const payload = this.savingsAccountTermsForm.getRawValue();
    delete payload.currencyCode;
    delete payload.decimal;
    delete payload.minBalanceForInterestCalculation; // Backend is not accepting minBalanceForInterestCalculation value
    return {
      ...payload,
      ...lienLimitToClear(
        payload,
        this.savingsAccountProductTemplate?.maxAllowedLienLimit,
        this.savingsAccountTemplate?.maxAllowedLienLimit
      )
    };
  }
}
