/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { maxNumberValueValidator } from 'app/shared/validators/max-number-value.validator';
import { minNumberValueValidator } from 'app/shared/validators/min-number-value.validator';
import { ValidateOnFocusDirective } from '../../../directives/validate-on-focus.directive';
import { GlAccountSelectorComponent } from '../../../shared/accounting/gl-account-selector/gl-account-selector.component';
import { MatCheckbox } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  DOWN_PAYMENT_CHARGE_CALCULATION_TYPE_IDS,
  DOWN_PAYMENT_CHARGE_TIME_TYPE_ID,
  isDownPaymentPercentageCharge
} from 'app/products/charges/models/charge.model';
import {
  addChargeAmortization,
  CHARGE_AMORTIZATION_GROUP,
  chargeAmortizationPayload,
  ChargeAmortizationFormGroup
} from 'app/products/charges/models/charge-amortization';
import { ChargeAmortizationFieldsComponent } from '../charge-amortization-fields/charge-amortization-fields.component';
import {
  addWithdrawalFeeRules,
  chargedPaymentType,
  ChargePaymentType,
  WITHDRAWAL_FEE_RULES_GROUP,
  WithdrawalFeeRulesFormGroup,
  withdrawalFeeRulesPayload
} from 'app/products/charges/models/withdrawal-fee-rules';
import { WithdrawalFeeRulesFieldsComponent } from '../withdrawal-fee-rules-fields/withdrawal-fee-rules-fields.component';
import { repeatUnitLabel } from '../charge-presentation';

/**
 * Edit Charge component.
 */
