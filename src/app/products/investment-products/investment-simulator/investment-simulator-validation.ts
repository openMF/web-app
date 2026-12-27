/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { compareDecimal, isDecimal } from '../investment-json';
import {
  CatalogEntry,
  Decimal,
  InvestmentPolicy,
  InvestmentType,
  PolicyConfiguration
} from '../investment-product.models';
import {
  BalanceType,
  FundingAssessment,
  FundingState,
  SimulationRequest,
  SimulationResult,
  SimulationTemplate
} from './investment-simulator.models';

/** Mirrors BE-03 eligibility inputs: BE-01 policy bounds, falling back to native deposit limits. */
export interface ProductRules {
  productId: number;
  name: string;
  investmentType: InvestmentType;
  currencyCode: string;
  currencyDigits: number;
  currencyMultiple: number | null;
  minimumAmount: Decimal | null;
  maximumAmount: Decimal | null;
  minimumTermDays: number;
  maximumTermDays: number;
  termMultipleDays: number;
  policy: InvestmentPolicy;
}
export type AmountIssue = 'required' | 'format' | 'multiple' | 'belowMinimum' | 'aboveMaximum';
/** A finite term list is offered as a select; larger policy ranges use a validated numeric input. */
export const MAX_LISTED_TERMS = 120;
/** BE-03 wire grammar for investmentAmount: plain decimal, at most 13 integer and 6 fraction digits. */
const WIRE_AMOUNT = /^(0|[1-9]\d{0,12})(\.\d{1,6})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const positiveInteger = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

export function productRules(configuration: PolicyConfiguration | null | undefined): ProductRules | null {
  const policy = configuration?.policy;
  const native = configuration?.nativeProduct;
  if (!policy || !native) return null;
  const { minimumTermDays: min, maximumTermDays: max, termMultipleDays: step } = policy;
  if (![
      min,
      max,
      step
    ].every(positiveInteger) || max < min) return null;
  if (!Number.isInteger(native.currencyDigits) || native.currencyDigits < 0 || native.currencyDigits > 6) return null;
  return {
    productId: configuration.productId,
    name: native.name,
    investmentType: policy.investmentType,
    currencyCode: policy.currencyCode,
    currencyDigits: native.currencyDigits,
    currencyMultiple: native.currencyMultiple,
    minimumAmount: policy.minimumInvestmentAmount ?? native.minimumDepositAmount,
    maximumAmount: policy.maximumInvestmentAmount ?? native.maximumDepositAmount,
    minimumTermDays: min,
    maximumTermDays: max,
    termMultipleDays: step,
    policy
  };
}

/** Exact validation. Values are never rounded, reformatted or passed through binary floating point. */
export function amountIssue(value: string | null | undefined, rules: ProductRules): AmountIssue | null {
  if (value == null || value === '') return 'required';
  if (!WIRE_AMOUNT.test(value) || !isDecimal(value, rules.currencyDigits) || compareDecimal(value, '0') <= 0)
    return 'format';
  if (
    rules.currencyDigits === 0 &&
    positiveInteger(rules.currencyMultiple) &&
    BigInt(value.split('.')[0]) % BigInt(rules.currencyMultiple) !== 0n
  )
    return 'multiple';
  if (
    rules.minimumAmount != null &&
    isDecimal(rules.minimumAmount, 12) &&
    compareDecimal(value, rules.minimumAmount) < 0
  )
    return 'belowMinimum';
  if (
    rules.maximumAmount != null &&
    isDecimal(rules.maximumAmount, 12) &&
    compareDecimal(value, rules.maximumAmount) > 0
  )
    return 'aboveMaximum';
  return null;
}

/** BE-01 validateTerm plus the BE-03 projection horizon for a single cycle. */
export function termIssue(days: number | null | undefined, rules: ProductRules, maximumHorizonDays: number): boolean {
  return (
    !positiveInteger(days) ||
    days < rules.minimumTermDays ||
    days > rules.maximumTermDays ||
    days > maximumHorizonDays ||
    (days - rules.minimumTermDays) % rules.termMultipleDays !== 0
  );
}

