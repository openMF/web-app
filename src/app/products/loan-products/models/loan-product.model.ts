/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AccountingMapping,
  ChargeOffReasonToExpenseAccountMapping,
  ChargeToIncomeAccountMapping,
  ClassificationToIncomeAccountMapping,
  CodeValue,
  Currency,
  GLAccount,
  PaymentChannelToFundSourceMapping
} from 'app/shared/models/general.model';
import { OptionData, StringEnumOptionData } from 'app/shared/models/option-data.model';
import {
  CreditAllocation,
  PaymentAllocation
} from '../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';

export const LOAN_PRODUCT_TYPE = {
  LOAN: 'loan',
  WORKING_CAPITAL: 'working-capital'
} as const;

export type LoanProductType = (typeof LOAN_PRODUCT_TYPE)[keyof typeof LOAN_PRODUCT_TYPE];

export const PRODUCT_TYPES = [
  {
    type: LOAN_PRODUCT_TYPE.LOAN,
    label: 'Loan'
  },
  {
    type: LOAN_PRODUCT_TYPE.WORKING_CAPITAL,
    label: 'Working Capital'
  }
] as const;

export interface LoanProduct {
  id: number;
  name: string;
  shortName: string;
  includeInBorrowerCycle: boolean;
  useBorrowerCycle: boolean;
  status: string;
  currency: Currency;
  currencyCode?: string;
  fundId?: number;
  fundName?: string;
  startDate?: string;
  closeDate?: string;
  description?: string;
  installmentAmountInMultiplesOf?: number;
  principal: number;
  minPrincipal?: number;
  maxPrincipal?: number;
  numberOfRepayments: number;
  minNumberOfRepayments?: number;
  maxNumberOfRepayments?: number;
  repaymentEvery: number;
  repaymentFrequencyType: OptionData;
  /** First due day (1–27) of a semi-monthly product. */
  firstRepaymentDayOfMonth?: number;
  /** Second due day (2–31, after the first) of a semi-monthly product; 31 means the last day of the month. */
  secondRepaymentDayOfMonth?: number;
  /** Where a monthly due date goes when the month does not have its day. */
  monthEndDueDateStrategy?: StringEnumOptionData;
  minimumDaysBetweenDisbursalAndFirstRepayment?: number;
  interestRatePerPeriod: number;
  minInterestRatePerPeriod?: number;
  maxInterestRatePerPeriod?: number;
  interestRateFrequencyType: OptionData;
  annualInterestRate: number;
  isLinkedToFloatingInterestRates: boolean;
  isFloatingInterestRateCalculationAllowed: boolean;
  allowVariableInstallments: boolean;
  minimumGap: number;
  maximumGap: number;
  amortizationType: OptionData;
  interestType: OptionData;
  interestCalculationPeriodType: OptionData;
  allowPartialPeriodInterestCalculation: boolean;
  transactionProcessingStrategyCode: string;
  transactionProcessingStrategyName: string;
  paymentAllocation?: PaymentAllocation[];
  creditAllocation?: CreditAllocation[];
  daysInMonthType: OptionData;
  daysInYearCustomStrategy?: OptionData;
  daysInYearType: OptionData;
  isInterestRecalculationEnabled: boolean;
  interestRecalculationData?: InterestRecalculationData;
  interestRecalculationCompoundingMethod?: number;
  preClosureInterestCalculationStrategy?: number;
  rescheduleStrategyMethod?: number;
  recalculationCompoundingFrequencyType?: number;
  recalculationRestFrequencyType?: number;
  allowCompoundingOnEod?: boolean;
  disallowInterestCalculationOnPastDue?: boolean;
  isArrearsBasedOnOriginalSchedule?: boolean;
  isCompoundingToBePostedAsTransaction?: boolean;
  recalculationRestFrequencyInterval?: number;
  enableIncomeCapitalization?: boolean;
  capitalizedIncomeCalculationType?: OptionData;
  capitalizedIncomeStrategy?: OptionData;
  capitalizedIncomeType?: OptionData;

