/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ValidatorFn } from '@angular/forms';
import {
  decimal,
  parseExactJson,
  serializeExactJson
} from 'app/products/saving-products/product-editor/interest-rate.model';
import { compareMoney, validMoney } from 'app/products/saving-products/product-editor/product-policy.model';
import { environment } from 'environments/environment';

/**
 * Contracts of the Savings Plugin `/v1/credit-product-policies` API (CreditProductPolicyData). The policy is plugin
 * metadata linked to one native loan product; native Fineract stays the financial authority.
 */
export type CreditLine = 'CSAF' | 'C_SIMPLE' | 'AUTO';
export type CustomerType = 'NATURAL_PERSON' | 'LEGAL_ENTITY';
/** PF (fixed payments) and PD (decreasing payments) are mutually exclusive per quotation. */
export type AmortizationType = 'PF' | 'PD';
export type InterestMethod = 'DECLINING_BALANCE' | 'FLAT';
export type DayCountConvention = 'THIRTY_360' | 'ACTUAL_360' | 'ACTUAL_365' | 'ACTUAL_ACTUAL';
export type RepaymentFrequency = 'DAYS' | 'WEEKS' | 'MONTHS' | 'SEMI_MONTHLY';
export type GraceMode = 'NONE' | 'INTEREST_ONLY' | 'ZERO_PAYMENT';
export type DeferredInterestTreatment =
  'NOT_APPLICABLE' | 'COLLECT_AT_FIRST_INSTALLMENT' | 'DISTRIBUTE_EVENLY' | 'CAPITALIZE' | 'WAIVE';
export type DownPaymentInputMode = 'PERCENTAGE' | 'AMOUNT';
export type FeeCategory =
  | 'ORIGINATION_COMMISSION'
  | 'LIFE_INSURANCE'
  | 'TRUST_ACCEPTANCE'
  | 'TRUST_ANNUAL_ADMINISTRATION'
  | 'EXECUTOR_FEE'
  | 'MEDIATION_AGREEMENT'
  | 'TAX_APPRAISAL'
  | 'COMMERCIAL_APPRAISAL'
  | 'NOTARY_FEES'
  | 'PUBLIC_REGISTRY'
  | 'GPS_FIRST_YEAR'
  | 'GPS_SUBSEQUENT_YEARS'
  | 'PROPERTY_INSURANCE'
  | 'OTHER';
export type FeeTreatment = 'FINANCED' | 'DEDUCTED_FROM_DISBURSEMENT' | 'PAID_SEPARATELY';
/** Whether the native charge amount of a taxable fee already includes VAT. */
export type VatAmountMode = 'TAX_INCLUSIVE' | 'TAX_EXCLUSIVE';
export type FeeRecurrence = 'ONE_TIME' | 'ANNUAL';
export type AnnualFeeFinancing =
  | 'NOT_APPLICABLE'
  | 'FINANCE_FULL_TERM'
  | 'CUSTOMER_PAYS_FIRST_YEAR_FINANCE_SUBSEQUENT'
  | 'FINANCE_FIRST_YEAR_ONLY'
  | 'EXCLUDE_FUTURE_YEARS';
export type LiquidCollateralBasis = 'BASE_AMOUNT_TO_FINANCE' | 'TOTAL_FINANCED_PRINCIPAL';
/** The quotation amount compared with the appraised value for the LTV cap. */
export type LtvExposureBasis =
  | 'QUOTATION_AMOUNT'
  | 'BASE_AMOUNT_TO_FINANCE'
  | 'TOTAL_FINANCED_PRINCIPAL'
  | 'GROSS_DISBURSEMENT'
  | 'NET_CUSTOMER_PROCEEDS';
/** Approved TIR methodology; quotations calculate TIR only when the effective published policy selects one. */
export type TirConvention = 'DATED_ACTUAL_365_FIXED';
export type BonusType = 'COMMISSION_DISCOUNT' | 'LIFE_INSURANCE_BONUS';
export type PolicyStatus = 'UNCONFIGURED' | 'DRAFT';
export type BlockerType = 'CONFIGURATION' | 'EXECUTION';
export type VersionStatus = 'SCHEDULED' | 'EFFECTIVE' | 'SUPERSEDED';

/** Template option lists, keyed by the backend enum names. */
export type OptionName =
  | 'CreditLine'
  | 'CustomerType'
  | 'AmortizationType'
  | 'InterestMethod'
  | 'DayCountConvention'
  | 'RepaymentFrequency'
  | 'GraceMode'
  | 'DeferredInterestTreatment'
  | 'DownPaymentInputMode'
  | 'FeeCategory'
  | 'FeeTreatment'
  | 'FeeRecurrence'
  | 'AnnualFeeFinancing'
  | 'LiquidCollateralBasis'
  | 'BonusType'
  | 'VatAmountMode'
  | 'LtvExposureBasis'
  | 'TirConvention';

/**
 * Option lists the plugin template does not advertise yet. They mirror the plugin enums; a list the template does
 * provide takes precedence.
 */
export const POLICY_FIELD_OPTIONS: Readonly<Partial<Record<OptionName, readonly string[]>>> = {
  VatAmountMode: [
    'TAX_INCLUSIVE',
    'TAX_EXCLUSIVE'
  ],
  LtvExposureBasis: [
    'QUOTATION_AMOUNT',
    'BASE_AMOUNT_TO_FINANCE',
    'TOTAL_FINANCED_PRINCIPAL',
    'GROSS_DISBURSEMENT',
    'NET_CUSTOMER_PROCEEDS'
  ],
  TirConvention: ['DATED_ACTUAL_365_FIXED']
};