/** Policy-eligible day terms when the set is small enough to list; null means use a numeric control. */
export function listedTerms(rules: ProductRules, maximumHorizonDays: number): number[] | null {
  const upper = Math.min(rules.maximumTermDays, maximumHorizonDays);
  if (upper < rules.minimumTermDays) return [];
  const count = Math.floor((upper - rules.minimumTermDays) / rules.termMultipleDays) + 1;
  if (count > MAX_LISTED_TERMS) return null;
  return Array.from({ length: count }, (_, index) => rules.minimumTermDays + index * rules.termMultipleDays);
}

/** Largest renewal count BE-03 accepts for this term; zero when reinvestment is unavailable. */
export function reinvestmentLimit(
  policy: InvestmentPolicy,
  termDays: number | null,
  template: Pick<SimulationTemplate, 'maximumReinvestments' | 'maximumHorizonDays'>
): number {
  if (!policy.automaticReinvestmentEnabled || !positiveInteger(termDays)) return 0;
  let maximum = policy.maximumReinvestments;
  for (const limit of policy.maximumReinvestmentsByTerm ?? [])
    if (limit.termDays === termDays) maximum = limit.maximumReinvestments;
  if (maximum == null || !Number.isSafeInteger(maximum)) return 0;
  const horizon = Math.floor(template.maximumHorizonDays / termDays) - 1;
  return Math.max(0, Math.min(maximum, template.maximumReinvestments, horizon));
}

export interface ProductEligibility {
  eligible: boolean;
  reasons: string[];
}
/** Configuration, published pricing, the simulation backend and permissions are separate capabilities. */
export function productEligibility(
  entry: CatalogEntry,
  context: { templateAvailable: boolean; canCreate: boolean }
): ProductEligibility {
  const reasons: string[] = [];
  if (entry.error) reasons.push('configurationUnavailable');
  else if (!productRules(entry.configuration)) reasons.push('policyMissing');
  else if (!entry.configuration?.validation?.policyValidated) reasons.push('policyInvalid');
  if (entry.rateError || entry.rateStatus === undefined) reasons.push('rateUnknown');
  else if (entry.rateStatus !== 'APPROVED_EFFECTIVE')
    reasons.push(entry.rateScheduledFrom ? 'rateScheduled' : 'noEffectiveRate');
  if (!context.templateAvailable) reasons.push('simulationUnavailable');
  if (!context.canCreate) reasons.push('simulationForbidden');
  return { eligible: !reasons.length, reasons };
}

/** Signed exact comparison; native balances can be negative when an overdraft is in use. */
export function compareSignedDecimal(left: string, right: string): number {
  const parse = (value: string) => {
    const negative = value.startsWith('-');
    const magnitude = negative ? value.slice(1) : value;
    if (!isDecimal(magnitude, 12)) throw new Error('Investment.invalidDecimal');
    return { negative: negative && compareDecimal(magnitude, '0') !== 0, magnitude };
  };
  const a = parse(left);
  const b = parse(right);
  if (a.negative !== b.negative) return a.negative ? -1 : 1;
  const magnitude = compareDecimal(a.magnitude, b.magnitude);
  return a.negative ? -magnitude : magnitude;
}

/** Prefer native availableBalance (net of holds); otherwise label the plain account balance as such. */
export function fundingBalance(state: FundingState): { value: Decimal; type: BalanceType } | null {
  if (state.kind !== 'AVAILABLE') return null;
  const available = state.account.summary?.availableBalance;
  const balance = state.account.summary?.accountBalance;
  const signed = (value: unknown): value is string =>
    typeof value === 'string' && isDecimal(value.startsWith('-') ? value.slice(1) : value, 12);
  if (signed(available)) return { value: available, type: 'AVAILABLE_NET_OF_HOLDS' };
  if (signed(balance)) return { value: balance, type: 'ACCOUNT_BALANCE' };
  return null;
}

