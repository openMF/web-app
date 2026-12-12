/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AmortizationType,
  AnnualFeeFinancing,
  DeferredInterestTreatment,
  FeeCategory,
  FeePolicy,
  FeeRecurrence,
  FeeTreatment,
  GraceMode,
  RepaymentFrequency
} from 'app/products/loan-products/credit-product-policy/credit-product-policy.model';

type Money = string | null;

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

interface PreviewEvidence {
  loanProductId: number;
  clientId: number;
  currencyCode: string;
  currencyDigits: number;
  businessDate: string;
  policy: { loanProductId: number; version: number; policyHash: string; effectiveFrom: string; productCode: string };
  previewHash: string;
  complete: boolean;
  blockers: QuotationBlocker[];
}

export interface FeeAssessment {
  code: string;
  coverageYear: number;
  coverageFrom: string;
  collectionDate: string | null;
  collection: 'FINANCED_UPFRONT' | 'DISBURSEMENT_DEDUCTION' | 'PAID_SEPARATELY' | 'REPAYMENT_INSTALLMENT' | 'EXCLUDED';
  vatRate: Money;
  feeAmount: Money;
  feeVat: Money;
  total: Money;
}

export interface FinancingPreview extends PreviewEvidence {
  amounts: FinancingAmounts;
  renewal: { loanId: number; settlementAmount: Money; asOf: string; source: string } | null;
  collateral: { savingsAccountId: number; availableBalance: Money; source: string }[];
  charges: {
    code: string;
    name: string;
    category: FeeCategory;
    recurrence: FeeRecurrence;
    treatment: FeeTreatment;
    rate: Money;
    amount: Money;
    vatApplicable: boolean;
  }[];
  feeAssessments: FeeAssessment[];
  reconciliation: { step: string; operation: string; amount: Money; result: Money }[];
  readyForOrigination: boolean;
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

export interface AmortizationPreview extends PreviewEvidence {
  financing: FinancingPreview;
  terms: Terms & { firstRepaymentDate: string; maturityDate: string };
  schedule: {
    financedPrincipal: Money;
    fixedInstallment: Money;
    principalInstallment: Money;
    totals: { interest: Money; otherCharges: Money; payments: Money };
  } | null;
  nativeComparison: {
    status: 'MATCHED' | 'MISMATCHED' | 'NOT_EQUIVALENT' | 'NOT_COMPARED' | 'UNAVAILABLE';
    reasons: string[];
  };
  capabilities: {
    capability: 'QUOTATION_SUPPORTED' | 'NATIVE_SCHEDULE_VERIFIED' | 'FINANCIAL_EXECUTION_SUPPORTED';
    satisfied: boolean;
    reasons: string[];
  }[];
}

export interface CostPreview {
  amortization: AmortizationPreview;
  initialNonFinancedFees: Money;
  vat: { interestVat: Money; feeVat: Money; totalTax: Money };
  accounting: {
    transactionStrategy: string | null;
    allocationVerified: boolean;
    requiredMappingsVerified: boolean;
    executionVerified: boolean;
    blockers: QuotationBlocker[];
  };
  complete: boolean;
  blockers: QuotationBlocker[];
  previewHash: string;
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