/** Decimals stay exact decimal text in the client; rates and percentages are annual nominal percentages. */
export interface InterestRatePolicy {
  defaultAnnualRate: string;
  minimumAnnualRate: string;
  maximumAnnualRate: string;
  interestMethod: InterestMethod;
  dayCountConvention: DayCountConvention;
}
export interface TermPolicy {
  defaultNumberOfRepayments: number;
  minimumNumberOfRepayments: number;
  maximumNumberOfRepayments: number;
  repaymentEvery: number;
  repaymentFrequency: RepaymentFrequency;
}
export interface GracePolicy {
  amortizationType: AmortizationType;
  graceMode: GraceMode;
  principalGracePeriods: number;
  interestPaymentGracePeriods: number;
  maximumPrincipalGracePeriods: number;
  deferredInterestTreatment: DeferredInterestTreatment;
}
export interface DownPaymentPolicy {
  required: boolean;
  defaultPercentage: string | null;
  minimumPercentage: string;
  maximumPercentage: string;
  minimumAmount: string | null;
  maximumAmount: string | null;
  inputModes: DownPaymentInputMode[];
}
export interface RenewalPolicy {
  allowed: boolean;
  eligibleLoanProductIds: number[] | null;
  maximumShareOfQuotationPercentage: string | null;
}
/** References an existing native loan charge. */
export interface FeePolicy {
  code: string;
  category: FeeCategory;
  chargeId: number;
  recurrence: FeeRecurrence;
  defaultTreatment: FeeTreatment;
  allowedTreatments: FeeTreatment[];
  annualFinancing: AnnualFeeFinancing;
  vatApplicable: boolean;
  /** Only for taxable fees. Without it, quotations cannot price the fee or its VAT. */
  vatAmountMode: VatAmountMode | null;
}
/** References a native tax group; its components carry the VAT rate. */
export interface VatPolicy {
  taxGroupId: number;
  applyToInterest: boolean;
  applyToFees: boolean;
}
export interface CollateralPolicy {
  maximumLoanToValuePercentage: string | null;
  liquidCollateralPercentage: string;
  liquidCollateralBasis: LiquidCollateralBasis | null;
  eligibleCollateralSavingsProductIds: number[] | null;
  /** Only with a maximum LTV. Without it, quotations cannot assess LTV. */
  ltvExposureBasis: LtvExposureBasis | null;
}
/** A cap on the total financed principal of quotations in one classified credit line, in the product currency. */
export interface CreditLineLimit {
  creditLine: CreditLine;
  maximumFinancedPrincipal: string;
}
export interface BonusPolicy {
  code: string;
  type: BonusType;
  maximumPercentage: string;
  requiresAuthorization: boolean;
}
export interface AccountOverrides {
  amortizationTypeSelectable: boolean;
  interestRateOverridable: boolean;
  numberOfRepaymentsOverridable: boolean;
  principalGraceOverridable: boolean;
  downPaymentOverridable: boolean;
}
export interface CreditProductPolicy {
  productCode: string;
  displayName: string;
  applicability: CreditLine[];
  targetCustomerTypes: CustomerType[];
  currencyCode: string;
  supportedAmortizationTypes: AmortizationType[];
  defaultAmortizationType: AmortizationType;
  interestRate: InterestRatePolicy;
  term: TermPolicy;
  gracePolicies: GracePolicy[];
  downPayment: DownPaymentPolicy;
  renewal: RenewalPolicy;
  fees: FeePolicy[];
  vat: VatPolicy | null;
  collateral: CollateralPolicy | null;
  bonuses: BonusPolicy[];
  accountOverrides: AccountOverrides;
  tirConvention: TirConvention | null;
  /** Null when no credit line is capped. */
  creditLineLimits: CreditLineLimit[] | null;
}
export interface NativeOverrides {
  amortization: boolean | null;
  interestMethod: boolean | null;
  repaymentEvery: boolean | null;
  moratorium: boolean | null;
}
/** Native values as stored in core, including native enum ordinals. */
export interface NativeLoanProduct {
  loanProductId: number;
  name: string;
  shortName: string;
  currencyCode: string;
  currencyDigits: number;
  currencyMultiple: number | null;
  startDate: string | null;
  closeDate: string | null;
  defaultPrincipal: string | null;
  minimumPrincipal: string | null;
  maximumPrincipal: string | null;
  annualNominalInterestRate: string | null;
  nominalInterestRatePerPeriod: string | null;
  minimumNominalInterestRatePerPeriod: string | null;
  maximumNominalInterestRatePerPeriod: string | null;
  interestPeriodFrequency: number | null;
  interestMethod: number | null;
  amortizationMethod: number | null;
  equalAmortization: boolean;
  repaymentEvery: number | null;
  repaymentFrequency: number | null;
  numberOfRepayments: number | null;
  minimumNumberOfRepayments: number | null;
  maximumNumberOfRepayments: number | null;
  graceOnPrincipalPeriods: number | null;
  graceOnInterestPeriods: number | null;
  graceInterestFreePeriods: number | null;
  daysInMonth: number | null;
  daysInYear: number | null;
  loanScheduleType: string | null;
  interestRecalculationEnabled: boolean;
  floatingInterestRate: boolean;
  nativeDownPaymentEnabled: boolean;
  nativeDownPaymentPercentage: string | null;
  holdGuaranteeFunds: boolean;
  mandatoryGuaranteePercentage: string | null;
  multipleDisbursals: boolean;
  overrides: NativeOverrides | null;
  productChargeIds: number[];
}
export interface NativeCharge {
  chargeId: number;
  name: string;
  currencyCode: string;
  amount: string | null;
  appliesTo: number;
  chargeTime: number;
  calculation: number;
  paymentMode: number | null;
  penalty: boolean;
  active: boolean;
  minimumCap: string | null;
  maximumCap: string | null;
  taxGroupId: number | null;
}
export interface NativeTaxGroup {
  taxGroupId: number;
  name: string;
  activePercentage: string;
  activeComponents: number;
}
export interface NativeProductReference {
  productId: number;
  name: string;
  currencyCode: string;
  closeDate: string | null;
}
export interface NativeContext {
  product: NativeLoanProduct;
  charges: NativeCharge[];
  taxGroup: NativeTaxGroup | null;
  renewalLoanProducts: NativeProductReference[];
  collateralSavingsProducts: NativeProductReference[];
}
export interface Blocker {
  code: string;
  type: BlockerType;
  field: string | null;
  detail: string | null;
}
/** `nativeExecutionReady` stays false until native Fineract can execute PF/PD policies. */
export interface Readiness {
  policyValid: boolean;
  configurationReady: boolean;
  nativeExecutionReady: boolean;
  nativeConfigurationChanged: boolean;
  blockers: Blocker[];
}
export interface Capability {
  feature: string;
  configurationSupported: boolean;
  nativeExecutionSupported: boolean;
  detail: string | null;
}
export interface CreditPolicyTemplate {
  capabilities: Capability[];
  options: Partial<Record<OptionName, string[]>>;
  readPermission: string;
  updatePermission: string;
  publishPermission: string;
  restrictions: string[];
}
export interface VersionSummary {
  version: number;
  draftRevision: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: VersionStatus;
  policyHash: string;
  publishedAtUtc: string;
}
export interface CreditPolicyConfiguration {
  loanProductId: number;
  revision: number;
  status: PolicyStatus;
  policy: CreditProductPolicy | null;
  nativeContext: NativeContext;
  readiness: Readiness | null;
  latestVersion: VersionSummary | null;
  effectiveVersion: VersionSummary | null;
  capabilities: Capability[];
}
export interface CreditPolicyValidation {
  loanProductId: number;
  currentRevision: number;
  policy: CreditProductPolicy;
  nativeContext: NativeContext;
  readiness: Readiness;
}
export interface CreditPolicyReadiness {
  loanProductId: number;
  revision: number;
  status: PolicyStatus;
  publishable: boolean;
  readiness: Readiness;
  capabilities: Capability[];
}
/** An immutable published version. */
export interface CreditPolicyVersion {
  loanProductId: number;
  version: number;
  draftRevision: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: VersionStatus;
  productCode: string;
  policyHash: string;
  publishedBy: number;
  publishedAtUtc: string;
  businessDate: string;
  policy: CreditProductPolicy;
  nativeContext: NativeContext;
  readinessAtPublication: Readiness;
}
export interface CreditPolicyAudit {
  loanProductId: number;
  operation: string;
  previousRevision: number;
  revision: number;
  publishedVersion: number | null;
  effectiveFrom: string | null;
  actorId: number;
  recordedAtUtc: string;
  businessDate: string | null;
  changedFields: string[];
  previousPolicy: CreditProductPolicy | null;
  newPolicy: CreditProductPolicy | null;
}

