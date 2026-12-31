/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AmortizationType,
  CreditLine,
  CustomerType,
  DayCountConvention,
  LiquidCollateralBasis,
  AnnualFeeFinancing,
  BonusType,
  DeferredInterestTreatment,
  FeeCategory,
  FeePolicy,
  FeeRecurrence,
  FeeTreatment,
  GraceMode,
  LtvExposureBasis,
  RepaymentFrequency,
  VatAmountMode
} from 'app/products/loan-products/credit-product-policy/credit-product-policy.model';

export type Money = string | null;

export interface FeeSelection {
  code: string;
  treatment: FeeTreatment;
}

/** Savings Plugin CreditFinancingPreviewData.Request. Accounts are sent by reference. */
export interface FinancingRequest {
  loanProductId: number;
  clientId: number;
  currencyCode: string;
  policyVersion: number;
  quotationAmount: string;
  downPaymentAmount: Money;
  downPaymentPercentage: Money;
  renewalLoanId: number | null;
  collateralSavingsAccountIds: number[];
  fees: FeeSelection[];
}

export interface QuotationBlocker {
  code: string;
  type: 'EVIDENCE' | 'NATIVE' | 'RECONCILIATION' | 'EXECUTION';
  field: string | null;
  detail: string | null;
  amount: Money;
}

export interface FinancingAmounts {
  quotationAmount: Money;
  downPaymentAmount: Money;
  downPaymentPercentage: Money;
  renewalSettlementAmount: Money;
  approvedAdjustmentsNet: Money;
  baseAmountToFinance: Money;
  financedCharges: Money;
  totalFinancedPrincipal: Money;
  grossDisbursement: Money;
  customerPaidDeductions: Money;
  netCustomerProceeds: Money;
  separatelyPaidCosts: Money;
  requiredLiquidCollateral: Money;
  verifiedLiquidCollateral: Money;
  liquidCollateralShortfall: Money;
}

export interface PolicyReference {
  loanProductId: number;
  version: number;
  policyHash: string;
  effectiveFrom: string;
  productCode: string;
}

interface PreviewEvidence {
  loanProductId: number;
  clientId: number;
  currencyCode: string;
  currencyDigits: number;
  roundingMode: string;
  businessDate: string;
  policy: PolicyReference;
  previewHash: string;
  complete: boolean;
  blockers: QuotationBlocker[];
}

export interface FeeAssessment {
  code: string;
  chargeId: number;
  category: FeeCategory;
  recurrence: FeeRecurrence;
  coverageYear: number;
  coverageFrom: string;
  collectionDate: string | null;
  collection: 'FINANCED_UPFRONT' | 'DISBURSEMENT_DEDUCTION' | 'PAID_SEPARATELY' | 'REPAYMENT_INSTALLMENT' | 'EXCLUDED';
  calculationBase: Money;
  taxGroupId: number | null;
  vatRate: Money;
  vatAmountMode: VatAmountMode | null;
  feeAmount: Money;
  feeVat: Money;
  total: Money;
  bonus: {
    bonusCode: string;
    type: BonusType;
    feeCode: string;
    percentage: Money;
    approvalReference: string | null;
    approvedBy: number | null;
  } | null;
  originalFeeAmount: Money;
  originalFeeVat: Money;
  originalTotal: Money;
}

export interface FinancingPreview extends PreviewEvidence {
  amounts: FinancingAmounts;
  downPaymentSource: 'PERCENTAGE' | 'AMOUNT' | 'PERCENTAGE_AND_AMOUNT' | 'POLICY_DEFAULT' | 'NOT_REQUIRED';
  renewal: { loanId: number; loanProductId: number; settlementAmount: Money; asOf: string; source: string } | null;
  adjustments: {
    code: string;
    direction: 'INCREASE' | 'DECREASE';
    amount: Money;
    approvalReference: string | null;
    approvalVerified: boolean;
  }[];
  collateral: CollateralEvidence[];
  charges: {
    code: string;
    chargeId: number;
    name: string;
    category: FeeCategory;
    recurrence: FeeRecurrence;
    treatment: FeeTreatment;
    nativeCalculationType: number;
    rate: Money;
    calculationBase: 'NOT_APPLICABLE' | 'BASE_AMOUNT_TO_FINANCE' | 'TOTAL_FINANCED_PRINCIPAL';
    baseAmount: Money;
    amount: Money;
    vatApplicable: boolean;
  }[];
  feeAssessments: FeeAssessment[];
  reconciliation: { step: string; operation: string; amount: Money; result: Money }[];
  readyForOrigination: boolean;
}

