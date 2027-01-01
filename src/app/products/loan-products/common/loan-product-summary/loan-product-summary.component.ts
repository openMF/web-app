/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, OnChanges, OnInit, SimpleChanges, inject } from '@angular/core';
import { Breach, DelinquencyBucket, LoanProduct, NearBreach } from '../../models/loan-product.model';
import {
  AccountingMapping,
  Charge,
  CodeValue,
  ChargeOffReasonToExpenseAccountMapping,
  ChargeToIncomeAccountMapping,
  ClassificationToIncomeAccountMapping,
  GLAccount,
  PaymentChannelToFundSourceMapping,
  PaymentType,
  PaymentTypeOption
} from '../../../../shared/models/general.model';
import {
  AdvancePaymentAllocationData,
  CreditAllocation,
  PaymentAllocation
} from '../../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';
import { LoanProducts } from '../../loan-products';
import { CodeName, OptionData, StringEnumOptionData } from '../../../../shared/models/option-data.model';
import { Accounting } from 'app/core/utils/accounting';
import { DecimalPipe } from '@angular/common';
import { MatDivider } from '@angular/material/divider';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';
import { MatAccordion } from '@angular/material/expansion';
import { ViewAdvancePaymenyAllocationComponent } from '../../view-loan-product/shared/view-advance-paymeny-allocation/view-advance-paymeny-allocation.component';
import { GlAccountDisplayComponent } from '../../../../shared/accounting/gl-account-display/gl-account-display.component';
import { ChargesPenaltyFilterPipe } from '../../../../pipes/charges-penalty-filter.pipe';
import { DateFormatPipe } from '../../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { YesnoPipe } from '../../../../pipes/yesno.pipe';
import { SemiMonthlyDayPipe } from 'app/shared/loan/semi-monthly/semi-monthly-due-days.pipe';
import { isSemiMonthly } from 'app/shared/loan/semi-monthly/semi-monthly';
import { monthEndDueDateLabel } from 'app/shared/loan/month-end-due-date/month-end-due-date';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  WC_PAYMENT_AMOUNT_CALCULATION_STRATEGY,
  WC_PAYMENT_AMOUNT_CALCULATION_STRATEGY_OPTIONS,
  WorkingCapitalPaymentAmountCalculationStrategy,
  resolvePaymentAmountCalculationStrategy
} from 'app/loans/models/working-capital/working-capital-loan-account.model';
import { LoanProductService } from '../../services/loan-product.service';
import { LoanProductBaseComponent } from '../loan-product-base.component';
import { BreachDisplayComponent } from 'app/shared/loan/breach-display/breach-display.component';
import { LoanRatesListComponent } from 'app/shared/loan/loan-rates/loan-rates-list.component';
import { LoanProductSummaryAdvAccountingComponent } from './loan-product-summary-adv-accounting/loan-product-summary-adv-accounting.component';