export const CREDIT_POLICY_PERMISSIONS = {
  read: 'READ_CREDIT_PRODUCT_POLICY',
  update: 'UPDATE_CREDIT_PRODUCT_POLICY',
  publish: 'PUBLISH_CREDIT_PRODUCT_POLICY'
} as const;

/**
 * Mirrors the plugin's `hasAnyAuthority('ALL_FUNCTIONS', permission)`: ALL_FUNCTIONS_READ is not enough. With RBAC
 * disabled the UI shows every action, as `*mifosxHasPermission` does, and the backend still decides.
 */
export function creditPolicyPermission(
  permissions: readonly string[] | null | undefined,
  permission: string,
  rbacEnabled: boolean = environment.productionModeEnableRBAC
): boolean {
  if (!rbacEnabled) return true;
  return !!permission && !!permissions && (permissions.includes('ALL_FUNCTIONS') || permissions.includes(permission));
}

/** Every decimal field of the policy and its native context; they are read and written as exact decimal text. */
export const CREDIT_POLICY_DECIMAL_FIELDS: readonly string[] = [
  'defaultAnnualRate',
  'minimumAnnualRate',
  'maximumAnnualRate',
  'defaultPercentage',
  'minimumPercentage',
  'maximumPercentage',
  'minimumAmount',
  'maximumAmount',
  'maximumShareOfQuotationPercentage',
  'maximumLoanToValuePercentage',
  'liquidCollateralPercentage',
  'maximumFinancedPrincipal',
  'defaultPrincipal',
  'minimumPrincipal',
  'maximumPrincipal',
  'annualNominalInterestRate',
  'nominalInterestRatePerPeriod',
  'minimumNominalInterestRatePerPeriod',
  'maximumNominalInterestRatePerPeriod',
  'nativeDownPaymentPercentage',
  'mandatoryGuaranteePercentage',
  'amount',
  'minimumCap',
  'maximumCap',
  'activePercentage'
];

/**
 * Parse decimal tokens before JSON.parse can turn them into binary floats. Every credit policy endpoint answers with a
 * body, so an empty body or a top-level null is a failed response, not data.
 */
export function parseCreditPolicyJson<T>(text: string): T {
  const value = text ? parseExactJson<T>(text, CREDIT_POLICY_DECIMAL_FIELDS) : null;
  if (value === null || value === undefined) throw new Error('Empty credit product policy response');
  return value;
}

export function serializeWriteRequest(expectedRevision: number, policy: CreditProductPolicy): string {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Invalid revision');
  return serializeExactJson({ expectedRevision, policy }, CREDIT_POLICY_DECIMAL_FIELDS);
}

/** UI sections; issues, server errors, blockers and changed fields are grouped by them. */
export type PolicySection = 'general' | 'amortization' | 'grace' | 'downPayment' | 'fees' | 'vatCollateral';
export const POLICY_SECTIONS: readonly PolicySection[] = [
  'general',
  'amortization',
  'grace',
  'downPayment',
  'fees',
  'vatCollateral'
];
const SECTION_BY_FIELD: Record<string, PolicySection> = {
  productCode: 'general',
  displayName: 'general',
  applicability: 'general',
  targetCustomerTypes: 'general',
  currencyCode: 'general',
  creditLineLimits: 'general',
  loanProductId: 'general',
  nativeContext: 'general',
  policy: 'general',
  supportedAmortizationTypes: 'amortization',
  defaultAmortizationType: 'amortization',
  interestRate: 'amortization',
  term: 'amortization',
  tirConvention: 'amortization',
  'accountOverrides.amortizationTypeSelectable': 'amortization',
  'accountOverrides.interestRateOverridable': 'amortization',
  'accountOverrides.numberOfRepaymentsOverridable': 'amortization',
  accountOverrides: 'amortization',
  gracePolicies: 'grace',
  'accountOverrides.principalGraceOverridable': 'grace',
  downPayment: 'downPayment',
  'accountOverrides.downPaymentOverridable': 'downPayment',
  renewal: 'downPayment',
  fees: 'fees',
  vat: 'vatCollateral',
  collateral: 'vatCollateral',
  bonuses: 'vatCollateral'
};
/** The section of a backend field path such as `fees[2].chargeId`; null for request-level fields. */
export function sectionOf(field: string | null | undefined): PolicySection | null {
  let path = (field || '').replace(/\[\d+\]/g, '');
  while (path) {
    if (SECTION_BY_FIELD[path]) return SECTION_BY_FIELD[path];
    path = path.includes('.') ? path.slice(0, path.lastIndexOf('.')) : '';
  }
  return null;
}
/** Canonical JSON text: object members sorted by key, null members omitted, array order kept, decimals as text. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const members = Object.keys(record)
      .filter((key) => record[key] !== null && record[key] !== undefined)
      .sort()
      .map((key) => JSON.stringify(key) + ':' + canonicalJson(record[key]));
    return '{' + members.join(',') + '}';
  }
  return JSON.stringify(value ?? null);
}
/** Top-level policy fields whose values differ; only data both policies carry is compared. */
export function changedPolicyFields(
  previous: CreditProductPolicy | null | undefined,
  next: CreditProductPolicy | null | undefined
): string[] {
  if (!previous || !next) return [];
  const keys = new Set([
    ...Object.keys(previous),
    ...Object.keys(next)
  ]);
  return [...keys]
    .filter(
      (key) =>
        canonicalJson(previous[key as keyof CreditProductPolicy]) !==
        canonicalJson(next[key as keyof CreditProductPolicy])
    )
    .sort();
}

export interface PolicyIssue {
  field: string;
  key: string;
}
export interface NativeIdentity {
  currencyCode: string;
  currencyDigits: number;
}

const PRODUCT_CODE = /^[A-Z0-9_-]{2,30}$/;
const ROW_CODE = /^[A-Z0-9_]{1,40}$/;
const PRINTABLE = /^[^\x00-\x1f\x7f-\x9f]*$/;
const MAXIMUM_ANNUAL_RATE = '1000';
const MAXIMUM_REPAYMENTS = 600;
const MAXIMUM_REPAYMENT_EVERY = 100;
const MAXIMUM_FEES = 30;
const MAXIMUM_BONUSES = 10;