export interface CollateralEvidence {
  savingsAccountId: number;
  savingsProductId: number;
  availableBalance: Money;
  source: string;
}

interface Terms {
  amortizationType: AmortizationType;
  annualInterestRate: string;
  numberOfRepayments: number;
  repaymentEvery: number;
  repaymentFrequency: RepaymentFrequency;
  principalGracePeriods: number;
  graceMode: GraceMode;
  deferredInterestTreatment: DeferredInterestTreatment;
  expectedDisbursementDate: string;
}

/** Savings Plugin CreditAmortizationPreviewData.Request, also used by cost-preview. */
export interface AmortizationRequest extends Terms {
  financing: FinancingRequest;
  financingPreviewHash: string;
  firstRepaymentDate: string | null;
}

export interface ResolvedTerms extends Terms {
  dayCountConvention: DayCountConvention;
  firstRepaymentDate: string;
  maturityDate: string;
}

export interface SchedulePeriod {
  period: number;
  fromDate: string;
  dueDate: string;
  days: number;
  grace: boolean;
  openingPrincipal: Money;
  principal: Money;
  interestAccrued: Money;
  interest: Money;
  deferredInterest: Money;
  interestVat: Money;
  otherCharges: Money;
  totalPayment: Money;
  capitalizedInterest: Money;
  waivedInterest: Money;
  closingPrincipal: Money;
  deferredInterestBalance: Money;
}

export interface ScheduleTotals {
  principal: Money;
  interestAccrued: Money;
  interest: Money;
  deferredInterest: Money;
  capitalizedInterest: Money;
  waivedInterest: Money;
  interestVat: Money;
  otherCharges: Money;
  payments: Money;
  finalOutstandingPrincipal: Money;
  finalDeferredInterestBalance: Money;
}

interface ScheduleComponent {
  status: 'APPLIED' | 'NOT_APPLICABLE' | 'UNAVAILABLE';
  rate: Money;
  source: string | null;
  detail: string | null;
}

export interface QuotationSchedule {
  terms: ResolvedTerms;
  financedPrincipal: Money;
  amortizedPrincipal: Money;
  installmentBasis: 'PRINCIPAL_AND_INTEREST' | 'PRINCIPAL_INTEREST_AND_VAT' | null;
  levelInstallment: Money;
  fixedInstallment: Money;
  principalInstallment: Money;
  finalInstallmentCorrection: Money;
  interestVat: ScheduleComponent;
  otherCharges: ScheduleComponent;
  periods: SchedulePeriod[];
  totals: ScheduleTotals;
}

type NativeComparisonStatus = 'MATCHED' | 'MISMATCHED' | 'NOT_EQUIVALENT' | 'NOT_COMPARED' | 'UNAVAILABLE';

interface ComparisonResult {
  status: NativeComparisonStatus;
  reasons: string[];
  differenceCount: number;
  differences: { period: number; field: string; quoted: string | null; nativeValue: string | null }[];
}

export interface NativeComparison extends ComparisonResult {
  nativeAmortizationMethod: number;
  comparedPeriods: number;
  fullComparison?: (ComparisonResult & { nativeScheduleHash: string | null }) | null;
}

export interface CapabilityStatus {
  capability: 'QUOTATION_SUPPORTED' | 'NATIVE_SCHEDULE_VERIFIED' | 'FINANCIAL_EXECUTION_SUPPORTED';
  satisfied: boolean;
  reasons: string[];
}

