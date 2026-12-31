/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import {
  UntypedFormGroup,
  UntypedFormBuilder,
  UntypedFormControl,
  Validators,
  ReactiveFormsModule
} from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';

/** Custom Services */
import { ProductsService } from '../../products.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { minNumberValueValidator } from 'app/shared/validators/min-number-value.validator';
import { maxNumberValueValidator } from 'app/shared/validators/max-number-value.validator';
import { MatDivider } from '@angular/material/divider';
import { MatCheckbox } from '@angular/material/checkbox';
import { ValidateOnFocusDirective } from '../../../directives/validate-on-focus.directive';
import { GlAccountSelectorComponent } from '../../../shared/accounting/gl-account-selector/gl-account-selector.component';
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
  WITHDRAWAL_FEE_RULES_GROUP,
  WithdrawalFeeRulesFormGroup,
  withdrawalFeeRulesPayload
} from 'app/products/charges/models/withdrawal-fee-rules';
import { WithdrawalFeeRulesFieldsComponent } from '../withdrawal-fee-rules-fields/withdrawal-fee-rules-fields.component';

/**
 * Create charge component.
 */
@Component({
  selector: 'mifosx-create-charge',
  templateUrl: './create-charge.component.html',
  styleUrls: ['./create-charge.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDivider,
    MatCheckbox,
    ValidateOnFocusDirective,
    GlAccountSelectorComponent,
    ChargeAmortizationFieldsComponent,
    WithdrawalFeeRulesFieldsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateChargeComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private productsService = inject(ProductsService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);

  /** Charge form. */
  chargeForm: UntypedFormGroup;
  /** Charges template data. */
  chargesTemplateData: any;
  /** Charge time type data. */
  chargeTimeTypeData: any;
  /** Charge Payment Mode */
  chargePaymentModeData: any;
  /** Charge calculation type data. */
  chargeCalculationTypeData: any = '';
  /** Income and liability account data */
  incomeAndLiabilityAccountData: any;
  /** Minimum due date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum due date allowed. */
  maxDate = new Date(new Date().setFullYear(new Date().getFullYear() + 1));
  /** Repeat every label */
  repeatEveryLabel: string;
  /** Currency decimal places */
  currencyDecimalPlaces: number;

  /**
   * Retrieves the charges template data and income and liability account data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {ProductsService} productsService Products Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {Dates} dateUtils Date Utils to format date.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.route.data.subscribe((data: { chargesTemplate: any }) => {
      this.chargesTemplateData = data.chargesTemplate;
      this.chargePaymentModeData = this.chargesTemplateData.chargePaymetModeOptions;
      const incomeOptions = data.chargesTemplate.incomeOrLiabilityAccountOptions.incomeAccountOptions || [];
      const liabilityOptions = data.chargesTemplate.incomeOrLiabilityAccountOptions.liabilityAccountOptions || [];
      if (liabilityOptions.length > 0) {
        this.incomeAndLiabilityAccountData = incomeOptions.concat(liabilityOptions);
      } else {
        this.incomeAndLiabilityAccountData = incomeOptions;
      }
    });
  }

  /**
   * Creates and sets the charge form.
   */
  ngOnInit() {
    this.createChargeForm();
    this.setChargeForm();
    this.setConditionalControls();
    addChargeAmortization(this.chargeForm, this.chargesTemplateData, this.destroyRef);
    addWithdrawalFeeRules(this.chargeForm, this.destroyRef);
  }

  /**
   * Creates the charge form.
   */
  createChargeForm() {
    this.chargeForm = this.formBuilder.group({
      chargeAppliesTo: [
        '',
        Validators.required
      ],
      name: [
        '',
        Validators.required
      ],
      currencyCode: [
        '',
        Validators.required
      ],
      chargeTimeType: [
        '',
        Validators.required
      ],
      chargeCalculationType: [
        '',
        Validators.required
      ],
      amount: [
        '',
        [
          Validators.required,
          Validators.pattern('^\\s*(?=.*[1-9])\\d*(?:\\.\\d+)?\\s*$')
        ]
      ],
      active: [false],
      penalty: [false],
      taxGroupId: [null],
      minCap: [
        null,
        [maxNumberValueValidator('maxCap')]
      ],
      maxCap: [
        null,
        [minNumberValueValidator('minCap')]
      ]
    });
  }

  /**
   * Sets the charge calculation type and charge time type data
   */
  setChargeForm() {
    this.chargeForm.get('chargeAppliesTo').valueChanges.subscribe((chargeAppliesTo) => {
      switch (chargeAppliesTo) {
        case 1:
          this.chargeCalculationTypeData = this.chargesTemplateData.loanChargeCalculationTypeOptions;
          this.chargeTimeTypeData = this.chargesTemplateData.loanChargeTimeTypeOptions;
          break;
        case 2:
          this.chargeCalculationTypeData = this.chargesTemplateData.savingsChargeCalculationTypeOptions;
          this.chargeTimeTypeData = this.chargesTemplateData.savingsChargeTimeTypeOptions;
          break;
        case 3:
          this.chargeCalculationTypeData = this.chargesTemplateData.clientChargeCalculationTypeOptions;
          this.chargeTimeTypeData = this.chargesTemplateData.clientChargeTimeTypeOptions;
          break;
        case 4:
          this.chargeCalculationTypeData = this.chargesTemplateData.shareChargeCalculationTypeOptions;
          this.chargeTimeTypeData = this.chargesTemplateData.shareChargeTimeTypeOptions;
          break;
        case 5:
          this.chargeCalculationTypeData = this.chargesTemplateData.loanChargeCalculationTypeOptions;
          this.chargeTimeTypeData = this.chargesTemplateData.loanChargeTimeTypeOptions.filter((chargeTimeType: any) => {
            return [2].includes(chargeTimeType.id); // Only Specific Due Date
          });
          this.chargePaymentModeData = this.chargePaymentModeData.filter((chargePaymentMode: any) => {
            return chargePaymentMode.id === 0;
          });
          break;
      }
    });
  }

  /**
   * @returns {any} Filtered charge calculation type data.
   */
  filteredChargeCalculationType(): any {
    return this.chargeCalculationTypeData.filter((chargeCalculationType: any) => {
      if (
        this.chargeForm.get('chargeTimeType').value === 12 &&
        (chargeCalculationType.id === 3 || chargeCalculationType.id === 4)
      ) {
        return false;
      }
      if (this.chargeForm.get('chargeTimeType').value !== 12 && chargeCalculationType.id === 5) {
        return false;
      }
      if (
        this.chargeForm.get('chargeTimeType').value === DOWN_PAYMENT_CHARGE_TIME_TYPE_ID &&
        !DOWN_PAYMENT_CHARGE_CALCULATION_TYPE_IDS.includes(chargeCalculationType.id)
      ) {
        return false;
      }
      if (this.chargeForm.get('chargeAppliesTo').value === 2) {
        if (
          !(
            this.chargeForm.get('chargeTimeType').value === 5 ||
            this.chargeForm.get('chargeTimeType').value === 16 ||
            this.chargeForm.get('chargeTimeType').value === 17
          ) &&
          chargeCalculationType.id === 2
        ) {
          return false;
        }
      }
      if (this.chargeForm.get('chargeAppliesTo').value === 5) {
        // Flat for now
        return [1].includes(chargeCalculationType.id);
      }
      return true;
    });
  }

  get showDownPaymentPercentageHint(): boolean {
    return isDownPaymentPercentageCharge(
      this.chargeForm.controls.chargeTimeType.value,
      this.chargeForm.controls.chargeCalculationType.value
    );
  }

  /** Free withdrawals and payment type rules, while the charge is a savings withdrawal fee. */
  get withdrawalFeeRulesForm(): WithdrawalFeeRulesFormGroup | null {
    const group = this.chargeForm.get(WITHDRAWAL_FEE_RULES_GROUP) as WithdrawalFeeRulesFormGroup | null;
    return group?.enabled ? group : null;
  }

  /** Amortization settings, while the charge can be amortized and the server supports it. */
  get amortizationForm(): ChargeAmortizationFormGroup | null {
    const group = this.chargeForm.get(CHARGE_AMORTIZATION_GROUP) as ChargeAmortizationFormGroup | null;
    return group?.enabled ? group : null;
  }

  showMinMaxCap(): boolean {
    const chargeAppliesTo = this.chargeForm.controls.chargeAppliesTo.value;
    const chargeCalculationType = this.chargeForm.controls.chargeCalculationType.value;
    const chargeTimeType = this.chargeForm.controls.chargeTimeType.value;

    if (chargeAppliesTo === 1) {
      return (
        chargeCalculationType === 2 ||
        chargeCalculationType === 3 ||
        chargeCalculationType === 4 ||
        chargeCalculationType === 5
      );
    } else if (chargeAppliesTo === 2) {
      return (chargeTimeType === 16 || chargeTimeType === 5) && chargeCalculationType === 2;
    } else if (chargeAppliesTo === 4) {
      return (chargeTimeType === 14 || chargeTimeType === 15) && chargeCalculationType === 2;
    }
    return false;
  }

  /**
   * Sets the conditional controls of the user form
   */
  setConditionalControls() {
    this.chargeForm.get('chargeAppliesTo').valueChanges.subscribe((chargeAppliesTo) => {
      this.chargeForm.get('penalty').enable();
      switch (chargeAppliesTo) {
        case 1: // Loan
          this.chargeForm.addControl('chargePaymentMode', new UntypedFormControl('', Validators.required));
          this.chargeForm.removeControl('incomeAccountId');
          break;
        case 2: // Savings
          this.chargeForm.removeControl('chargePaymentMode');
          this.chargeForm.removeControl('incomeAccountId');
          break;
        case 3: // Client
          this.chargeForm.removeControl('chargePaymentMode');
          this.chargeForm.addControl('incomeAccountId', new UntypedFormControl(''));
          break;
        case 4: // Shares
          this.chargeForm.removeControl('chargePaymentMode');
          this.chargeForm.removeControl('incomeAccountId');
          this.chargeForm.get('penalty').setValue(false);
          break;
        case 5: // Working Capital Loans
          this.chargeForm.addControl('chargePaymentMode', new UntypedFormControl('', Validators.required));
          this.chargeForm.removeControl('incomeAccountId');
          break;
      }
      this.chargeForm.get('chargeCalculationType').reset();
      this.chargeForm.get('chargeTimeType').reset();
    });
    const overdueFee = 9;
    const penalty = this.chargeForm.get('penalty');
    let penaltyBeforeOverdue: boolean | undefined;
    this.chargeForm.get('chargeTimeType').valueChanges.subscribe((chargeTimeType) => {
      this.chargeForm.removeControl('feeFrequency');
      this.chargeForm.removeControl('feeInterval');
      this.chargeForm.removeControl('feeOnMonthDay');
      this.chargeForm.removeControl('addFeeFrequency');
      const isShares = this.chargeForm.get('chargeAppliesTo').value === 4;
      if (!isShares) {
        penalty.enable();
      }
      if (chargeTimeType !== overdueFee && penaltyBeforeOverdue !== undefined) {
        if (!isShares && chargeTimeType !== DOWN_PAYMENT_CHARGE_TIME_TYPE_ID) {
          penalty.setValue(penaltyBeforeOverdue);
        }
        penaltyBeforeOverdue = undefined;
      }
      switch (chargeTimeType) {
        case 6: // Annual Fee
          this.chargeForm.addControl('feeOnMonthDay', new UntypedFormControl('', Validators.required));
          break;
        case 7: // Monthly Fee
          this.chargeForm.addControl('feeOnMonthDay', new UntypedFormControl(''));
          this.chargeForm.addControl(
            'feeInterval',
            new UntypedFormControl('', [
              Validators.required,
              Validators.min(1),
              Validators.max(12),
              Validators.pattern('^[1-9]\\d*$')
            ])
          );
          this.repeatEveryLabel = 'Months';
          break;
        case overdueFee:
          penaltyBeforeOverdue ??= penalty.value;
          penalty.setValue(true);
          this.chargeForm.addControl('addFeeFrequency', new UntypedFormControl(false));
          this.chargeForm.get('addFeeFrequency').valueChanges.subscribe((addFeeFrequency) => {
            if (addFeeFrequency) {
              this.chargeForm.addControl('feeFrequency', new UntypedFormControl('', Validators.required));
              this.chargeForm.addControl(
                'feeInterval',
                new UntypedFormControl('', [
                  Validators.required,
                  Validators.pattern('^[1-9]\\d*$')
                ])
              );
            } else {
              this.chargeForm.removeControl('feeFrequency');
              this.chargeForm.removeControl('feeInterval');
            }
          });
          break;
        case 11: // Weekly Fee
          this.chargeForm.addControl(
            'feeInterval',
            new UntypedFormControl('', [
              Validators.required,
              Validators.pattern('^[1-9]\\d*$')
            ])
          );
          this.repeatEveryLabel = 'Weeks';
          break;
        case DOWN_PAYMENT_CHARGE_TIME_TYPE_ID:
          penalty.setValue(false);
          penalty.disable();
          if (!DOWN_PAYMENT_CHARGE_CALCULATION_TYPE_IDS.includes(this.chargeForm.get('chargeCalculationType').value)) {
            this.chargeForm.get('chargeCalculationType').reset();
          }
          break;
      }
    });
    this.chargeForm.get('currencyCode').valueChanges.subscribe((currencyCode) => {
      this.currencyDecimalPlaces = this.chargesTemplateData.currencyOptions.find(
        (currency: any) => currency.code === currencyCode
      ).decimalPlaces;
    });
  }

  /**
   * Submits the charge form and creates charge,
   * if successful redirects to charges.
   */
  submit() {
    const chargeFormData = { ...this.chargeForm.value };
    delete chargeFormData[CHARGE_AMORTIZATION_GROUP];
    delete chargeFormData[WITHDRAWAL_FEE_RULES_GROUP];
    const locale = this.settingsService.language.code;
    const prevFeeOnMonthDay: Date = this.chargeForm.value.feeOnMonthDay;
    const monthDayFormat = 'dd MMM';
    if (chargeFormData.feeOnMonthDay instanceof Date) {
      chargeFormData.feeOnMonthDay = this.dateUtils.formatDate(prevFeeOnMonthDay, monthDayFormat);
    }
    const data = {
      ...chargeFormData,
      ...chargeAmortizationPayload(this.chargeForm),
      ...withdrawalFeeRulesPayload(this.chargeForm),
      monthDayFormat,
      locale
    };
    delete data.addFeeFrequency;
    if (!data.taxGroupId) {
      delete data.taxGroupId;
    }
    if (!data.minCap) {
      delete data.minCap;
    }
    if (!data.maxCap) {
      delete data.maxCap;
    }
    this.productsService.createCharge(data).subscribe((response: any) => {
      this.router.navigate(['../'], { relativeTo: this.route });
    });
  }
}