/** A plain non-negative decimal the backend accepts: at most 13 integer and 6 fractional digits. */
export function validDecimal(value: unknown): value is string {
  return decimal(value, 6);
}
function positive(value: string): boolean {
  return validDecimal(value) && compareMoney(value, '0') > 0;
}
function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 999999999;
}
function duplicates<T>(values: readonly T[]): boolean {
  return new Set(values).size !== values.length;
}

/**
 * Client-side mirror of CreditProductPolicyValidation, so contradictory input is caught before it is sent. The
 * backend still validates every request and remains authoritative.
 */
export function policyIssues(p: CreditProductPolicy, native: NativeIdentity | null): PolicyIssue[] {
  const issues: PolicyIssue[] = [];
  const fail = (field: string, key: string) => issues.push({ field, key });
  const requiredDecimal = (value: string | null, field: string): value is string => {
    if (value == null || value === '') fail(field, 'Required');
    else if (!validDecimal(value)) fail(field, 'Decimal');
    else return true;
    return false;
  };
  const optionalDecimal = (value: string | null, field: string): boolean => {
    if (value == null || value === '') return false;
    if (validDecimal(value)) return true;
    fail(field, 'Decimal');
    return false;
  };
  const requiredInteger = (value: number | null, field: string): value is number => {
    if (value == null) fail(field, 'Required');
    else if (!integer(value)) fail(field, 'Integer');
    else return true;
    return false;
  };
  const overrides = p.accountOverrides;

  // General
  if (!PRODUCT_CODE.test(p.productCode || '')) fail('productCode', 'ProductCode');
  if (!p.displayName?.trim() || p.displayName.length > 100 || !PRINTABLE.test(p.displayName))
    fail('displayName', 'DisplayName');
  if (!p.applicability?.length) fail('applicability', 'ApplicabilityRequired');
  if (!p.targetCustomerTypes?.length) fail('targetCustomerTypes', 'CustomerTypesRequired');
  if (native && p.currencyCode !== native.currencyCode) fail('currencyCode', 'CurrencyMismatch');

  // Credit-line caps: at most one positive principal cap per classified credit line, in the product currency.
  const limits = p.creditLineLimits || [];
  limits.forEach((limit, i) => {
    const field = `creditLineLimits[${i}]`;
    if (!limit.creditLine) fail(field + '.creditLine', 'Required');
    else if (!p.applicability?.includes(limit.creditLine)) fail(field + '.creditLine', 'CreditLineNotClassified');
    else if (limits.findIndex((other) => other.creditLine === limit.creditLine) !== i)
      fail(field + '.creditLine', 'CreditLineDuplicate');
    const amount = field + '.maximumFinancedPrincipal';
    if (requiredDecimal(limit.maximumFinancedPrincipal, amount)) {
      if (!positive(limit.maximumFinancedPrincipal)) fail(amount, 'PositiveAmount');
      else if (native && !validMoney(limit.maximumFinancedPrincipal, native.currencyDigits))
        fail(amount, 'CurrencyPrecision');
    }
  });

  // Amortization: PF and PD may both be offered, but each quotation selects exactly one.
  const types = p.supportedAmortizationTypes || [];
  if (!types.length) fail('supportedAmortizationTypes', 'AmortizationRequired');
  if (!p.defaultAmortizationType || !types.includes(p.defaultAmortizationType))
    fail('defaultAmortizationType', 'DefaultAmortization');
  if (types.length && overrides.amortizationTypeSelectable !== types.length > 1)
    fail('accountOverrides.amortizationTypeSelectable', 'AmortizationSelectable');

  // Interest
  const rate = p.interestRate;
  const rates = [
    requiredDecimal(rate.minimumAnnualRate, 'interestRate.minimumAnnualRate'),
    requiredDecimal(rate.defaultAnnualRate, 'interestRate.defaultAnnualRate'),
    requiredDecimal(rate.maximumAnnualRate, 'interestRate.maximumAnnualRate')
  ];
  if (!rate.interestMethod) fail('interestRate.interestMethod', 'Required');
  if (!rate.dayCountConvention) fail('interestRate.dayCountConvention', 'Required');
  if (rates.every(Boolean)) {
    if (
      compareMoney(rate.minimumAnnualRate, rate.defaultAnnualRate) > 0 ||
      compareMoney(rate.defaultAnnualRate, rate.maximumAnnualRate) > 0 ||
      compareMoney(rate.maximumAnnualRate, MAXIMUM_ANNUAL_RATE) > 0
    )
      fail('interestRate', 'RateOrder');
    else if (
      !overrides.interestRateOverridable &&
      (compareMoney(rate.minimumAnnualRate, rate.defaultAnnualRate) !== 0 ||
        compareMoney(rate.maximumAnnualRate, rate.defaultAnnualRate) !== 0)
    )
      fail('interestRate', 'FixedRate');
  }
  if (rate.interestMethod === 'FLAT' && types.includes('PD')) fail('interestRate.interestMethod', 'PdDecliningBalance');

  // Term
  const term = p.term;
  const terms = [
    requiredInteger(term.minimumNumberOfRepayments, 'term.minimumNumberOfRepayments'),
    requiredInteger(term.defaultNumberOfRepayments, 'term.defaultNumberOfRepayments'),
    requiredInteger(term.maximumNumberOfRepayments, 'term.maximumNumberOfRepayments')
  ];
  if (
    terms.every(Boolean) &&
    (term.minimumNumberOfRepayments < 1 ||
      term.minimumNumberOfRepayments > term.defaultNumberOfRepayments ||
      term.defaultNumberOfRepayments > term.maximumNumberOfRepayments ||
      term.maximumNumberOfRepayments > MAXIMUM_REPAYMENTS)
  )
    fail('term', 'TermOrder');
  if (requiredInteger(term.repaymentEvery, 'term.repaymentEvery')) {
    if (term.repaymentEvery < 1 || term.repaymentEvery > MAXIMUM_REPAYMENT_EVERY)
      fail('term.repaymentEvery', 'RepaymentEvery');
    else if (term.repaymentFrequency === 'SEMI_MONTHLY' && term.repaymentEvery !== 1)
      fail('term.repaymentEvery', 'SemiMonthly');
  }
  if (!term.repaymentFrequency) fail('term.repaymentFrequency', 'Required');

  // Grace: exactly one policy per supported amortization type.
  const graceTypes = (p.gracePolicies || []).map((g) => g.amortizationType);
  if (duplicates(graceTypes) || graceTypes.length !== types.length || types.some((t) => !graceTypes.includes(t)))
    fail('gracePolicies', 'GracePerType');
  (p.gracePolicies || []).forEach((g, i) => {
    const field = `gracePolicies[${i}]`;
    if (!g.graceMode) return fail(field + '.graceMode', 'Required');
    const counts = [
      requiredInteger(g.principalGracePeriods, field + '.principalGracePeriods'),
      requiredInteger(g.maximumPrincipalGracePeriods, field + '.maximumPrincipalGracePeriods')
    ];
    if (!counts.every(Boolean)) return;
    if (g.graceMode === 'NONE' && (g.principalGracePeriods || g.maximumPrincipalGracePeriods)) fail(field, 'GraceNone');
    if (g.graceMode !== 'NONE' && g.principalGracePeriods < 1) fail(field + '.principalGracePeriods', 'GracePeriods');
    const treatment = g.deferredInterestTreatment;
    if (!treatment || (g.graceMode === 'ZERO_PAYMENT') === (treatment === 'NOT_APPLICABLE'))
      fail(field + '.deferredInterestTreatment', 'GraceTreatment');
    if (g.maximumPrincipalGracePeriods < g.principalGracePeriods)
      fail(field + '.maximumPrincipalGracePeriods', 'GraceMaximum');
    else if (!overrides.principalGraceOverridable && g.maximumPrincipalGracePeriods !== g.principalGracePeriods)
      fail(field + '.maximumPrincipalGracePeriods', 'GraceRange');
    if (integer(term.minimumNumberOfRepayments) && g.maximumPrincipalGracePeriods >= term.minimumNumberOfRepayments)
      fail(field + '.maximumPrincipalGracePeriods', 'GraceTerm');
  });

  // Down payment: percentages of the quotation amount, amounts in the product currency.
  const d = p.downPayment;
  const bounds = [
    requiredDecimal(d.minimumPercentage, 'downPayment.minimumPercentage'),
    requiredDecimal(d.maximumPercentage, 'downPayment.maximumPercentage')
  ];
  const defaultValid = optionalDecimal(d.defaultPercentage, 'downPayment.defaultPercentage');
  const amounts = [
    optionalDecimal(d.minimumAmount, 'downPayment.minimumAmount'),
    optionalDecimal(d.maximumAmount, 'downPayment.maximumAmount')
  ];
  if (!d.inputModes?.length) fail('downPayment.inputModes', 'InputModes');
  if (bounds.every(Boolean)) {
    if (compareMoney(d.minimumPercentage, d.maximumPercentage) > 0 || compareMoney(d.maximumPercentage, '100') >= 0)
      fail('downPayment', 'DownPaymentOrder');
    else if (
      defaultValid &&
      (compareMoney(d.defaultPercentage, d.minimumPercentage) < 0 ||
        compareMoney(d.defaultPercentage, d.maximumPercentage) > 0)
    )
      fail('downPayment.defaultPercentage', 'DownPaymentDefault');
    if (d.required !== (positive(d.minimumPercentage) || positive(d.minimumAmount)))
      fail('downPayment.required', 'DownPaymentRequired');
    if (
      !overrides.downPaymentOverridable &&
      (!defaultValid ||
        compareMoney(d.minimumPercentage, d.defaultPercentage) !== 0 ||
        compareMoney(d.maximumPercentage, d.defaultPercentage) !== 0)
    )
      fail('downPayment', 'DownPaymentFixed');
  }
  if (amounts.every(Boolean) && compareMoney(d.minimumAmount, d.maximumAmount) > 0)
    fail('downPayment.maximumAmount', 'DownPaymentAmounts');
  if (native)
    ([
        'minimumAmount',
        'maximumAmount'
      ] as const).forEach((name, index) => {
      if (amounts[index] && !validMoney(d[name], native.currencyDigits))
        fail('downPayment.' + name, 'CurrencyPrecision');
    });

  // Renewal
  const r = p.renewal;
  if (r.allowed) {
    if (!r.eligibleLoanProductIds?.length) fail('renewal.eligibleLoanProductIds', 'RenewalProducts');
    if (
      optionalDecimal(r.maximumShareOfQuotationPercentage, 'renewal.maximumShareOfQuotationPercentage') &&
      (!positive(r.maximumShareOfQuotationPercentage) || compareMoney(r.maximumShareOfQuotationPercentage, '100') > 0)
    )
      fail('renewal.maximumShareOfQuotationPercentage', 'PercentageRange');
  }

  // Fees and recurring costs
  const fees = p.fees || [];
  if (fees.length > MAXIMUM_FEES) fail('fees', 'FeesLimit');
  fees.forEach((f, i) => {
    const field = `fees[${i}]`;
    if (!ROW_CODE.test(f.code || '')) fail(field + '.code', 'RowCode');
    else if (fees.findIndex((other) => other.code === f.code) !== i) fail(field + '.code', 'FeeCodeDuplicate');
    if (!f.category) fail(field + '.category', 'Required');
    if (f.chargeId == null) fail(field + '.chargeId', 'Required');
    else if (fees.findIndex((other) => other.chargeId === f.chargeId) !== i)
      fail(field + '.chargeId', 'FeeChargeDuplicate');
    if (!f.recurrence) fail(field + '.recurrence', 'Required');
    if (!f.allowedTreatments?.length) fail(field + '.allowedTreatments', 'FeeTreatments');
    if (!f.defaultTreatment) fail(field + '.defaultTreatment', 'Required');
    else if (f.allowedTreatments?.length && !f.allowedTreatments.includes(f.defaultTreatment))
      fail(field + '.defaultTreatment', 'FeeDefaultTreatment');
    if (!f.annualFinancing) fail(field + '.annualFinancing', 'Required');
    else if (f.recurrence && (f.recurrence === 'ANNUAL') === (f.annualFinancing === 'NOT_APPLICABLE'))
      fail(field + '.annualFinancing', 'FeeAnnualPolicy');
    else if ([
        'FINANCE_FULL_TERM',
        'FINANCE_FIRST_YEAR_ONLY'
      ].includes(
        f.annualFinancing
      ) && f.defaultTreatment !== 'FINANCED') fail(field + '.defaultTreatment', 'FeeFinancedFirstYear');
    else if (
      f.annualFinancing === 'CUSTOMER_PAYS_FIRST_YEAR_FINANCE_SUBSEQUENT' &&
      (f.defaultTreatment === 'FINANCED' || !f.allowedTreatments?.includes('FINANCED'))
    )
      fail(field + '.allowedTreatments', 'FeeCustomerFirstYear');
    if (!f.vatApplicable && f.vatAmountMode) fail(field + '.vatAmountMode', 'FeeVatAmountMode');
    if (f.vatApplicable && !p.vat?.applyToFees) fail(field + '.vatApplicable', 'FeeVat');
  });

  // VAT: the rate always comes from the native tax group.
  if (p.vat) {
    if (p.vat.taxGroupId == null) fail('vat.taxGroupId', 'Required');
    if (!p.vat.applyToInterest && !p.vat.applyToFees) fail('vat', 'VatScope');
  }

  // Collateral, LTV and liquid guarantees
  const c = p.collateral;
  if (c) {
    if (
      optionalDecimal(c.maximumLoanToValuePercentage, 'collateral.maximumLoanToValuePercentage') &&
      (!positive(c.maximumLoanToValuePercentage) || compareMoney(c.maximumLoanToValuePercentage, '100') > 0)
    )
      fail('collateral.maximumLoanToValuePercentage', 'PercentageRange');
    if (!c.maximumLoanToValuePercentage && c.ltvExposureBasis)
      fail('collateral.ltvExposureBasis', 'LtvBasisWithoutLimit');
    if (requiredDecimal(c.liquidCollateralPercentage, 'collateral.liquidCollateralPercentage')) {
      if (compareMoney(c.liquidCollateralPercentage, '100') > 0)
        fail('collateral.liquidCollateralPercentage', 'PercentageRange');
      else if (!positive(c.liquidCollateralPercentage)) {
        if (!c.maximumLoanToValuePercentage) fail('collateral', 'CollateralEmpty');
      } else {
        if (!c.liquidCollateralBasis) fail('collateral.liquidCollateralBasis', 'Required');
        if (!c.eligibleCollateralSavingsProductIds?.length)
          fail('collateral.eligibleCollateralSavingsProductIds', 'CollateralProducts');
      }
    }
  }

  // Commission and life-insurance bonuses
  const bonuses = p.bonuses || [];
  if (bonuses.length > MAXIMUM_BONUSES) fail('bonuses', 'BonusesLimit');
  bonuses.forEach((b, i) => {
    const field = `bonuses[${i}]`;
    if (!ROW_CODE.test(b.code || '')) fail(field + '.code', 'RowCode');
    else if (bonuses.findIndex((other) => other.code === b.code) !== i) fail(field + '.code', 'BonusCodeDuplicate');
    if (!b.type) fail(field + '.type', 'Required');
    if (
      requiredDecimal(b.maximumPercentage, field + '.maximumPercentage') &&
      (!positive(b.maximumPercentage) || compareMoney(b.maximumPercentage, '100') > 0)
    )
      fail(field + '.maximumPercentage', 'PercentageRange');
  });
  return issues;
}