export interface AmortizationPreview extends PreviewEvidence {
  financing: FinancingPreview;
  terms: ResolvedTerms;
  schedule: QuotationSchedule | null;
  nativeComparison: NativeComparison;
  capabilities: CapabilityStatus[];
}

export interface CostPayment {
  period: number;
  date: string;
  principal: Money;
  interestAmount: Money;
  recoveredGraceInterest: Money;
  interestVat: Money;
  feeAmount: Money;
  feeVat: Money;
  totalTax: Money;
  totalPayment: Money;
}

export interface AccountingReadiness {
  transactionStrategy: string | null;
  allocationOrder: string[];
  allocationVerified: boolean;
  accountingRule: number | null;
  mappings: { role: string; chargeId: number | null; accountId: number; valid: boolean }[];
  requiredMappingsVerified: boolean;
  executionVerified: boolean;
  renewalEvidence: {
    renewalLoanId: number;
    repayments: number;
    reversedRepayments: number;
    repaymentJournalRows: number;
    reversedRepaymentJournalRows: number;
  } | null;
  blockers: QuotationBlocker[];
}

export interface CostPreview {
  amortization: AmortizationPreview;
  initialNonFinancedFees: Money;
  payments: CostPayment[];
  vat: { interestVat: Money; feeVat: Money; totalTax: Money };
  accounting: AccountingReadiness;
  complete: boolean;
  blockers: QuotationBlocker[];
  previewHash: string;
}

/** Savings Plugin CreditFinancialAnalysisData.Request and .Analysis. */
export interface FinancialAnalysisRequest {
  quotation: AmortizationRequest;
  costPreviewHash: string;
}

export type RateStatus =
  | 'CALCULATED'
  | 'METHODOLOGY_UNAPPROVED'
  | 'INCOMPLETE_CASH_FLOW'
  | 'INVALID_CASH_FLOW'
  | 'AMBIGUOUS_CASH_FLOW'
  | 'NON_CONVERGENT';

export interface QuotationRate {
  status: RateStatus;
  annualPercentage: Money;
  method: string | null;
  methodVersion: string | null;
  annualizationDays: number | null;
  workingPrecision: number | null;
  presentationDigits: number | null;
  relativeResidualTolerance: Money;
  relativeResidual: Money;
  iterations: number | null;
}

type CashFlowKind =
  | 'GROSS_DISBURSEMENT'
  | 'DOWN_PAYMENT_APPLIED_TO_FINANCING_BASE'
  | 'RENEWAL_PAYOFF_APPLIED_TO_FINANCING_BASE'
  | 'ADJUSTMENTS_APPLIED_TO_FINANCING_BASE'
  | 'FINANCED_FEE_RETAINED'
  | 'FEE_DEDUCTED_AT_DISBURSEMENT'
  | 'SEPARATELY_PAID_FEE'
  | 'INSTALLMENT_FEE'
  | 'REPAYMENT_PRINCIPAL'
  | 'INTEREST'
  | 'RECOVERED_GRACE_INTEREST'
  | 'INTEREST_VAT'
  | 'FEE_VAT';

export interface DatedCashFlow {
  date: string;
  signedNetAmount: Money;
  lines: {
    kind: CashFlowKind;
    amount: Money;
    includedInCashFlow: boolean;
    repaymentPeriod: number | null;
    feeCode: string | null;
    coverageYear: number | null;
  }[];
}

export interface FinancialSummary {
  initialCustomerCashFlow: Money;
  totalFinancedPrincipal: Money;
  netDisbursement: Money;
  totalRepaymentPrincipal: Money;
  totalInterest: Money;
  totalGraceInterest: Money;
  totalVat: Money;
  totalCommissions: Money;
  totalRecurringCharges: Money;
  totalCustomerFinancingCost: Money;
}

