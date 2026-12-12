/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { parseExactJson, serializeExactJson } from 'app/products/saving-products/product-editor/interest-rate.model';
import { defer, map } from 'rxjs';
import {
  AmortizationPreview,
  AmortizationRequest,
  CostPreview,
  CustomerAccounts,
  FinancialAnalysis,
  FinancialAnalysisRequest,
  FinancingPreview,
  FinancingRequest,
  OriginationReadinessAssessment,
  OriginationReadinessRequest,
  QuotationFailure
} from './credit-quotation.model';

const DECIMALS = [
  'quotationAmount',
  'downPaymentAmount',
  'downPaymentPercentage',
  'renewalSettlementAmount',
  'approvedAdjustmentsNet',
  'baseAmountToFinance',
  'financedCharges',
  'totalFinancedPrincipal',
  'grossDisbursement',
  'customerPaidDeductions',
  'netCustomerProceeds',
  'separatelyPaidCosts',
  'requiredLiquidCollateral',
  'verifiedLiquidCollateral',
  'liquidCollateralShortfall',
  'settlementAmount',
  'availableBalance',
  'amount',
  'rate',
  'baseAmount',
  'calculationBase',
  'vatRate',
  'feeAmount',
  'feeVat',
  'total',
  'result',
  'annualInterestRate',
  'financedPrincipal',
  'amortizedPrincipal',
  'levelInstallment',
  'fixedInstallment',
  'principalInstallment',
  'finalInstallmentCorrection',
  'openingPrincipal',
  'principal',
  'interestAccrued',
  'interest',
  'deferredInterest',
  'interestVat',
  'otherCharges',
  'totalPayment',
  'capitalizedInterest',
  'waivedInterest',
  'closingPrincipal',
  'deferredInterestBalance',
  'payments',
  'finalOutstandingPrincipal',
  'finalDeferredInterestBalance',
  'interestAmount',
  'recoveredGraceInterest',
  'totalTax',
  'initialNonFinancedFees',
  'annualPercentage',
  'relativeResidualTolerance',
  'relativeResidual',
  'initialCustomerCashFlow',
  'netDisbursement',
  'totalRepaymentPrincipal',
  'totalInterest',
  'totalGraceInterest',
  'totalVat',
  'totalCommissions',
  'totalRecurringCharges',
  'totalCustomerFinancingCost',
  'signedNetAmount',
  'percentage',
  'originalFeeAmount',
  'originalFeeVat',
  'originalTotal',
  'minimumNativePrincipal',
  'maximumNativePrincipal',
  'maximumCreditLinePrincipal',
  'maximumPermissiblePrincipal',
  'appraisedValue',
  'maximumLtvPercentage',
  'proposedLtvPercentage',
  'proposedExposure',
  'maximumCollateralBackedExposure',
  'maximumPermissibleExposure',
  'remainingCapacity',
  'excessExposure',
  'requiredAmount',
  'verifiedAvailableAmount',
  'shortfall'
] as const;

function requestContext() {
  return new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(BYPASS_HTTP_CACHE, true);
}

/** Read-only quotation requests. Decimal literals cross the wire without a Number conversion. */
@Injectable({ providedIn: 'root' })
export class CreditQuotationService {
  private readonly http = inject(HttpClient);

  financing(request: FinancingRequest) {
    return this.preview<FinancingPreview>('financing-preview', request);
  }

  amortization(request: AmortizationRequest) {
    return this.preview<AmortizationPreview>('amortization-preview', request);
  }

  cost(request: AmortizationRequest) {
    return this.preview<CostPreview>('cost-preview', request);
  }

  financialAnalysis(request: FinancialAnalysisRequest) {
    return this.preview<FinancialAnalysis>('financial-analysis', request);
  }

  originationReadiness(request: OriginationReadinessRequest) {
    return this.preview<OriginationReadinessAssessment>('origination-readiness', request);
  }

  accounts(clientId: number) {
    return this.http.get<CustomerAccounts>(`/clients/${clientId}/accounts`, { context: requestContext() });
  }

  private preview<T>(endpoint: string, request: FinancingRequest | AmortizationRequest | FinancialAnalysisRequest) {
    return defer(() =>
      this.http.post(`/credit-quotations/${endpoint}`, serializeExactJson(request, DECIMALS), {
        headers: new HttpHeaders({ 'Content-Type': 'application/json' }),
        responseType: 'text',
        context: requestContext()
      })
    ).pipe(map((body) => parseExactJson<T>(body, DECIMALS)));
  }
}

export function quotationFailure(error: unknown): QuotationFailure {
  if (!(error instanceof HttpErrorResponse)) return { kind: 'unavailable', details: [] };
  const kind =
    error.status === 409
      ? 'conflict'
      : error.status === 401 || error.status === 403
        ? 'permission'
        : error.status === 400 || error.status === 422
          ? 'invalid'
          : 'unavailable';
  let body = error.error;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const errors: { parameterName?: string; defaultUserMessage?: string }[] = Array.isArray(body?.errors)
    ? body.errors
    : [];
  const details = errors.flatMap((issue) =>
    typeof issue?.defaultUserMessage === 'string'
      ? [{ field: issue.parameterName, message: issue.defaultUserMessage }]
      : []
  );
  if (!details.length && typeof body?.defaultUserMessage === 'string')
    details.push({ field: undefined, message: body.defaultUserMessage });
  return {
    kind:
      body?.userMessageGlobalisationCode === 'error.msg.credit.product.policy.version.not.found'
        ? 'notPublished'
        : kind,
    details
  };
}