function graceGroup(builder: FormBuilder, type: AmortizationType, value?: GracePolicy) {
  return builder.group({
    amortizationType: builder.nonNullable.control<AmortizationType>(type),
    graceMode: builder.control<GraceMode | null>(value?.graceMode ?? 'NONE'),
    principalGracePeriods: builder.control<number | null>(value?.principalGracePeriods ?? 0),
    maximumPrincipalGracePeriods: builder.control<number | null>(value?.maximumPrincipalGracePeriods ?? 0),
    deferredInterestTreatment: builder.control<DeferredInterestTreatment | null>(
      value?.deferredInterestTreatment ?? 'NOT_APPLICABLE'
    )
  });
}
export function feeGroup(builder: FormBuilder, value?: FeePolicy) {
  return builder.group({
    code: builder.nonNullable.control(value?.code ?? ''),
    category: builder.control<FeeCategory | null>(value?.category ?? null),
    chargeId: builder.control<number | null>(value?.chargeId ?? null),
    recurrence: builder.control<FeeRecurrence | null>(value?.recurrence ?? null),
    defaultTreatment: builder.control<FeeTreatment | null>(value?.defaultTreatment ?? null),
    allowedTreatments: builder.nonNullable.control<FeeTreatment[]>(value?.allowedTreatments ?? []),
    annualFinancing: builder.control<AnnualFeeFinancing | null>(value?.annualFinancing ?? null),
    vatApplicable: builder.nonNullable.control(value?.vatApplicable ?? false),
    vatAmountMode: builder.control<VatAmountMode | null>(value?.vatAmountMode ?? null)
  });
}
export function creditLineLimitGroup(builder: FormBuilder, value?: CreditLineLimit) {
  return builder.group({
    creditLine: builder.control<CreditLine | null>(value?.creditLine ?? null),
    maximumFinancedPrincipal: builder.nonNullable.control(value?.maximumFinancedPrincipal ?? '')
  });
}
export function bonusGroup(builder: FormBuilder, value?: BonusPolicy) {
  return builder.group({
    code: builder.nonNullable.control(value?.code ?? ''),
    type: builder.control<BonusType | null>(value?.type ?? null),
    maximumPercentage: builder.nonNullable.control(value?.maximumPercentage ?? ''),
    requiresAuthorization: builder.nonNullable.control(value?.requiresAuthorization ?? false)
  });
}
export type GraceForm = ReturnType<typeof graceGroup>;
export type FeeForm = ReturnType<typeof feeGroup>;
export type BonusForm = ReturnType<typeof bonusGroup>;
export type CreditLineLimitForm = ReturnType<typeof creditLineLimitGroup>;

