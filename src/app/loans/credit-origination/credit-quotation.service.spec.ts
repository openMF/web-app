/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { firstValueFrom } from 'rxjs';
import {
  analysisPreview,
  costPreview,
  financingPreview,
  financingRequest,
  pluginJson,
  readinessPreview
} from './credit-quotation.fixtures';
import { AmortizationRequest, OriginationReadinessRequest } from './credit-quotation.model';
import { CreditQuotationService } from './credit-quotation.service';

describe('Credit quotation wire contract', () => {
  let service: CreditQuotationService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(CreditQuotationService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('sends JSON numeric literals and preserves exact currency amounts, trailing zeroes and nulls', async () => {
    const precise = '9999999999999.999999';
    const request = financingRequest({ quotationAmount: precise });
    const response = firstValueFrom(service.financing(request));
    const call = http.expectOne('/credit-quotations/financing-preview');
    expect(call.request.method).toBe('POST');
    expect(call.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(call.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(call.request.body).toContain(`"quotationAmount":${precise},`);
    expect(call.request.body).not.toMatch(/availableBalance|expectedRenewalSettlement/);
    const preview = financingPreview(request);
    preview.amounts.netCustomerProceeds = null;
    call.flush(pluginJson(preview));
    await expect(response).resolves.toMatchObject({
      amounts: {
        quotationAmount: precise,
        downPaymentAmount: '100000.00',
        netCustomerProceeds: null
      }
    });
  });

  it('uses the amortization request for cost previews and preserves VAT and date fields', async () => {
    const request: AmortizationRequest = {
      financing: financingRequest(),
      financingPreviewHash: 'financing-a',
      amortizationType: 'PD',
      annualInterestRate: '19.654321',
      numberOfRepayments: 24,
      repaymentEvery: 1,
      repaymentFrequency: 'MONTHS',
      principalGracePeriods: 1,
      graceMode: 'INTEREST_ONLY',
      deferredInterestTreatment: 'NOT_APPLICABLE',
      expectedDisbursementDate: '2026-12-11',
      firstRepaymentDate: null
    };
    const response = firstValueFrom(service.cost(request));
    const call = http.expectOne('/credit-quotations/cost-preview');
    expect(call.request.body).toContain('"annualInterestRate":19.654321');
    expect(JSON.parse(call.request.body)).toMatchObject({
      financingPreviewHash: 'financing-a',
      firstRepaymentDate: null
    });
    call.flush(pluginJson(costPreview(request)));
    await expect(response).resolves.toMatchObject({
      vat: { feeVat: '160.00' },
      amortization: {
        terms: { annualInterestRate: '19.654321', firstRepaymentDate: '2027-01-11' }
      }
    });
  });
  it('binds financial analysis and readiness to the reviewed hash and preserves signed and precise decimals', async () => {
    const quotation: AmortizationRequest = {
      financing: financingRequest(),
      financingPreviewHash: 'a'.repeat(64),
      amortizationType: 'PF',
      annualInterestRate: '20.123456',
      numberOfRepayments: 24,
      repaymentEvery: 1,
      repaymentFrequency: 'MONTHS',
      principalGracePeriods: 1,
      graceMode: 'ZERO_PAYMENT',
      deferredInterestTreatment: 'DISTRIBUTE_EVENLY',
      expectedDisbursementDate: '2026-12-11',
      firstRepaymentDate: null
    };
    const analysis = { quotation, costPreviewHash: 'b'.repeat(64) };
    const analysisResponse = firstValueFrom(service.financialAnalysis(analysis));
    const analysisCall = http.expectOne('/credit-quotations/financial-analysis');
    expect(Object.keys(JSON.parse(analysisCall.request.body))).toEqual([
      'quotation',
      'costPreviewHash'
    ]);
    expect(analysisCall.request.body).toContain('"annualInterestRate":20.123456');
    analysisCall.flush(pluginJson(analysisPreview(analysis)));
    await expect(analysisResponse).resolves.toMatchObject({
      cat: { status: 'METHODOLOGY_UNAPPROVED', annualPercentage: null },
      tir: { status: 'CALCULATED', annualPercentage: '22.345678' },
      cashFlows: expect.arrayContaining([expect.objectContaining({ signedNetAmount: '-400000.00' })])
    });

    const readiness: OriginationReadinessRequest = {
      ...analysis,
      creditLine: 'AUTO',
      valuationReference: 'APP-99',
      previousAssessmentHash: 'c'.repeat(64)
    };
    const readinessResponse = firstValueFrom(service.originationReadiness(readiness));
    const readinessCall = http.expectOne('/credit-quotations/origination-readiness');
    expect(JSON.parse(readinessCall.request.body)).toMatchObject({
      costPreviewHash: readiness.costPreviewHash,
      creditLine: 'AUTO',
      valuationReference: 'APP-99',
      previousAssessmentHash: readiness.previousAssessmentHash
    });
    expect(readinessCall.request.body).not.toMatch(/appraisedValue|maximumLtvPercentage|availableBalance/);
    readinessCall.flush(pluginJson(readinessPreview(readiness)));
    await expect(readinessResponse).resolves.toMatchObject({
      readyForOrigination: false,
      ltv: { valuation: { appraisedValue: '500000.00' }, proposedLtvPercentage: '80.232' },
      liquidCollateral: { shortfall: '10000.00' }
    });
  });
});