  enableBuyDownFee?: boolean;
  buyDownFeeCalculationType?: OptionData;
  buyDownFeeStrategy?: OptionData;
  buyDownFeeIncomeType?: OptionData;

  /** Not returned by servers without charge amortization. */
  enableChargeAmortization?: boolean;

  canDefineInstallmentAmount: boolean;
  graceOnArrearsAgeing?: number;
  overdueDaysForNPA?: number;
  repaymentStartDateType: OptionData;
  charges: any[];
  principalVariationsForBorrowerCycle: any[];
  interestRateVariationsForBorrowerCycle: any[];
  numberOfRepaymentVariationsForBorrowerCycle: any[];
  canUseForTopup: boolean;
  isRatesEnabled: boolean;
  rates: any[];
  advancedPaymentAllocationTransactionTypes: OptionData[];
  advancedPaymentAllocationFutureInstallmentAllocationRules: OptionData[];
  advancedPaymentAllocationTypes: OptionData[];
  creditAllocationTransactionTypes: OptionData[];
  creditAllocationAllocationTypes: OptionData[];
  creditAllocationStrategyOptions?: OptionData[];
  multiDisburseLoan: boolean;
  maxTrancheCount: number;
  allowFullTermForTranche: boolean;
  disallowExpectedDisbursements?: boolean;
  allowApprovedDisbursedAmountsOverApplied: boolean;
  overAppliedNumber: number;
  principalThresholdForLastInstallment: number;
  holdGuaranteeFunds: boolean;
  accountMovesOutOfNPAOnlyOnArrearsCompletion: boolean;
  allowAttributeOverrides: AllowAttributeOverrides;
  syncExpectedWithDisbursementDate: boolean;
  isEqualAmortization: boolean;
  delinquencyBucketOptions: DelinquencyBucket[];
  delinquencyBucket: DelinquencyBucket;
  delinquencyBucketId?: number;
  graceOnPrincipalPayment?: number;
  graceOnInterestPayment?: number;
  graceOnInterestCharged?: number;
  inArrearsTolerance?: number;
  dueDaysForRepaymentEvent: number;
  overDueDaysForRepaymentEvent: number;
  enableDownPayment: boolean;
  disbursedAmountPercentageForDownPayment?: number;
  enableAutoRepaymentForDownPayment: boolean;
  enableInstallmentLevelDelinquency: boolean;
  loanScheduleType: OptionData;
  loanScheduleProcessingType: OptionData;
  allowAttributeConfiguration?: boolean;
  // Accounting
  accountingRule: any;
  accountingMappings?: { [key: string]: AccountingMapping };
  buyDownExpenseAccountId?: number;
  fundSourceAccountId?: number;
  goodwillCreditAccountId?: number;
  incomeFromBuyDownAccountId?: number;
  incomeFromCapitalizationAccountId?: number;
  incomeFromChargeOffFeesAccountId?: number;
  incomeFromChargeOffInterestAccountId?: number;
  incomeFromChargeOffPenaltyAccountId?: number;
  incomeFromFeeAccountId?: number;
  incomeFromGoodwillCreditFeesAccountId?: number;
  incomeFromGoodwillCreditInterestAccountId?: number;
  incomeFromGoodwillCreditPenaltyAccountId?: number;
  incomeFromPenaltyAccountId?: number;
  incomeFromRecoveryAccountId?: number;
  interestOnLoanAccountId?: number;
  loanPortfolioAccountId?: number;
  overpaymentLiabilityAccountId?: number;
  receivableInterestAccountId?: number;
  receivableFeeAccountId?: number;
  receivablePenaltyAccountId?: number;
  transfersInSuspenseAccountId?: number;
  incomeFromDiscountFeeAccountId?: number;
  writeOffAccountId?: number;
  deferredIncomeLiabilityAccountId?: number;
  chargeOffExpenseAccountId?: number;
  chargeOffFraudExpenseAccountId?: number;
  // Advanced Accounting
  paymentChannelToFundSourceMappings?: PaymentChannelToFundSourceMapping[];
  feeToIncomeAccountMappings?: ChargeToIncomeAccountMapping[];
  penaltyToIncomeAccountMappings?: ChargeToIncomeAccountMapping[];
  chargeOffReasonToExpenseAccountMappings?: ChargeOffReasonToExpenseAccountMapping[];
  enableAccrualActivityPosting?: boolean;
  supportedInterestRefundTypes?: StringEnumOptionData[];
  supportedFeeRefundTypes?: StringEnumOptionData[];
  chargeOffBehaviour?: StringEnumOptionData;
  buydownfeeClassificationToIncomeAccountMappings?: ClassificationToIncomeAccountMapping[];
  buydownFeeClassificationToIncomeAccountMappings?: ClassificationToIncomeAccountMapping[];
  capitalizedIncomeClassificationToIncomeAccountMappings?: ClassificationToIncomeAccountMapping[];
  writeOffReasonsToExpenseMappings?: ChargeOffReasonToExpenseAccountMapping[];