export function createCreditPolicyForm(builder: FormBuilder) {
  const text = () => builder.nonNullable.control('');
  const flag = () => builder.nonNullable.control(false);
  return builder.group({
    productCode: text(),
    displayName: text(),
    applicability: builder.nonNullable.control<CreditLine[]>([]),
    targetCustomerTypes: builder.nonNullable.control<CustomerType[]>([]),
    currencyCode: text(),
    creditLineLimits: builder.array<CreditLineLimitForm>([]),
    supportedAmortizationTypes: builder.nonNullable.control<AmortizationType[]>([]),
    defaultAmortizationType: builder.control<AmortizationType | null>(null),
    interestRate: builder.group({
      defaultAnnualRate: text(),
      minimumAnnualRate: text(),
      maximumAnnualRate: text(),
      interestMethod: builder.control<InterestMethod | null>(null),
      dayCountConvention: builder.control<DayCountConvention | null>(null)
    }),
    term: builder.group({
      defaultNumberOfRepayments: builder.control<number | null>(null),
      minimumNumberOfRepayments: builder.control<number | null>(null),
      maximumNumberOfRepayments: builder.control<number | null>(null),
      repaymentEvery: builder.control<number | null>(null),
      repaymentFrequency: builder.control<RepaymentFrequency | null>(null)
    }),
    tirConvention: builder.control<TirConvention | null>(null),
    gracePolicies: builder.array<GraceForm>([]),
    downPayment: builder.group({
      required: flag(),
      defaultPercentage: text(),
      minimumPercentage: text(),
      maximumPercentage: text(),
      minimumAmount: text(),
      maximumAmount: text(),
      inputModes: builder.nonNullable.control<DownPaymentInputMode[]>([])
    }),
    renewal: builder.group({
      allowed: flag(),
      eligibleLoanProductIds: builder.nonNullable.control<number[]>([]),
      maximumShareOfQuotationPercentage: text()
    }),
    fees: builder.array<FeeForm>([]),
    vat: builder.group({
      enabled: flag(),
      taxGroupId: builder.control<number | null>(null),
      applyToInterest: flag(),
      applyToFees: flag()
    }),
    collateral: builder.group({
      enabled: flag(),
      maximumLoanToValuePercentage: text(),
      ltvExposureBasis: builder.control<LtvExposureBasis | null>(null),
      liquidCollateralPercentage: text(),
      liquidCollateralBasis: builder.control<LiquidCollateralBasis | null>(null),
      eligibleCollateralSavingsProductIds: builder.nonNullable.control<number[]>([])
    }),
    bonuses: builder.array<BonusForm>([]),
    accountOverrides: builder.group({
      amortizationTypeSelectable: flag(),
      interestRateOverridable: flag(),
      numberOfRepaymentsOverridable: flag(),
      principalGraceOverridable: flag(),
      downPaymentOverridable: flag()
    })
  });
}
export type CreditPolicyForm = ReturnType<typeof createCreditPolicyForm>;