/** Native savings status 300 is Active. */
const ACTIVE_SAVINGS = 300;
export function fundingAssessment(
  state: FundingState,
  amount: Decimal | null,
  currencyCode: string | null
): FundingAssessment {
  switch (state.kind) {
    case 'NO_CUSTOMER':
    case 'LOADING':
    case 'PERMISSION_DENIED':
    case 'NO_MAIN_ACCOUNT':
      return state.kind;
    case 'BALANCE_FORBIDDEN':
      return 'PERMISSION_DENIED';
    case 'UNAVAILABLE':
      return 'BALANCE_UNAVAILABLE';
  }
  if (!state.relationship.active || state.account.status?.id !== ACTIVE_SAVINGS) return 'ACCOUNT_INACTIVE';
  const balance = fundingBalance(state);
  if (!balance) return 'BALANCE_UNAVAILABLE';
  if (!currencyCode || amount == null) return 'NOT_ASSESSED';
  if (state.account.currency?.code !== currencyCode) return 'CURRENCY_MISMATCH';
  return compareSignedDecimal(balance.value, amount) < 0 ? 'INSUFFICIENT_FUNDS' : 'COVERED_UNVERIFIED';
}
/** Funding never gates a quote; these states only relabel the action as a no-funds simulation. */
export function simulatesWithoutFunds(assessment: FundingAssessment): boolean {
  return [
    'PERMISSION_DENIED',
    'NO_MAIN_ACCOUNT',
    'BALANCE_UNAVAILABLE',
    'ACCOUNT_INACTIVE',
    'CURRENCY_MISMATCH',
    'INSUFFICIENT_FUNDS'
  ].includes(assessment);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
/**
 * The cycle and schedule shape the result view renders. An empty cycle list and blocked cycles with empty
 * schedules are valid; null or malformed entries are not.
 */
export function projectionShapeValid(result: unknown): result is SimulationResult {
  if (!isRecord(result) || !Array.isArray(result.cycles)) return false;
  return result.cycles.every(
    (cycle: unknown) =>
      isRecord(cycle) &&
      Number.isSafeInteger(cycle.cycleNumber) &&
      (cycle.rateSelection === null || cycle.rateSelection === undefined || isRecord(cycle.rateSelection)) &&
      Array.isArray(cycle.blockers) &&
      Array.isArray(cycle.accrualSchedule) &&
      cycle.accrualSchedule.every(isRecord) &&
      Array.isArray(cycle.paymentSchedule) &&
      cycle.paymentSchedule.every(
        (payment: unknown) => isRecord(payment) && Number.isSafeInteger(payment.paymentNumber)
      )
  );
}
/** Reject any response that does not describe the exact scenario requested. */
export function resultMatchesRequest(
  result: SimulationResult | null,
  request: SimulationRequest,
  rules: Pick<ProductRules, 'currencyCode' | 'investmentType'>,
  stored: boolean
): boolean {
  const echoed = result?.request;
  if (!result || !echoed || !projectionShapeValid(result)) return false;
  if (stored && !(typeof result.simulationId === 'string' && UUID.test(result.simulationId))) return false;
  return (
    echoed.productId === request.productId &&
    echoed.termDays === request.termDays &&
    echoed.startDate === request.startDate &&
    echoed.capitalizationEnabled === request.capitalizationEnabled &&
    echoed.interestPayoutMode === request.interestPayoutMode &&
    echoed.fundingContext?.mode === request.fundingContext.mode &&
    echoed.automaticReinvestment === request.automaticReinvestment &&
    echoed.requestedReinvestmentCount === request.requestedReinvestmentCount &&
    echoed.requestKey === request.requestKey &&
    isDecimal(echoed.investmentAmount, 12) &&
    compareDecimal(echoed.investmentAmount, request.investmentAmount) === 0 &&
    result.currencyCode === rules.currencyCode &&
    result.investmentType === rules.investmentType
  );
}
export function isSimulationId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