export interface FinancialAnalysis {
  loanProductId: number;
  clientId: number;
  currencyCode: string;
  policy: PolicyReference;
  costPreviewHash: string;
  amortizationPreviewHash: string;
  financingPreviewHash: string;
  cashFlowConvention: string;
  methodologyVersion: string;
  cashFlows: DatedCashFlow[];
  summary: FinancialSummary;
  tir: QuotationRate;
  cat: QuotationRate;
  cashFlowComplete: boolean;
  financialReady: boolean;
  blockers: QuotationBlocker[];
}

/** Savings Plugin CreditOriginationReadinessData.Request and .Assessment. */
export interface OriginationReadinessRequest extends FinancialAnalysisRequest {
  creditLine: CreditLine;
  valuationReference: string | null;
  previousAssessmentHash: string | null;
}

export interface OriginationReadinessAssessment {
  policy: PolicyReference;
  businessDate: string;
  currencyCode: string;
  creditLine: CreditLine;
  customer: { clientId: number; type: CustomerType | null; active: boolean; eligible: boolean };
  productEligible: boolean;
  costPreviewHash: string;
  financingPreviewHash: string;
  amortizationPreviewHash: string;
  terms: ResolvedTerms;
  amounts: FinancingAmounts;
  financingLimits: {
    minimumNativePrincipal: Money;
    maximumNativePrincipal: Money;
    maximumCreditLinePrincipal: Money;
    maximumPermissiblePrincipal: Money;
    blockers: QuotationBlocker[];
  };
  ltv: {
    required: boolean;
    ready: boolean;
    exposureBasis: LtvExposureBasis | null;
    valuation: {
      reference: string;
      currencyCode: string;
      appraisedValue: Money;
      effectiveFrom: string;
      validThrough: string | null;
      approvedBy: number;
    } | null;
    maximumLtvPercentage: Money;
    proposedLtvPercentage: Money;
    proposedExposure: Money;
    maximumCollateralBackedExposure: Money;
    maximumPermissibleExposure: Money;
    remainingCapacity: Money;
    excessExposure: Money;
    blockers: QuotationBlocker[];
  };
  liquidCollateral: {
    required: boolean;
    balanceSufficient: boolean;
    ready: boolean;
    basis: LiquidCollateralBasis | null;
    percentage: Money;
    requiredAmount: Money;
    verifiedAvailableAmount: Money;
    shortfall: Money;
    evidence: CollateralEvidence[];
    blockers: QuotationBlocker[];
  };
  bonusedFees: FeeAssessment[];
  accounting: AccountingReadiness;
  servicing: { operation: string; evidenceStatus: 'CONFIGURATION_VERIFIED' | 'UNVERIFIED'; reason: string }[];
  nativeComparison: NativeComparison;
  simulatorParity: 'APPROVAL_EVIDENCE_UNAVAILABLE';
  tir: QuotationRate;
  cat: QuotationRate;
  capabilities: CapabilityStatus[];
  readyForOrigination: boolean;
  blockers: QuotationBlocker[];
  assessmentHash: string;
}

export interface AccountReference {
  id: number;
  productId: number;
  productName: string;
  accountNo: string;
  currency: { code: string };
  status: { active: boolean };
}

export interface CustomerAccounts {
  loanAccounts?: AccountReference[];
  savingsAccounts?: AccountReference[];
}

export interface QuotationFailure {
  kind: 'permission' | 'conflict' | 'invalid' | 'unavailable' | 'notPublished';
  details: readonly { field?: string; message: string }[];
}

/** An annual policy can further restrict the published per-fee treatment options. */
export function availableTreatments(fee: FeePolicy): FeeTreatment[] {
  const financedUpfront: AnnualFeeFinancing[] = [
    'FINANCE_FULL_TERM',
    'FINANCE_FIRST_YEAR_ONLY'
  ];
  return fee.allowedTreatments.filter((treatment) => {
    if (financedUpfront.includes(fee.annualFinancing)) return treatment === 'FINANCED';
    if (fee.annualFinancing === 'CUSTOMER_PAYS_FIRST_YEAR_FINANCE_SUBSEQUENT') return treatment !== 'FINANCED';
    return true;
  });
}