/** Keeps exactly one grace policy per supported amortization type, preserving existing entries. */
export function syncGracePolicies(form: CreditPolicyForm, builder: FormBuilder): void {
  const types = form.controls.supportedAmortizationTypes.value;
  const grace = form.controls.gracePolicies;
  for (let i = grace.length - 1; i >= 0; i--) {
    if (!types.includes(grace.at(i).controls.amortizationType.value)) grace.removeAt(i);
  }
  types.forEach((type) => {
    if (!grace.controls.some((row) => row.controls.amortizationType.value === type))
      grace.push(graceGroup(builder, type));
  });
}

/** Loads a stored policy, or a blank policy for the native product, into the form and marks it pristine. */
export function patchCreditPolicyForm(
  form: CreditPolicyForm,
  builder: FormBuilder,
  policy: CreditProductPolicy | null,
  native: { currencyCode: string; name: string } | null
): void {
  const text = (value: string | null | undefined) => value ?? '';
  form.controls.creditLineLimits.clear({ emitEvent: false });
  form.controls.gracePolicies.clear({ emitEvent: false });
  form.controls.fees.clear({ emitEvent: false });
  form.controls.bonuses.clear({ emitEvent: false });
  form.reset(undefined, { emitEvent: false });
  if (!policy) {
    // A new policy only inherits the native identity; every financial choice is left to the administrator.
    form.patchValue(
      { currencyCode: native?.currencyCode ?? '', displayName: native?.name ?? '' },
      { emitEvent: false }
    );
  } else {
    (policy.creditLineLimits || []).forEach((limit) =>
      form.controls.creditLineLimits.push(creditLineLimitGroup(builder, limit), { emitEvent: false })
    );
    policy.gracePolicies.forEach((g) =>
      form.controls.gracePolicies.push(graceGroup(builder, g.amortizationType, g), { emitEvent: false })
    );
    policy.fees.forEach((f) => form.controls.fees.push(feeGroup(builder, f), { emitEvent: false }));
    policy.bonuses.forEach((b) => form.controls.bonuses.push(bonusGroup(builder, b), { emitEvent: false }));
    const d = policy.downPayment,
      r = policy.renewal,
      c = policy.collateral;
    form.patchValue(
      {
        productCode: policy.productCode,
        displayName: policy.displayName,
        applicability: [...policy.applicability],
        targetCustomerTypes: [...policy.targetCustomerTypes],
        currencyCode: policy.currencyCode,
        supportedAmortizationTypes: [...policy.supportedAmortizationTypes],
        defaultAmortizationType: policy.defaultAmortizationType,
        interestRate: { ...policy.interestRate },
        term: { ...policy.term },
        // A policy saved before these fields existed has no member at all; patching undefined would keep it.
        tirConvention: policy.tirConvention ?? null,
        downPayment: {
          ...d,
          defaultPercentage: text(d.defaultPercentage),
          minimumAmount: text(d.minimumAmount),
          maximumAmount: text(d.maximumAmount),
          inputModes: [...d.inputModes]
        },
        renewal: {
          allowed: r.allowed,
          eligibleLoanProductIds: [...(r.eligibleLoanProductIds || [])],
          maximumShareOfQuotationPercentage: text(r.maximumShareOfQuotationPercentage)
        },
        vat: policy.vat ? { enabled: true, ...policy.vat } : { enabled: false },
        collateral: c
          ? {
              enabled: true,
              maximumLoanToValuePercentage: text(c.maximumLoanToValuePercentage),
              ltvExposureBasis: c.ltvExposureBasis ?? null,
              liquidCollateralPercentage: c.liquidCollateralPercentage,
              liquidCollateralBasis: c.liquidCollateralBasis,
              eligibleCollateralSavingsProductIds: [...(c.eligibleCollateralSavingsProductIds || [])]
            }
          : { enabled: false },
        accountOverrides: { ...policy.accountOverrides }
      },
      { emitEvent: false }
    );
  }
  form.updateValueAndValidity();
  form.markAsPristine();
  form.markAsUntouched();
}

/** Interest-payment grace is fixed by the grace mode: zero-payment grace defers interest for every grace period. */
export function interestPaymentGrace(mode: GraceMode | null, principalGracePeriods: number | null): number {
  return mode === 'ZERO_PAYMENT' ? (principalGracePeriods ?? 0) : 0;
}

/** Every member of T, whatever its value type: a policy field the mapping omits is a compile error. */
type Complete<T> = Record<keyof T, unknown>;

/**
 * Converts the form into the backend policy. The plugin's PUT replaces the whole policy, so every policy field must be
 * mapped here or a save erases it. Only conditionally inapplicable values are cleared (disabled sections, grace
 * without deferral, one-time fees, the VAT amount mode of untaxed fees, an LTV basis without an LTV cap, renewal and
 * liquid collateral that are switched off); no financial choice is inferred.
 */