@Component({
  selector: 'mifosx-edit-charge',
  templateUrl: './edit-charge.component.html',
  styleUrls: ['./edit-charge.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    ValidateOnFocusDirective,
    GlAccountSelectorComponent,
    ChargeAmortizationFieldsComponent,
    WithdrawalFeeRulesFieldsComponent,
    MatCheckbox
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditChargeComponent implements OnInit {
  private productsService = inject(ProductsService);
  private formBuilder = inject(UntypedFormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);

  /** Selected Data. */
  chargeData: any;
  /** Minimum due date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum due date allowed. */
  maxDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
  /** Repeat every label. */
  repeatEveryLabel = '';
  /** Charge form. */
  chargeForm: UntypedFormGroup;
  /** Select Income. */
  selectedIncome: any;
  /** Select Time Type. */
  selectedTime: any;
  /** Select Currency Type. */
  selectedCurrency: any;
  /** Select Calculation Type. */
  selectedCalculation: any;
  /** Charge Time Type options. */
  chargeTimeTypeOptions: any;
  /** Charge Calculation Type options. */
  chargeCalculationTypeOptions: any;
  /** Show Penalty. */
  showPenalty = true;
  /** Add Fee Frequency. */
  addFeeFrequency = true;
  /** Show GL Accounts. */
  showGLAccount = false;
  /** Charge Payment Mode. */
  chargePaymentMode = false;
  /** Show Fee Options. */
  showFeeOptions = false;

  /**
   * Retrieves the charge data from `resolve`.
   * @param {ProductsService} productsService Products Service.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.route.data.subscribe((data: { chargesTemplate: any }) => {
      this.chargeData = data.chargesTemplate;
    });
  }

  ngOnInit() {
    this.editChargeForm();
  }

  /**
   * Edit Charge form.
   */
  editChargeForm() {
    this.showFeeOptions = this.chargeData.feeInterval && this.chargeData.feeInterval > 0;

    this.chargeForm = this.formBuilder.group({
      name: [
        this.chargeData.name,
        Validators.required
      ],
      chargeAppliesTo: [
        { value: this.chargeData.chargeAppliesTo.id, disabled: true },
        Validators.required
      ],
      currencyCode: [
        this.chargeData.currency.code,
        Validators.required
      ],
      amount: [
        this.chargeData.amount,
        [
          Validators.required,
          Validators.pattern('^\\s*(?=.*[1-9])\\d*(?:\\.\\d+)?\\s*$')
        ]
      ],
      active: [this.chargeData.active],
      penalty: [this.chargeData.penalty],
      minCap: [
        this.chargeData.minCap || null,
        [maxNumberValueValidator('maxCap')]
      ],
      maxCap: [
        this.chargeData.maxCap || null,
        [minNumberValueValidator('minCap')]
      ],
      chargeTimeType: [
        this.chargeData.chargeTimeType.id,
        Validators.required
      ],
      chargeCalculationType: [
        this.chargeData.chargeCalculationType.id,
        Validators.required
      ]
    });
    switch (this.chargeData.chargeAppliesTo.value) {
      case 'Loan': {
        this.chargeTimeTypeOptions = this.chargeData.loanChargeTimeTypeOptions;
        this.chargeCalculationTypeOptions = this.chargeData.loanChargeCalculationTypeOptions;
        this.addFeeFrequency = true;
        this.chargePaymentMode = true;
        this.chargeForm.addControl(
          'chargePaymentMode',
          this.formBuilder.control(this.chargeData.chargePaymentMode.id, Validators.required)
        );
        if (this.showFeeOptions) {
          this.getFeeFrequency(this.showFeeOptions);
          this.chargeForm.patchValue({
            feeInterval: this.chargeData.feeInterval,
            feeFrequency: this.chargeData.feeFrequency.id
          });
        }
        this.applyDownPaymentRules(this.chargeData.chargeTimeType.id);
        this.chargeForm.get('chargeTimeType').valueChanges.subscribe((chargeTimeType: number) => {
          this.applyDownPaymentRules(chargeTimeType);
        });
        break;
      }
      case 'Savings': {
        this.chargeTimeTypeOptions = this.chargeData.savingsChargeTimeTypeOptions;
        this.chargeCalculationTypeOptions = this.chargeData.savingsChargeCalculationTypeOptions;
        this.addFeeFrequency = false;
        this.applySavingsFeeRules(
          this.chargeData.chargeTimeType.id,
          this.chargeData.feeOnMonthDay,
          this.chargeData.feeInterval
        );
        this.chargeForm
          .get('chargeTimeType')
          .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((chargeTimeType: number) => {
            this.applySavingsFeeRules(chargeTimeType);
          });
        break;
      }
      case 'Shares': {
        this.chargeTimeTypeOptions = this.chargeData.shareChargeTimeTypeOptions;
        this.chargeCalculationTypeOptions = this.chargeData.shareChargeCalculationTypeOptions;
        this.addFeeFrequency = false;
        this.showGLAccount = false;
        this.showPenalty = false;
        break;
      }
      case 'Working Capital Loan': {
        this.chargeTimeTypeOptions = this.chargeData.chargeTimeTypeOptions.filter((chargeTimeType: any) => {
          return [2].includes(chargeTimeType.id); // Only Specific Due Date
        });
        this.chargeCalculationTypeOptions = this.chargeData.chargeCalculationTypeOptions;
        this.addFeeFrequency = false;
        this.chargePaymentMode = true;
        this.chargeForm.addControl(
          'chargePaymentMode',
          this.formBuilder.control(this.chargeData.chargePaymentMode.id, Validators.required)
        );
        this.showGLAccount = false;
        this.showPenalty = true;
        break;
      }
      default: {
        this.chargeCalculationTypeOptions = this.chargeData.clientChargeCalculationTypeOptions;
        this.chargeTimeTypeOptions = this.chargeData.clientChargeTimeTypeOptions;
        this.showGLAccount = true;
        this.addFeeFrequency = false;
        this.chargeForm.addControl(
          'incomeAccountId',
          this.formBuilder.control(this.chargeData.incomeOrLiabilityAccount?.id, Validators.required)
        );
        break;
      }
    }
    if (this.chargeData.taxGroup) {
      this.chargeForm.addControl(
        'taxGroupId',
        this.formBuilder.control({ value: this.chargeData.taxGroup.id, disabled: true })
      );
    } else {
      this.chargeForm.addControl('taxGroupId', this.formBuilder.control(''));
    }
    addChargeAmortization(this.chargeForm, this.chargeData, this.destroyRef, this.chargeData);
    addWithdrawalFeeRules(this.chargeForm, this.destroyRef, this.chargeData);
  }

  /** Charge calculation types allowed for the selected charge time type. */
  get availableChargeCalculationTypes(): any[] {
    if (this.chargeForm.get('chargeTimeType').value !== DOWN_PAYMENT_CHARGE_TIME_TYPE_ID) {
      return this.chargeCalculationTypeOptions;
    }
    return this.chargeCalculationTypeOptions.filter((calculationType: any) =>
      DOWN_PAYMENT_CHARGE_CALCULATION_TYPE_IDS.includes(calculationType.id)
    );
  }

  get showDownPaymentPercentageHint(): boolean {
    return isDownPaymentPercentageCharge(
      this.chargeForm.get('chargeTimeType').value,
      this.chargeForm.get('chargeCalculationType').value
    );
  }

  /** Free withdrawals and payment type rules, while the charge is a savings withdrawal fee. */
  get withdrawalFeeRulesForm(): WithdrawalFeeRulesFormGroup | null {
    const group = this.chargeForm.get(WITHDRAWAL_FEE_RULES_GROUP) as WithdrawalFeeRulesFormGroup | null;
    return group?.enabled ? group : null;
  }

  get savedPaymentType(): ChargePaymentType | null {
    return chargedPaymentType(this.chargeData);
  }

  /** Amortization settings, while the charge can be amortized and the server supports it. */
  get amortizationForm(): ChargeAmortizationFormGroup | null {
    const group = this.chargeForm.get(CHARGE_AMORTIZATION_GROUP) as ChargeAmortizationFormGroup | null;
    return group?.enabled ? group : null;
  }

  /** A down payment fee cannot be a penalty and supports only Flat and % Amount. */
  private applyDownPaymentRules(chargeTimeType: number) {
    const penalty = this.chargeForm.get('penalty');
    if (chargeTimeType === DOWN_PAYMENT_CHARGE_TIME_TYPE_ID) {
      penalty.setValue(false);
      penalty.disable();
      const chargeCalculationType = this.chargeForm.get('chargeCalculationType');
      if (!DOWN_PAYMENT_CHARGE_CALCULATION_TYPE_IDS.includes(chargeCalculationType.value)) {
        chargeCalculationType.reset();
      }
    } else {
      penalty.enable();
    }
  }

  /** Parses Fineract's `[month, day]` or `--MM-DD` due day into a Date for the datepicker. */
  private parseFeeOnMonthDay(value: any): Date | '' {
    if (!value) {
      return '';
    }
    if (value instanceof Date) {
      return value;
    }
    if (Array.isArray(value) && value.length >= 2) {
      return new Date(2000, Number(value[0]) - 1, Number(value[1]));
    }
    if (typeof value === 'string') {
      const isoMatch = /^--(\d{2})-(\d{2})$/.exec(value);
      if (isoMatch) {
        return new Date(2000, Number(isoMatch[1]) - 1, Number(isoMatch[2]));
      }
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? '' : parsed;
    }
    return '';
  }

  /** Adds or removes due day and interval controls for Annual (6), Monthly (7), and Weekly (11) savings fees. */
  private applySavingsFeeRules(chargeTimeType: number, feeOnMonthDay?: any, feeInterval?: any) {
    this.chargeForm.removeControl('feeOnMonthDay');
    this.chargeForm.removeControl('feeInterval');
    switch (chargeTimeType) {
      case 6: // Annual Fee
        this.chargeForm.addControl(
          'feeOnMonthDay',
          this.formBuilder.control(this.parseFeeOnMonthDay(feeOnMonthDay), Validators.required)
        );
        break;
      case 7: // Monthly Fee
        this.chargeForm.addControl(
          'feeOnMonthDay',
          this.formBuilder.control(this.parseFeeOnMonthDay(feeOnMonthDay), Validators.required)
        );
        this.chargeForm.addControl(
          'feeInterval',
          this.formBuilder.control(feeInterval ?? '', [
            Validators.required,
            Validators.min(1),
            Validators.max(12),
            Validators.pattern('^[1-9]\\d*$')
          ])
        );
        this.repeatEveryLabel = repeatUnitLabel({
          ...this.chargeData,
          feeFrequency: undefined,
          chargeTimeType: { id: chargeTimeType, code: '', value: '' }
        });
        break;
      case 11: // Weekly Fee
        this.chargeForm.addControl(
          'feeInterval',
          this.formBuilder.control(feeInterval ?? '', [
            Validators.required,
            Validators.pattern('^[1-9]\\d*$')
          ])
        );
        this.repeatEveryLabel = repeatUnitLabel({
          ...this.chargeData,
          feeFrequency: undefined,
          chargeTimeType: { id: chargeTimeType, code: '', value: '' }
        });
        break;
    }
  }

  /**
   * Get Add Fee Frequency value.
   */
  getFeeFrequency(isChecked: boolean) {
    this.showFeeOptions = isChecked;
    if (isChecked) {
      this.chargeForm.addControl('feeInterval', this.formBuilder.control('', Validators.required));
      this.chargeForm.addControl('feeFrequency', this.formBuilder.control('', Validators.required));
    } else {
      this.chargeForm.removeControl('feeInterval');
      this.chargeForm.removeControl('feeFrequency');
    }
  }

  /**
   * Submits Edit Charge form.
   */
  submit() {
    const charges = {
      ...this.chargeForm.getRawValue(),
      ...chargeAmortizationPayload(this.chargeForm),
      ...withdrawalFeeRulesPayload(this.chargeForm, this.chargeData)
    };
    delete charges[CHARGE_AMORTIZATION_GROUP];
    delete charges[WITHDRAWAL_FEE_RULES_GROUP];
    charges.locale = this.settingsService.language.code;
    if (this.chargeForm.contains('feeOnMonthDay')) {
      if (charges.feeOnMonthDay) {
        const monthDayFormat = 'dd MMM';
        charges.feeOnMonthDay = this.dateUtils.formatMonthDay(
          charges.feeOnMonthDay,
          monthDayFormat,
          this.settingsService.dateFormat
        );
        charges.monthDayFormat = monthDayFormat;
      } else {
        delete charges.feeOnMonthDay;
      }
    }
    if (charges.taxGroupId === '' || charges.taxGroupId === null || charges.taxGroupId === undefined) {
      delete charges.taxGroupId;
    }
    if (!charges.minCap) {
      delete charges.minCap;
    }
    if (!charges.maxCap) {
      delete charges.maxCap;
    }
    this.productsService.updateCharge(this.chargeData.id.toString(), charges).subscribe((response: any) => {
      this.router.navigate(['../'], { relativeTo: this.route });
    });
  }
}