@Component({
  selector: 'mifosx-loan-product-summary',
  templateUrl: './loan-product-summary.component.html',
  styleUrls: ['./loan-product-summary.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    SemiMonthlyDayPipe,
    MatDivider,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatAccordion,
    ViewAdvancePaymenyAllocationComponent,
    GlAccountDisplayComponent,
    DecimalPipe,
    ChargesPenaltyFilterPipe,
    DateFormatPipe,
    FormatNumberPipe,
    YesnoPipe,
    BreachDisplayComponent,
    LoanRatesListComponent,
    LoanProductSummaryAdvAccountingComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanProductSummaryComponent extends LoanProductBaseComponent implements OnInit, OnChanges {
  /** Semi-monthly due days are only shown for that frequency; other products/loans may keep stale ones. */
  readonly isSemiMonthly = isSemiMonthly;
  readonly monthEndDueDateLabel = monthEndDueDateLabel;

  private accounting = inject(Accounting);
  protected loanProductService = inject(LoanProductService);

  @Input() action: string;
  /** Off where the page already shows the name of the product. */
  @Input() showName = true;
  @Input() loanProduct: LoanProduct;
  @Input() loanProductsTemplate: any | null;
  @Input() useDueForRepaymentsConfigurations: boolean;
  @Input() paymentAllocations: PaymentAllocation | null;
  @Input() creditAllocations: CreditAllocation | null;
  @Input() supportedInterestRefundTypes: StringEnumOptionData[] | null;
  @Input() supportedFeeRefundTypes: StringEnumOptionData[] | null;

  variationsDisplayedColumns: string[] = [
    'valueConditionType',
    'borrowerCycleNumber',
    'minValue',
    'defaultValue',
    'maxValue'
  ];
  chargesDisplayedColumns: string[] = [
    'name',
    'chargeCalculationType',
    'amount',
    'chargeTimeType'
  ];

  accountingRuleData: string[] = [];

  isAdvancedPaymentAllocation = false;

  /** Servers without charge amortization do not return the flag. */
  get showChargeAmortization(): boolean {
    return typeof this.loanProduct?.enableChargeAmortization === 'boolean';
  }

  advancePaymentAllocationData: AdvancePaymentAllocationData;

  accountingMappings: any = {};

  readonly wcStrategy = WC_PAYMENT_AMOUNT_CALCULATION_STRATEGY;
  paymentChannelToFundSourceMappings: PaymentChannelToFundSourceMapping[] = [];
  feeToIncomeAccountMappings: ChargeToIncomeAccountMapping[] = [];
  penaltyToIncomeAccountMappings: ChargeToIncomeAccountMapping[] = [];
  chargeOffReasonToExpenseAccountMappings: ChargeOffReasonToExpenseAccountMapping[] = [];
  buydownFeeClassificationToIncomeAccountMappings: ClassificationToIncomeAccountMapping[] = [];
  capitalizedIncomeClassificationToIncomeAccountMappings: ClassificationToIncomeAccountMapping[] = [];
  writeOffReasonsToExpenseMappings: ChargeOffReasonToExpenseAccountMapping[] = [];

  ngOnInit() {
    this.accountingRuleData = this.accounting.getAccountingRulesForLoans(this.loanProductService.isLoanProduct);
    this.setCurrentValues();
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.setCurrentValues();
  }

  setCurrentValues(): void {
    this.isAdvancedPaymentAllocation = LoanProducts.isAdvancedPaymentAllocationStrategy(
      this.loanProduct.transactionProcessingStrategyCode
    );

    if (!this.loanProduct.currency) {
      this.loanProductsTemplate.currencyOptions.some((o: any) => {
        if (o.code === this.loanProduct.currencyCode) {
          this.loanProduct.currency = o;
        }
      });
    }
    this.paymentChannelToFundSourceMappings = this.loanProduct.paymentChannelToFundSourceMappings || [];
    this.feeToIncomeAccountMappings = this.loanProduct.feeToIncomeAccountMappings || [];
    this.penaltyToIncomeAccountMappings = this.loanProduct.penaltyToIncomeAccountMappings || [];
    this.chargeOffReasonToExpenseAccountMappings = this.loanProduct.chargeOffReasonToExpenseAccountMappings || [];
    this.buydownFeeClassificationToIncomeAccountMappings =
      this.loanProduct.buydownFeeClassificationToIncomeAccountMappings || [];
    this.capitalizedIncomeClassificationToIncomeAccountMappings =
      this.loanProduct.capitalizedIncomeClassificationToIncomeAccountMappings || [];
    this.writeOffReasonsToExpenseMappings = this.loanProduct.writeOffReasonsToExpenseMappings || [];

    if (this.action === 'view') {
      this.accountingMappings = this.loanProduct.accountingMappings;
    } else {
      this.accountingMappings = {};

      if (!this.loanProduct.amortizationType || !(this.loanProduct.amortizationType as OptionData).value) {
        const amortizationType = this.optionDataLookUp(
          this.loanProduct.amortizationType,
          this.loanProductsTemplate.amortizationTypeOptions
        );
        if (amortizationType) {
          this.loanProduct.amortizationType = amortizationType;
        }
      }

      const assetAccountData = this.loanProductsTemplate.accountingMappingOptions.assetAccountOptions || [];
      const incomeAccountData = this.loanProductsTemplate.accountingMappingOptions.incomeAccountOptions || [];
      const expenseAccountData = this.loanProductsTemplate.accountingMappingOptions.expenseAccountOptions || [];
      const liabilityAccountData = this.loanProductsTemplate.accountingMappingOptions.liabilityAccountOptions || [];
      const assetAndLiabilityAccountData = assetAccountData.concat(liabilityAccountData);
      const chargeOffReasonOptions: any = this.loanProductsTemplate.chargeOffReasonOptions || [];
      const writeOffReasonOptions: any = this.loanProductsTemplate.writeOffReasonOptions || [];

      this.accountingMappings = {
        fundSourceAccount: this.glAccountLookUp(this.loanProduct.fundSourceAccountId, assetAndLiabilityAccountData),
        loanPortfolioAccount: this.glAccountLookUp(this.loanProduct.loanPortfolioAccountId, assetAccountData),
        receivableInterestAccount: this.glAccountLookUp(this.loanProduct.receivableInterestAccountId, assetAccountData),
        receivableFeeAccount: this.glAccountLookUp(this.loanProduct.receivableFeeAccountId, assetAccountData),
        receivablePenaltyAccount: this.glAccountLookUp(this.loanProduct.receivablePenaltyAccountId, assetAccountData),
        transfersInSuspenseAccount: this.glAccountLookUp(
          this.loanProduct.transfersInSuspenseAccountId,
          assetAccountData
        ),

        interestOnLoanAccount: this.glAccountLookUp(this.loanProduct.interestOnLoanAccountId, incomeAccountData),
        incomeFromDiscountFeeAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromDiscountFeeAccountId,
          incomeAccountData
        ),
        incomeFromFeeAccount: this.glAccountLookUp(this.loanProduct.incomeFromFeeAccountId, incomeAccountData),
        incomeFromPenaltyAccount: this.glAccountLookUp(this.loanProduct.incomeFromPenaltyAccountId, incomeAccountData),
        incomeFromRecoveryAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromRecoveryAccountId,
          incomeAccountData
        ),
        incomeFromChargeOffInterestAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromChargeOffInterestAccountId,
          incomeAccountData
        ),
        incomeFromChargeOffFeesAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromChargeOffFeesAccountId,
          incomeAccountData
        ),
        incomeFromChargeOffPenaltyAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromChargeOffPenaltyAccountId,
          incomeAccountData
        ),
        incomeFromCapitalizationAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromCapitalizationAccountId,
          incomeAccountData
        ),
        incomeFromBuyDownAccount: this.glAccountLookUp(this.loanProduct.incomeFromBuyDownAccountId, incomeAccountData),
        incomeFromGoodwillCreditInterestAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromGoodwillCreditInterestAccountId,
          incomeAccountData
        ),
        incomeFromGoodwillCreditFeesAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromGoodwillCreditFeesAccountId,
          incomeAccountData
        ),
        incomeFromGoodwillCreditPenaltyAccount: this.glAccountLookUp(
          this.loanProduct.incomeFromGoodwillCreditPenaltyAccountId,
          incomeAccountData
        ),

        writeOffAccount: this.glAccountLookUp(this.loanProduct.writeOffAccountId, expenseAccountData),
        goodwillCreditAccount: this.glAccountLookUp(this.loanProduct.goodwillCreditAccountId, expenseAccountData),
        chargeOffExpenseAccount: this.glAccountLookUp(this.loanProduct.chargeOffExpenseAccountId, expenseAccountData),
        chargeOffFraudExpenseAccount: this.glAccountLookUp(
          this.loanProduct.chargeOffFraudExpenseAccountId,
          expenseAccountData
        ),
        buyDownExpenseAccount: this.glAccountLookUp(this.loanProduct.buyDownExpenseAccountId, expenseAccountData),

        overpaymentLiabilityAccount: this.glAccountLookUp(
          this.loanProduct.overpaymentLiabilityAccountId,
          liabilityAccountData
        ),
        deferredIncomeLiabilityAccount: this.glAccountLookUp(
          this.loanProduct.deferredIncomeLiabilityAccountId,
          this.loanProductService.isLoanProduct ? assetAndLiabilityAccountData : liabilityAccountData
        )
      };

      this.paymentChannelToFundSourceMappings = [];
      if (this.loanProduct.paymentChannelToFundSourceMappings?.length > 0) {
        const paymentTypesData = this.loanProductsTemplate.paymentTypeOptions || [];
        this.loanProduct.paymentChannelToFundSourceMappings.forEach((m: any) => {
          // Support both ID-based format (paymentTypeId/fundSourceAccountId) and
          // object-based format (value/glAccount) loaded from template.
          const fundSourceAccountId = m.fundSourceAccountId ?? m.glAccount?.id;
          const paymentTypeId = m.paymentTypeId ?? m.value?.id;
          this.paymentChannelToFundSourceMappings.push({
            fundSourceAccount: this.glAccountLookUp(fundSourceAccountId, assetAndLiabilityAccountData),
            paymentType: this.paymentTypeLookUp(paymentTypeId, paymentTypesData)
          });
        });
      }

      this.feeToIncomeAccountMappings = [];
      if (this.loanProduct.feeToIncomeAccountMappings?.length > 0) {
        this.loanProduct.feeToIncomeAccountMappings.forEach((m: any) => {
          const incomeAccountId = m.incomeAccountId ?? m.glAccount?.id;
          const chargeId = m.chargeId ?? m.value?.id;
          this.feeToIncomeAccountMappings.push({
            incomeAccount: this.glAccountLookUp(incomeAccountId, incomeAccountData.concat(liabilityAccountData)),
            charge: this.chargeLookUp(chargeId, this.loanProductsTemplate.chargeOptions)
          });
        });
      }

      this.penaltyToIncomeAccountMappings = [];
      if (this.loanProduct.penaltyToIncomeAccountMappings?.length > 0) {
        this.loanProduct.penaltyToIncomeAccountMappings.forEach((m: any) => {
          const incomeAccountId = m.incomeAccountId ?? m.glAccount?.id;
          const chargeId = m.chargeId ?? m.value?.id;
          this.penaltyToIncomeAccountMappings.push({
            incomeAccount: this.glAccountLookUp(incomeAccountId, incomeAccountData),
            charge: this.chargeLookUp(chargeId, this.loanProductsTemplate.penaltyOptions)
          });
        });
      }

      this.chargeOffReasonToExpenseAccountMappings = [];
      if (this.loanProduct.chargeOffReasonToExpenseAccountMappings?.length > 0) {
        this.loanProduct.chargeOffReasonToExpenseAccountMappings.forEach((m: any) => {
          const expenseAccountId = m.expenseAccountId ?? m.glAccount?.id;
          const reasonId = m.chargeOffReasonCodeValueId ?? m.value?.id;
          let optionData = this.optionDataLookUp(reasonId, chargeOffReasonOptions);
          if (optionData !== null) {
            this.chargeOffReasonToExpenseAccountMappings.push({
              expenseAccount: this.glAccountLookUp(expenseAccountId, expenseAccountData),
              reasonCodeValue: {
                id: optionData.id,
                name: optionData.value
              } as CodeValue
            });
          }
        });
      }

      this.writeOffReasonsToExpenseMappings = [];
      if (this.loanProduct.writeOffReasonsToExpenseMappings?.length > 0) {
        this.loanProduct.writeOffReasonsToExpenseMappings.forEach((m: any) => {
          const expenseAccountId = m.expenseAccountId ?? m.glAccount?.id;
          const reasonId = m.writeOffReasonCodeValueId ?? m.value?.id;
          let optionData = this.optionDataLookUp(reasonId, writeOffReasonOptions);
          if (optionData !== null) {
            this.writeOffReasonsToExpenseMappings.push({
              expenseAccount: this.glAccountLookUp(expenseAccountId, expenseAccountData),
              reasonCodeValue: {
                id: optionData.id,
                name: optionData.value
              } as CodeValue
            });
          }
        });
      }

      if (this.loanProductService.isLoanProduct) {
        if (
          (this.loanProduct.accountingRule && this.loanProduct.accountingRule > 1) ||
          this.loanProductsTemplate.accountingRule.value !== 'NONE'
        ) {
          const buydownFeeClassificationOptions: any = this.loanProductsTemplate.buydownFeeClassificationOptions || [];
          const capitalizedIncomeClassificationOptions: any =
            this.loanProductsTemplate.capitalizedIncomeClassificationOptions || [];

          this.buydownFeeClassificationToIncomeAccountMappings = [];
          if (this.loanProduct.buydownfeeClassificationToIncomeAccountMappings?.length > 0) {
            this.loanProduct.buydownfeeClassificationToIncomeAccountMappings.forEach((m: any) => {
              const incomeAccountId = m.incomeAccountId ?? m.glAccount?.id;
              const classificationId = m.classificationCodeValueId ?? m.value?.id;
              let optionData = this.optionDataLookUp(classificationId, buydownFeeClassificationOptions);
              if (optionData !== null) {
                this.buydownFeeClassificationToIncomeAccountMappings.push({
                  incomeAccount: this.glAccountLookUp(incomeAccountId, incomeAccountData),
                  classificationCodeValue: {
                    id: optionData.id,
                    name: optionData.value
                  } as CodeValue
                });
              }
            });
          }

          this.capitalizedIncomeClassificationToIncomeAccountMappings = [];
          if (this.loanProduct.capitalizedIncomeClassificationToIncomeAccountMappings?.length > 0) {
            this.loanProduct.capitalizedIncomeClassificationToIncomeAccountMappings.forEach((m: any) => {
              const classificationId = m.classificationCodeValueId ?? m.value?.id;
              let optionData = this.optionDataLookUp(classificationId, capitalizedIncomeClassificationOptions);
              if (optionData !== null) {
                const incomeAccountId = m.incomeAccountId ?? m.glAccount?.id;
                this.capitalizedIncomeClassificationToIncomeAccountMappings.push({
                  incomeAccount: this.glAccountLookUp(incomeAccountId, incomeAccountData),
                  classificationCodeValue: {
                    id: optionData.id,
                    name: optionData.value
                  } as CodeValue
                });
              }
            });
          }
        }

        if (this.loanProduct.isInterestRecalculationEnabled) {
          this.loanProduct.interestRecalculationData = {
            interestRecalculationCompoundingType: this.optionDataLookUp(
              this.loanProduct.interestRecalculationCompoundingMethod,
              this.loanProductsTemplate.interestRecalculationCompoundingTypeOptions
            ),
            rescheduleStrategyType: this.optionDataLookUp(
              this.loanProduct.rescheduleStrategyMethod,
              this.loanProductsTemplate.rescheduleStrategyTypeOptions
            ),
            recalculationCompoundingFrequencyType: this.optionDataLookUp(
              this.loanProduct.recalculationCompoundingFrequencyType,
              this.loanProductsTemplate.interestRecalculationFrequencyTypeOptions
            ),
            recalculationRestFrequencyType: this.optionDataLookUp(
              this.loanProduct.recalculationRestFrequencyType,
              this.loanProductsTemplate.interestRecalculationFrequencyTypeOptions
            ),
            preClosureInterestCalculationStrategy: this.optionDataLookUp(
              this.loanProduct.preClosureInterestCalculationStrategy,
              this.loanProductsTemplate.preClosureInterestCalculationStrategyOptions
            ),
            allowCompoundingOnEod: this.loanProduct.allowCompoundingOnEod,
            isArrearsBasedOnOriginalSchedule: this.loanProduct.isArrearsBasedOnOriginalSchedule,
            isCompoundingToBePostedAsTransaction: this.loanProduct.isCompoundingToBePostedAsTransaction,
            recalculationRestFrequencyInterval: this.loanProduct.recalculationRestFrequencyInterval,
            disallowInterestCalculationOnPastDue: this.loanProduct.disallowInterestCalculationOnPastDue
          };
        }

        let optionValue: OptionData = this.optionDataLookUp(
          this.loanProduct.interestType,
          this.loanProductsTemplate.interestTypeOptions
        );
        this.loanProduct.interestType = optionValue;

        optionValue = this.optionDataLookUp(
          this.loanProduct.interestCalculationPeriodType,
          this.loanProductsTemplate.interestCalculationPeriodTypeOptions
        );
        this.loanProduct.interestCalculationPeriodType = optionValue;

        if (!this.loanProduct.repaymentFrequencyType || !this.loanProduct.repaymentFrequencyType.value) {
          optionValue = this.optionDataLookUp(
            this.loanProduct.repaymentFrequencyType,
            this.loanProductsTemplate.repaymentFrequencyTypeOptions
          );
          this.loanProduct.repaymentFrequencyType = optionValue;
        }

        optionValue = this.optionDataLookUp(
          this.loanProduct.daysInMonthType,
          this.loanProductsTemplate.daysInMonthTypeOptions
        );
        this.loanProduct.daysInMonthType = optionValue;
        optionValue = this.optionDataLookUp(
          this.loanProduct.daysInYearType,
          this.loanProductsTemplate.daysInYearTypeOptions
        );
        this.loanProduct.daysInYearType = optionValue;
        if (this.isAdvancedPaymentAllocation && this.loanProduct.daysInYearType?.id == 1) {
          optionValue = this.optionDataLookUp(
            this.loanProduct.daysInYearCustomStrategy,
            this.loanProductsTemplate.daysInYearCustomStrategyOptions
          );
        }
        this.loanProduct.daysInYearCustomStrategy = optionValue;
        if (this.isAdvancedPaymentAllocation && this.loanProduct.enableIncomeCapitalization) {
          optionValue = this.optionDataLookUp(
            this.loanProduct.capitalizedIncomeCalculationType,
            this.loanProductsTemplate.capitalizedIncomeCalculationTypeOptions
          );
          this.loanProduct.capitalizedIncomeCalculationType = optionValue;
          optionValue = this.optionDataLookUp(
            this.loanProduct.capitalizedIncomeStrategy,
            this.loanProductsTemplate.capitalizedIncomeStrategyOptions
          );
          this.loanProduct.capitalizedIncomeStrategy = optionValue;
          optionValue = this.optionDataLookUp(
            this.loanProduct.capitalizedIncomeType,
            this.loanProductsTemplate.capitalizedIncomeTypeOptions
          );
          this.loanProduct.capitalizedIncomeType = optionValue;
        }
        if (this.isAdvancedPaymentAllocation && this.loanProduct.enableBuyDownFee) {
          optionValue = this.optionDataLookUp(
            this.loanProduct.buyDownFeeCalculationType,
            this.loanProductsTemplate.buyDownFeeCalculationTypeOptions
          );
          this.loanProduct.buyDownFeeCalculationType = optionValue;
          optionValue = this.optionDataLookUp(
            this.loanProduct.buyDownFeeStrategy,
            this.loanProductsTemplate.buyDownFeeStrategyOptions
          );
          this.loanProduct.buyDownFeeStrategy = optionValue;
          optionValue = this.optionDataLookUp(
            this.loanProduct.buyDownFeeIncomeType,
            this.loanProductsTemplate.buyDownFeeIncomeTypeOptions
          );
          this.loanProduct.buyDownFeeIncomeType = optionValue;
        }
        optionValue = this.optionDataLookUp(
          this.loanProduct.interestRateFrequencyType,
          this.loanProductsTemplate.interestRateFrequencyTypeOptions
        );
        this.loanProduct.interestRateFrequencyType = optionValue;

        optionValue = this.optionDataLookUp(
          this.loanProduct.repaymentStartDateType,
          this.loanProductsTemplate.repaymentStartDateTypeOptions
        );
        this.loanProduct.repaymentStartDateType = optionValue;

        if (this.loanProduct.delinquencyBucketId) {
          this.loanProduct.delinquencyBucket = this.delinquencyBucketLookUp(
            this.loanProduct.delinquencyBucketId,
            this.loanProductsTemplate.delinquencyBucketOptions
          );
        }

        const codeValue: CodeName = this.codeNameLookUpByCode(
          this.loanProduct.transactionProcessingStrategyCode,
          this.loanProductsTemplate.transactionProcessingStrategyOptions
        );
        this.loanProduct.transactionProcessingStrategyName = codeValue.name;

        if (!this.loanProduct.loanScheduleType || !this.loanProduct.loanScheduleType.value) {
          this.loanProduct.loanScheduleType = this.optionDataLookUpByCode(
            this.loanProduct.loanScheduleType,
            this.loanProductsTemplate.loanScheduleTypeOptions
          );
        }

        if (this.isAdvancedPaymentAllocation) {
          if (!this.loanProduct.loanScheduleProcessingType || !this.loanProduct.loanScheduleProcessingType.value) {
            this.loanProduct.loanScheduleProcessingType = this.optionDataLookUpByCode(
              this.loanProduct.loanScheduleProcessingType,
              this.loanProductsTemplate.loanScheduleProcessingTypeOptions
            );
          }
          if (!this.loanProduct.chargeOffBehaviour.value) {
            this.loanProduct.chargeOffBehaviour = this.stringEnumOptionDataLookUp(
              this.loanProduct.chargeOffBehaviour,
              this.loanProductsTemplate.chargeOffBehaviourOptions
            );
          }
        }

        if (this.loanProduct.advancedPaymentAllocationTransactionTypes) {
          const advancedAllocationTransactionTypes: OptionData[] =
            this.loanProduct.advancedPaymentAllocationTransactionTypes.concat(
              this.loanProduct.creditAllocationTransactionTypes
            );
          const advancedPaymentAllocationTypes: OptionData[] = this.loanProduct.advancedPaymentAllocationTypes.concat(
            this.loanProduct.creditAllocationAllocationTypes
          );
          this.advancePaymentAllocationData = {
            transactionTypes: advancedAllocationTransactionTypes,
            allocationTypes: advancedPaymentAllocationTypes,
            futureInstallmentAllocationRules:
              this.loanProduct.advancedPaymentAllocationFutureInstallmentAllocationRules,
            creditAllocationStrategies: this.loanProduct.creditAllocationStrategyOptions
          };
        } else {
          const advancedAllocationTransactionTypes: OptionData[] =
            this.loanProductsTemplate.advancedPaymentAllocationTransactionTypes.concat(
              this.loanProductsTemplate.creditAllocationTransactionTypes
            );
          const advancedPaymentAllocationTypes: OptionData[] =
            this.loanProductsTemplate.advancedPaymentAllocationTypes.concat(
              this.loanProductsTemplate.creditAllocationAllocationTypes
            );
          this.advancePaymentAllocationData = {
            transactionTypes: advancedAllocationTransactionTypes,
            allocationTypes: advancedPaymentAllocationTypes,
            futureInstallmentAllocationRules:
              this.loanProductsTemplate.advancedPaymentAllocationFutureInstallmentAllocationRules,
            creditAllocationStrategies: this.loanProductsTemplate.creditAllocationStrategyOptions
          };
        }
      }

      if (this.loanProductService.isWorkingCapital) {
        /*
        let optionValue: OptionData = this.optionDataLookUp(
          this.loanProduct.nearBreach.frequencyType,
          this.loanProductsTemplate.periodFrequencyTypeOptions
        );
        this.loanProduct.nearBreachEvalFrequencyType = optionValue;
        */
      }
    }
  }

  /** Working Capital: strategy key, whether the product comes from the API (option object) or the form (enum name). */
  paymentAmountCalculationStrategy(): WorkingCapitalPaymentAmountCalculationStrategy {
    return resolvePaymentAmountCalculationStrategy(this.loanProduct?.paymentAmountCalculationStrategy);
  }

  /** Human readable strategy name, taken from the template options so the form preview shows the same text as the view. */
  paymentAmountCalculationStrategyLabel(): string {
    const strategy = this.paymentAmountCalculationStrategy();
    const options: StringEnumOptionData[] =
      this.loanProductsTemplate?.paymentAmountCalculationStrategyOptions ??
      this.loanProduct?.paymentAmountCalculationStrategyOptions ??
      WC_PAYMENT_AMOUNT_CALCULATION_STRATEGY_OPTIONS;
    return options.find((option) => option.id === strategy)?.value ?? strategy;
  }

  optionDataLookUp(itemId: any, optionsData: any[]): OptionData {
    let optionData: OptionData | null = null;
    optionsData.some((o: any) => {
      if (o.id === itemId) {
        optionData = {
          id: o.id,
          code: o.code,
          value: o.value || o.name
        };
      }
    });
    return optionData;
  }

  stringEnumOptionDataLookUp(itemId: any, optionsData: any[]): StringEnumOptionData {
    let optionData: StringEnumOptionData | null;
    optionsData.some((o: any) => {
      if (o.id === itemId) {
        optionData = {
          id: o.id,
          code: o.code,
          value: o.value
        };
      }
    });
    return optionData;
  }

  optionDataLookUpByCode(currentValue: any, optionsData: any[]): OptionData {
    let optionData: OptionData | null;
    optionsData.some((o: any) => {
      if (o.code === currentValue) {
        optionData = {
          id: o.id || 0,
          code: o.code,
          value: o.value || o.name
        };
      }
    });
    return optionData;
  }

  codeNameLookUpByCode(currentValue: any, optionsData: any[]): CodeName {
    let optionData: CodeName | null;
    optionsData.some((o: any) => {
      if (o.code === currentValue) {
        optionData = {
          code: o.code,
          name: o.name
        };
      }
    });
    return optionData;
  }

  glAccountLookUp(glAccountId: number, glAccounts: GLAccount[]): AccountingMapping {
    let accountMapping: AccountingMapping | null = null;
    if (glAccountId) {
      glAccounts.some((glAccount: GLAccount) => {
        if (glAccount.id === glAccountId) {
          accountMapping = { id: glAccount.id, name: glAccount.name, glCode: glAccount.glCode };
        }
      });
    }
    return accountMapping;
  }

  chargeLookUp(chargeId: number, charges: Charge[]): Charge {
    let chargeData: Charge | null = null;
    if (chargeId) {
      charges.some((charge: Charge) => {
        if (charge.id === chargeId) {
          chargeData = { id: charge.id, name: charge.name, penalty: charge.penalty };
        }
      });
    }
    return chargeData;
  }

  paymentTypeLookUp(paymentTypeId: number, paymentTypes: PaymentTypeOption[]): PaymentType {
    let paymentType: PaymentType | null = null;
    if (paymentTypeId) {
      paymentTypes.some((payment: any) => {
        if (payment.id === paymentTypeId) {
          paymentType = {
            id: payment.id,
            name: payment.name,
            isSystemDefined: false
          };
        }
      });
    }
    return paymentType;
  }

  delinquencyBucketLookUp(delinquencyBucketId: any, delinquencyBuckets: DelinquencyBucket[]): DelinquencyBucket {
    let delinquencyBucketData: DelinquencyBucket | null = null;
    if (delinquencyBucketId) {
      delinquencyBuckets.some((delinquencyBucket: DelinquencyBucket) => {
        if (delinquencyBucket.id === delinquencyBucketId) {
          delinquencyBucketData = { id: delinquencyBucket.id, name: delinquencyBucket.name };
        }
      });
    }
    return delinquencyBucketData;
  }

  accountingRule(): any {
    return this.loanProduct.accountingRule.id ? this.loanProduct.accountingRule.id : this.loanProduct.accountingRule;
  }

  get isAccountingAccrualBased(): boolean {
    return this.accountingRule() === 3 || this.accountingRule() === 4;
  }

  /**
   * Receivable accounts belong to the accrual rules: periodic or upfront accrual (3, 4) for a loan product, accrual
   * with deferred revenue amortization for a working capital product. Goes through accountingRule() so it reads both
   * the saved product's option object (View) and the plain form value (create/edit Preview).
   */
  get showReceivableAccounts(): boolean {
    return this.loanProductService.isWorkingCapital
      ? this.accountingRule() === 'ACC_DEF_REV_AM'
      : this.isAccountingAccrualBased;
  }

  isAccountingEnabled(): boolean {
    return this.loanProductService.isLoanProduct ? this.accountingRule() >= 2 : this.accountingRule() !== 'NONE';
  }

  /**
   * Item 1 — Simplify the View page.
   *
   * The read-only View (`action === 'view'`) should mirror the wizard: internal/defaulted parameters
   * that were never exposed during creation, and sections with no meaningful content, are hidden. The
   * Classic create/edit Preview (`action === 'preview'`) is intentionally left complete — the user is
   * about to submit and must see every configured value — so every gate below is a no-op unless we are
   * in the View. This keeps the change view-only and non-destructive (data is untouched) and cannot
   * regress the Classic create/edit flows.
   */
  get isViewAction(): boolean {
    return this.action === 'view';
  }

  /**
   * Hide an internal boolean toggle row in the View when it sits at its falsy default. In Preview the
   * value is always shown. Used for the scattered "Yes/No" toggles the wizard never surfaces.
   */
  hideToggleInView(value: unknown): boolean {
    return this.isViewAction && !value;
  }

  /** A section is shown in Preview always; in the View only when it has meaningful content. */
  get showDownPaymentsSection(): boolean {
    return !this.isViewAction || !!this.loanProduct.enableDownPayment;
  }

  get showInterestRecalculationSection(): boolean {
    return !this.isViewAction || !!this.loanProduct.isInterestRecalculationEnabled;
  }

  get showGuaranteeSection(): boolean {
    return !this.isViewAction || !!this.loanProduct.holdGuaranteeFunds;
  }

  get showTrancheSection(): boolean {
    return !this.isViewAction || !!this.loanProduct.multiDisburseLoan;
  }

  isAdvancedAccountingEnabled(): boolean {
    return (
      this.loanProduct.paymentChannelToFundSourceMappings?.length > 0 ||
      this.loanProduct.feeToIncomeAccountMappings?.length > 0 ||
      this.loanProduct.penaltyToIncomeAccountMappings?.length > 0 ||
      this.loanProduct.chargeOffReasonToExpenseAccountMappings?.length > 0 ||
      this.loanProduct.buydownfeeClassificationToIncomeAccountMappings?.length > 0 ||
      this.loanProduct.capitalizedIncomeClassificationToIncomeAccountMappings?.length > 0 ||
      this.loanProduct.writeOffReasonsToExpenseMappings?.length > 0
    );
  }

  enableNearBreach(): boolean {
    return this.loanProductService.isWorkingCapital && this.getNearBreach() !== null;
  }

  getAccountingRuleName(value: string): string {
    return this.accounting.getAccountRuleName(value.toUpperCase());
  }

  mapHumanReadableValueStringEnumOptionDataList(incomingParameter: StringEnumOptionData[]): string[] {
    return incomingParameter.map((v) => v.value);
  }

  /**
   * Resolves a Working Capital start type for display: the view receives a StringEnumOptionData, while the
   * create/edit preview receives the bare code the form sends, which is looked up in the template options.
   */
  getStartTypeOption(
    startType: StringEnumOptionData | string | null | undefined,
    options: StringEnumOptionData[] | undefined
  ): StringEnumOptionData | null {
    if (!startType) {
      return null;
    }
    if (typeof startType !== 'string') {
      return startType;
    }
    return options?.find((option: StringEnumOptionData) => option.code === startType) ?? null;
  }

  getBreach(): Breach | null {
    if (this.loanProduct.breach) {
      return this.loanProduct.breach;
    }
    if (this.loanProduct.breachId === null || this.loanProduct.breachId === undefined) {
      return null;
    }
    return this.loanProductsTemplate.breachOptions?.find((b: Breach) => b.id === this.loanProduct.breachId) || null;
  }

  getNearBreach(): NearBreach | null {
    if (this.loanProduct.nearBreach) {
      return this.loanProduct.nearBreach;
    }
    if (this.loanProduct.nearBreachId === null || this.loanProduct.nearBreachId === undefined) {
      return null;
    }
    return (
      this.loanProductsTemplate.nearBreachOptions?.find((b: Breach) => b.id === this.loanProduct.nearBreachId) || null
    );
  }
}