export function toCreditPolicy(form: CreditPolicyForm | AbstractControl): CreditProductPolicy {
  const v = (form as CreditPolicyForm).getRawValue();
  const trimmed = (value: string) => (value ?? '').trim();
  const optional = (value: string) => trimmed(value) || null;
  const liquid = trimmed(v.collateral.liquidCollateralPercentage);
  const liquidRules = !validDecimal(liquid) || compareMoney(liquid, '0') > 0;
  const maximumLtv = optional(v.collateral.maximumLoanToValuePercentage);
  const policy = {
    productCode: trimmed(v.productCode),
    displayName: v.displayName ?? '',
    applicability: v.applicability,
    targetCustomerTypes: v.targetCustomerTypes,
    currencyCode: v.currencyCode,
    supportedAmortizationTypes: v.supportedAmortizationTypes,
    defaultAmortizationType: v.defaultAmortizationType,
    interestRate: {
      defaultAnnualRate: trimmed(v.interestRate.defaultAnnualRate),
      minimumAnnualRate: trimmed(v.interestRate.minimumAnnualRate),
      maximumAnnualRate: trimmed(v.interestRate.maximumAnnualRate),
      interestMethod: v.interestRate.interestMethod,
      dayCountConvention: v.interestRate.dayCountConvention
    } satisfies Complete<InterestRatePolicy>,
    term: { ...v.term } satisfies Complete<TermPolicy>,
    gracePolicies: v.gracePolicies.map((g) => {
      const none = g.graceMode === 'NONE';
      return {
        amortizationType: g.amortizationType,
        graceMode: g.graceMode,
        principalGracePeriods: none ? 0 : g.principalGracePeriods,
        interestPaymentGracePeriods: interestPaymentGrace(g.graceMode, g.principalGracePeriods),
        maximumPrincipalGracePeriods: none ? 0 : g.maximumPrincipalGracePeriods,
        deferredInterestTreatment: g.graceMode === 'ZERO_PAYMENT' ? g.deferredInterestTreatment : 'NOT_APPLICABLE'
      } satisfies Complete<GracePolicy>;
    }),
    downPayment: {
      required: v.downPayment.required,
      defaultPercentage: optional(v.downPayment.defaultPercentage),
      minimumPercentage: trimmed(v.downPayment.minimumPercentage),
      maximumPercentage: trimmed(v.downPayment.maximumPercentage),
      minimumAmount: optional(v.downPayment.minimumAmount),
      maximumAmount: optional(v.downPayment.maximumAmount),
      inputModes: v.downPayment.inputModes
    } satisfies Complete<DownPaymentPolicy>,
    renewal: (v.renewal.allowed
      ? {
          allowed: true,
          eligibleLoanProductIds: v.renewal.eligibleLoanProductIds,
          maximumShareOfQuotationPercentage: optional(v.renewal.maximumShareOfQuotationPercentage)
        }
      : {
          allowed: false,
          eligibleLoanProductIds: [],
          maximumShareOfQuotationPercentage: null
        }) satisfies Complete<RenewalPolicy>,
    fees: v.fees.map(
      (f) =>
        ({
          code: trimmed(f.code),
          category: f.category,
          chargeId: f.chargeId,
          recurrence: f.recurrence,
          defaultTreatment: f.defaultTreatment,
          allowedTreatments: f.allowedTreatments,
          annualFinancing: f.recurrence === 'ONE_TIME' ? 'NOT_APPLICABLE' : f.annualFinancing,
          vatApplicable: f.vatApplicable,
          vatAmountMode: f.vatApplicable ? f.vatAmountMode : null
        }) satisfies Complete<FeePolicy>
    ),
    vat: v.vat.enabled
      ? ({
          taxGroupId: v.vat.taxGroupId,
          applyToInterest: v.vat.applyToInterest,
          applyToFees: v.vat.applyToFees
        } satisfies Complete<VatPolicy>)
      : null,
    collateral: v.collateral.enabled
      ? ({
          maximumLoanToValuePercentage: maximumLtv,
          liquidCollateralPercentage: liquid,
          liquidCollateralBasis: liquidRules ? v.collateral.liquidCollateralBasis : null,
          eligibleCollateralSavingsProductIds: liquidRules ? v.collateral.eligibleCollateralSavingsProductIds : [],
          ltvExposureBasis: maximumLtv ? v.collateral.ltvExposureBasis : null
        } satisfies Complete<CollateralPolicy>)
      : null,
    bonuses: v.bonuses.map(
      (b) =>
        ({
          code: trimmed(b.code),
          type: b.type,
          maximumPercentage: trimmed(b.maximumPercentage),
          requiresAuthorization: b.requiresAuthorization
        }) satisfies Complete<BonusPolicy>
    ),
    accountOverrides: { ...v.accountOverrides } satisfies Complete<AccountOverrides>,
    tirConvention: v.tirConvention,
    creditLineLimits: v.creditLineLimits.length
      ? v.creditLineLimits.map(
          (limit) =>
            ({
              creditLine: limit.creditLine,
              maximumFinancedPrincipal: trimmed(limit.maximumFinancedPrincipal)
            }) satisfies Complete<CreditLineLimit>
        )
      : null
  } satisfies Complete<CreditProductPolicy>;
  // Form controls allow null while a choice is pending; policyIssues reports those values instead.
  return policy as CreditProductPolicy;
}

/** Form-level validator: `{ policy: PolicyIssue[] }` while any mirrored backend rule fails. */
export function creditPolicyValidator(native: () => NativeIdentity | null): ValidatorFn {
  return (form) => {
    const issues = policyIssues(toCreditPolicy(form), native());
    return issues.length ? { policy: issues } : null;
  };
}

export type FailureKind = 'conflict' | 'denied' | 'notFound' | 'unavailable' | 'invalid' | 'failed';
export interface ServerDetail {
  field: string | null;
  message: string;
}
export interface CreditPolicyFailure {
  kind: FailureKind;
  details: ServerDetail[];
}
const PRODUCT_NOT_FOUND = 'error.msg.credit.product.loan.product.not.found';
const VERSION_NOT_FOUND = 'error.msg.credit.product.policy.version.not.found';

function errorBody(error: HttpErrorResponse): any {
  if (typeof error.error !== 'string') return error.error;
  try {
    return JSON.parse(error.error);
  } catch {
    return null;
  }
}
/**
 * Classifies a failed request. A 404 that is not the plugin's own "product/version not found" means the endpoint
 * itself is missing, i.e. the backend does not provide unified credit configuration.
 */
export function classifyFailure(error: unknown): CreditPolicyFailure {
  if (!(error instanceof HttpErrorResponse)) return { kind: 'failed', details: [] };
  if (error.status === 409) return { kind: 'conflict', details: [] };
  const body = errorBody(error);
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const errors: Record<string, unknown>[] = (Array.isArray(body?.errors) ? body.errors : []).filter(
    (entry: unknown) => entry !== null && typeof entry === 'object'
  );
  const details: ServerDetail[] = (
    errors.length
      ? errors.map((e) => ({
          field: text(e['parameterName']) || null,
          message: text(e['defaultUserMessage']) || text(e['developerMessage'])
        }))
      : [{ field: null, message: text(body?.defaultUserMessage) }]
  ).filter((detail) => detail.message);
  switch (error.status) {
    case 401:
    case 403:
      return { kind: 'denied', details };
    case 404: {
      const code = body?.userMessageGlobalisationCode;
      return code === PRODUCT_NOT_FOUND || code === VERSION_NOT_FOUND
        ? { kind: 'notFound', details }
        : { kind: 'unavailable', details: [] };
    }
    case 400:
      return { kind: 'invalid', details };
    default:
      return { kind: 'failed', details };
  }
}
