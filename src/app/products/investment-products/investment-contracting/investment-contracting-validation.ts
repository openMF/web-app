/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AbstractControl, ValidationErrors } from '@angular/forms';
import { compareDecimal, isDecimal } from '../investment-json';
import { FundingState, SimulationResult } from '../investment-simulator/investment-simulator.models';
import { ProductRules, projectionShapeValid } from '../investment-simulator/investment-simulator-validation';
import { ApplicationInput, BeneficiaryAllocation } from './investment-contracting.models';

export const FULL_ALLOCATION = 10000n;
export const MAX_BENEFICIARIES = 50;
export const APPLICATION_HORIZON_DAYS = 3650;
export const MAX_RENEWALS = 10;

export function percentageUnits(value: unknown): bigint | null {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/.test(value)) return null;
  const [
    whole,
    fraction = ''
  ] = value.split('.');
  return BigInt(whole + fraction.padEnd(2, '0'));
}

export function formatPercentage(units: bigint): string {
  return units / 100n + '.' + (units % 100n).toString().padStart(2, '0');
}

export function allocationComplete(allocation: BeneficiaryAllocation | null): boolean {
  return allocation?.allocationStatus === 'COMPLETE' && percentageUnits(allocation.allocationTotal) === FULL_ALLOCATION;
}

export function remainingAllocation(allocation: BeneficiaryAllocation): string | null {
  const total = percentageUnits(allocation.allocationTotal);
  return total !== null && total <= FULL_ALLOCATION ? formatPercentage(FULL_ALLOCATION - total) : null;
}

export function beneficiaryShare(entered: string, allocation: BeneficiaryAllocation, replaced?: string): boolean {
  const total = percentageUnits(allocation.allocationTotal);
  const next = percentageUnits(entered);
  const previous = percentageUnits(replaced ?? '0');
  return (
    total !== null &&
    previous !== null &&
    next !== null &&
    next > 0n &&
    next <= FULL_ALLOCATION &&
    total - previous + next <= FULL_ALLOCATION
  );
}

export function beneficiaryText(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value;
  return value.trim() && !/\p{Cc}/u.test(value) ? null : { invalidText: true };
}

export function validStartDate(value: string, businessDate?: string | null): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    (!businessDate || value >= businessDate)
  );
}

export function permittedRenewals(rules: ProductRules, termDays: number | null): number {
  if (!rules.policy.automaticReinvestmentEnabled) return 0;
  const override = rules.policy.maximumReinvestmentsByTerm?.find((limit) => limit.termDays === termDays);
  return Math.min(MAX_RENEWALS, override?.maximumReinvestments ?? rules.policy.maximumReinvestments ?? 0);
}

export function fundingIssue(funding: FundingState, clientId: number, rules?: ProductRules | null): string | null {
  if (funding.kind !== 'AVAILABLE') return 'MAIN_ACCOUNT_UNAVAILABLE';
  const { account, relationship } = funding;
  if (
    relationship.savingsAccountId !== account.id ||
    account.clientId !== clientId ||
    relationship.clientId !== clientId
  )
    return 'MAIN_ACCOUNT_UNAVAILABLE';
  if (!relationship.active || account.status?.id !== 300) return 'MAIN_ACCOUNT_DEBIT_RESTRICTED';
  if (
    rules &&
    (account.currency?.code !== rules.currencyCode || account.currency.decimalPlaces !== rules.currencyDigits)
  )
    return 'MAIN_ACCOUNT_CURRENCY_MISMATCH';
  return null;
}

type QuotedInput = Omit<ApplicationInput, 'clientId' | 'fundingAccountId' | 'simulationId'>;

export function matchesQuotation(quote: SimulationResult, input: QuotedInput): boolean {
  const request = quote.request;
  return (
    !!request &&
    request.productId === input.productId &&
    request.termDays === input.termDays &&
    request.startDate === input.requestedStartDate &&
    request.interestPayoutMode === input.interestPayoutMode &&
    request.capitalizationEnabled === input.capitalizationEnabled &&
    request.automaticReinvestment === input.automaticReinvestment &&
    request.requestedReinvestmentCount === input.requestedReinvestmentCount &&
    isDecimal(request.investmentAmount, 12) &&
    isDecimal(input.investmentAmount, 12) &&
    compareDecimal(request.investmentAmount, input.investmentAmount) === 0
  );
}

export function quoteCurrent(stored: SimulationResult, preview: SimulationResult): boolean {
  return (
    projectionShapeValid(stored) &&
    projectionShapeValid(preview) &&
    stored.status === 'COMPLETE_GROSS_PROJECTION' &&
    preview.status === stored.status &&
    stored.policyRevision != null &&
    stored.policyRevision === preview.policyRevision &&
    stored.currencyCode === preview.currencyCode &&
    stored.investmentType === preview.investmentType &&
    !!stored.nativeProductSnapshot &&
    JSON.stringify(stored.nativeProductSnapshot) === JSON.stringify(preview.nativeProductSnapshot) &&
    stored.cycles.length === stored.request.requestedReinvestmentCount + 1 &&
    stored.cycles.length === preview.cycles.length &&
    stored.cycles.every(
      (cycle, index) =>
        cycle.startDate === preview.cycles[index].startDate &&
        cycle.rateSelection?.version != null &&
        cycle.rateSelection.version === preview.cycles[index].rateSelection?.version
    )
  );
}