  // Working Capital attributes
  delinquencyStartType?: StringEnumOptionData | null;
  delinquencyStartTypeOptions?: StringEnumOptionData[];
  breachStartType?: StringEnumOptionData | null;
  breachStartTypeOptions?: StringEnumOptionData[];
  breach?: Breach;
  breachId?: number;
  nearBreach?: NearBreach;
  nearBreachId?: number;
  /** TPV (default) | ANNUAL_EIR | PAYMENT_AMOUNT. Option object on GET, enum name on POST/PUT. */
  paymentAmountCalculationStrategy?: StringEnumOptionData | string | null;
  paymentAmountCalculationStrategyOptions?: StringEnumOptionData[];
  periodPaymentRate?: number | null;
  minPeriodPaymentRate?: number | null;
  maxPeriodPaymentRate?: number | null;
  /** Contractual annual EIR (%), up to 6 decimals. Only under ANNUAL_EIR. */
  annualEir?: number | null;
  minAnnualEir?: number | null;
  maxAnnualEir?: number | null;
  paymentAmount?: number | null;
  minPaymentAmount?: number | null;
  maxPaymentAmount?: number | null;
  discount?: number | null;
}

export interface AllowAttributeOverrides {
  amortizationType: boolean;
  interestType: boolean;
  transactionProcessingStrategyCode: boolean;
  interestCalculationPeriodType: boolean;
  inArrearsTolerance: boolean;
  repaymentEvery: boolean;
  graceOnPrincipalAndInterestPayment: boolean;
  graceOnArrearsAgeing: boolean;
  isNew: boolean;
}

export interface DelinquencyBucket {
  id: number;
  name: string;
  ranges?: Range[];
}

export interface Range {
  id: number;
  classification: string;
  minimumAgeDays: number;
  maximumAgeDays?: number;
}

export interface InterestRecalculationData {
  id?: number;
  productId?: number;
  recalculationCompoundingFrequencyType: OptionData;
  interestRecalculationCompoundingType: OptionData;
  rescheduleStrategyType: OptionData;
  recalculationRestFrequencyType: OptionData;
  recalculationRestFrequencyInterval: number;
  isArrearsBasedOnOriginalSchedule: boolean;
  isCompoundingToBePostedAsTransaction: boolean;
  preClosureInterestCalculationStrategy: OptionData;
  allowCompoundingOnEod: boolean;
  disallowInterestCalculationOnPastDue: boolean;
}

export interface AdvancedMappingDTO {
  formType: string;
  values: AccountingMappingDTO[];
}

export interface AccountingMappingDTO {
  value: CodeValue;
  glAccount: GLAccount | null;
}

export interface Breach {
  id: number;
  name: string;
  breachFrequency: number;
  breachFrequencyType: StringEnumOptionData;
  breachAmountCalculationType: StringEnumOptionData;
  breachAmount: number;
}

export interface NearBreach {
  id: number;
  name: string;
  frequency: number;
  frequencyType: StringEnumOptionData;
  threshold: number;
}
