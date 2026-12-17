/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder } from '@angular/forms';
import {
  CreditProductPolicy,
  NativeIdentity,
  changedPolicyFields,
  classifyFailure,
  createCreditPolicyForm,
  creditPolicyPermission,
  creditPolicyValidator,
  interestPaymentGrace,
  parseCreditPolicyJson,
  patchCreditPolicyForm,
  policyIssues,
  sectionOf,
  serializeWriteRequest,
  syncGracePolicies,
  toCreditPolicy
} from './credit-product-policy.model';
import { creditPolicy } from './credit-product-policy.fixtures';

const MXN: NativeIdentity = { currencyCode: 'MXN', currencyDigits: 2 };

function issuesOf(change: (policy: CreditProductPolicy) => void, native: NativeIdentity | null = MXN) {
  const policy = creditPolicy();
  change(policy);
  return policyIssues(policy, native).map((issue) => `${issue.field}:${issue.key}`);
}

describe('credit product policy model', () => {
  describe('exact decimal contracts', () => {
    it('reads backend decimals as exact text, including values a double would round', () => {
      const parsed = parseCreditPolicyJson<{ policy: CreditProductPolicy; nativeContext: { taxGroup: any } }>(
        '{"policy":{"interestRate":{"defaultAnnualRate":20.500000,"maximumAnnualRate":24.123456},' +
          '"downPayment":{"maximumAmount":9999999999999.99,"minimumAmount":null}},' +
          '"nativeContext":{"taxGroup":{"taxGroupId":3,"activePercentage":16.000000}}}'
      );
      expect(parsed.policy.interestRate.defaultAnnualRate).toBe('20.500000');
      expect(parsed.policy.interestRate.maximumAnnualRate).toBe('24.123456');
      expect(parsed.policy.downPayment.maximumAmount).toBe('9999999999999.99');
      expect(parsed.policy.downPayment.minimumAmount).toBeNull();
      expect(parsed.nativeContext.taxGroup.activePercentage).toBe('16.000000');
      expect(parsed.nativeContext.taxGroup.taxGroupId).toBe(3);
    });

    it('writes decimals as unquoted numeric literals with the expected revision', () => {
      const body = serializeWriteRequest(3, creditPolicy());
      expect(body).toContain('"expectedRevision":3');
      expect(body).toContain('"maximumAmount":9999999999999.99');
      expect(body).toContain('"maximumAnnualRate":24.123456');
      expect(body).toContain('"productCode":"CSAF-AUTO"');
      expect(body).toContain('"chargeId":11');
      expect(body).toContain('"maximumFinancedPrincipal":750000.00');
      expect(() => serializeWriteRequest(-1, creditPolicy())).toThrow();
      expect(() => serializeWriteRequest(1.5, creditPolicy())).toThrow();
    });

    it('round-trips a decimal that a JavaScript number cannot represent', () => {
      const exact = '9999999999999.999999';
      expect(String(Number(exact))).not.toBe(exact);
      const parsed = parseCreditPolicyJson<{ policy: CreditProductPolicy }>(
        `{"policy":{"downPayment":{"maximumAmount":${exact},"minimumAmount":0.500000}}}`
      );
      expect(parsed.policy.downPayment.maximumAmount).toBe(exact);
      expect(parsed.policy.downPayment.minimumAmount).toBe('0.500000');
      const policy = creditPolicy();
      policy.downPayment.maximumAmount = exact;
      expect(serializeWriteRequest(1, policy)).toContain(`"maximumAmount":${exact}`);
    });

    it('rejects an empty body or a top-level null', () => {
      expect(() => parseCreditPolicyJson('')).toThrow();
      expect(() => parseCreditPolicyJson('null')).toThrow();
      expect(parseCreditPolicyJson<{ policy: unknown }>('{"policy":null}')).toEqual({ policy: null });
    });
  });

  describe('client-side mirror of the backend validation', () => {
    it('accepts a policy that satisfies every rule', () => {
      expect(policyIssues(creditPolicy(), MXN)).toEqual([]);
    });

    it('validates the general section against the native identity', () => {
      expect(
        issuesOf((p) => {
          p.productCode = 'csaf auto';
          p.displayName = ' ';
          p.applicability = [];
          p.targetCustomerTypes = [];
          p.currencyCode = 'USD';
        })
      ).toEqual([
        'productCode:ProductCode',
        'displayName:DisplayName',
        'applicability:ApplicabilityRequired',
        'targetCustomerTypes:CustomerTypesRequired',
        'currencyCode:CurrencyMismatch',
        // Without a classification the stored credit-line caps no longer apply to any line.
        'creditLineLimits[0].creditLine:CreditLineNotClassified',
        'creditLineLimits[1].creditLine:CreditLineNotClassified'
      ]);
      expect(issuesOf((p) => (p.currencyCode = 'USD'), null)).toEqual([]);
    });

    it('allows one positive principal cap per classified credit line in the product currency', () => {
      expect(issuesOf((p) => (p.creditLineLimits = null))).toEqual([]);
      expect(issuesOf((p) => (p.applicability = ['CSAF']))).toEqual([
        'creditLineLimits[0].creditLine:CreditLineNotClassified'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[1].creditLine = 'AUTO'))).toEqual([
        'creditLineLimits[1].creditLine:CreditLineDuplicate'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[0].creditLine = null))).toEqual([
        'creditLineLimits[0].creditLine:Required'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[0].maximumFinancedPrincipal = ''))).toEqual([
        'creditLineLimits[0].maximumFinancedPrincipal:Required'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[0].maximumFinancedPrincipal = '0.00'))).toEqual([
        'creditLineLimits[0].maximumFinancedPrincipal:PositiveAmount'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[0].maximumFinancedPrincipal = '-1'))).toEqual([
        'creditLineLimits[0].maximumFinancedPrincipal:Decimal'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[0].maximumFinancedPrincipal = '750000.001'))).toEqual([
        'creditLineLimits[0].maximumFinancedPrincipal:CurrencyPrecision'
      ]);
      expect(issuesOf((p) => (p.creditLineLimits[0].maximumFinancedPrincipal = '750000.001'), null)).toEqual([]);
    });

    it('keeps PF and PD consistent with the default method and quotation selection', () => {
      expect(issuesOf((p) => (p.defaultAmortizationType = null))).toContain(
        'defaultAmortizationType:DefaultAmortization'
      );
      expect(
        issuesOf((p) => {
          p.supportedAmortizationTypes = ['PF'];
          p.gracePolicies = [p.gracePolicies[0]];
        })
      ).toEqual(['accountOverrides.amortizationTypeSelectable:AmortizationSelectable']);
      expect(
        issuesOf((p) => {
          p.supportedAmortizationTypes = [];
          p.gracePolicies = [];
        })
      ).toEqual([
        'supportedAmortizationTypes:AmortizationRequired',
        'defaultAmortizationType:DefaultAmortization'
      ]);
      expect(issuesOf((p) => (p.interestRate.interestMethod = 'FLAT'))).toEqual([
        'interestRate.interestMethod:PdDecliningBalance'
      ]);
    });

    it('validates interest rates as exact decimals in order and within the backend limit', () => {
      expect(issuesOf((p) => (p.interestRate.minimumAnnualRate = '21'))).toEqual(['interestRate:RateOrder']);
      expect(issuesOf((p) => (p.interestRate.maximumAnnualRate = '1000.000001'))).toEqual(['interestRate:RateOrder']);
      expect(issuesOf((p) => (p.accountOverrides.interestRateOverridable = false))).toEqual(['interestRate:FixedRate']);
      expect(issuesOf((p) => (p.interestRate.defaultAnnualRate = '1e1'))).toEqual([
        'interestRate.defaultAnnualRate:Decimal'
      ]);
      expect(issuesOf((p) => (p.interestRate.defaultAnnualRate = '20.1234567'))).toEqual([
        'interestRate.defaultAnnualRate:Decimal'
      ]);
      expect(issuesOf((p) => (p.interestRate.minimumAnnualRate = ''))).toEqual([
        'interestRate.minimumAnnualRate:Required'
      ]);
    });

    it('validates the term range and repayment interval', () => {
      expect(issuesOf((p) => (p.term.minimumNumberOfRepayments = 30))).toEqual(['term:TermOrder']);
      expect(issuesOf((p) => (p.term.maximumNumberOfRepayments = 601))).toEqual(['term:TermOrder']);
      expect(issuesOf((p) => (p.term.repaymentEvery = 0))).toEqual(['term.repaymentEvery:RepaymentEvery']);
      expect(
        issuesOf((p) => {
          p.term.repaymentFrequency = 'SEMI_MONTHLY';
          p.term.repaymentEvery = 2;
        })
      ).toEqual(['term.repaymentEvery:SemiMonthly']);
    });

    it('prevents incompatible grace combinations', () => {
      expect(issuesOf((p) => (p.gracePolicies = [p.gracePolicies[0]]))).toEqual(['gracePolicies:GracePerType']);
      expect(issuesOf((p) => (p.gracePolicies[0].deferredInterestTreatment = 'NOT_APPLICABLE'))).toEqual([
        'gracePolicies[0].deferredInterestTreatment:GraceTreatment'
      ]);
      expect(issuesOf((p) => (p.gracePolicies[1].deferredInterestTreatment = 'CAPITALIZE'))).toEqual([
        'gracePolicies[1].deferredInterestTreatment:GraceTreatment'
      ]);
      expect(issuesOf((p) => (p.gracePolicies[0].deferredInterestTreatment = null))).toEqual([
        'gracePolicies[0].deferredInterestTreatment:GraceTreatment'
      ]);
      expect(issuesOf((p) => (p.gracePolicies[0].deferredInterestTreatment = 'DISTRIBUTE_EVENLY'))).toEqual([]);
      expect(
        issuesOf((p) => {
          p.gracePolicies[1].graceMode = 'NONE';
        })
      ).toEqual(['gracePolicies[1]:GraceNone']);
      expect(issuesOf((p) => (p.gracePolicies[1].principalGracePeriods = 0))).toEqual([
        'gracePolicies[1].principalGracePeriods:GracePeriods'
      ]);
      expect(issuesOf((p) => (p.gracePolicies[0].maximumPrincipalGracePeriods = 1))).toEqual([
        'gracePolicies[0].maximumPrincipalGracePeriods:GraceMaximum'
      ]);
      expect(issuesOf((p) => (p.accountOverrides.principalGraceOverridable = false))).toEqual([
        'gracePolicies[0].maximumPrincipalGracePeriods:GraceRange',
        'gracePolicies[1].maximumPrincipalGracePeriods:GraceRange'
      ]);
      expect(issuesOf((p) => (p.gracePolicies[0].maximumPrincipalGracePeriods = 12))).toEqual([
        'gracePolicies[0].maximumPrincipalGracePeriods:GraceTerm'
      ]);
    });

    it('derives interest-payment grace from the grace mode', () => {
      expect(interestPaymentGrace('ZERO_PAYMENT', 3)).toBe(3);
      expect(interestPaymentGrace('INTEREST_ONLY', 3)).toBe(0);
      expect(interestPaymentGrace('NONE', 0)).toBe(0);
      expect(interestPaymentGrace(null, null)).toBe(0);
    });

    it('keeps down payment percentages and amounts within bounds and the currency precision', () => {
      expect(issuesOf((p) => (p.downPayment.maximumPercentage = '100'))).toEqual(['downPayment:DownPaymentOrder']);
      expect(issuesOf((p) => (p.downPayment.minimumPercentage = '60'))).toEqual(['downPayment:DownPaymentOrder']);
      expect(issuesOf((p) => (p.downPayment.defaultPercentage = '5'))).toEqual([
        'downPayment.defaultPercentage:DownPaymentDefault'
      ]);
      expect(
        issuesOf((p) => {
          p.downPayment.minimumPercentage = '0';
          p.downPayment.minimumAmount = null;
        })
      ).toEqual(['downPayment.required:DownPaymentRequired']);
      expect(issuesOf((p) => (p.downPayment.required = false))).toEqual(['downPayment.required:DownPaymentRequired']);
      expect(issuesOf((p) => (p.downPayment.minimumAmount = '99999999999999.00'))).toContain(
        'downPayment.minimumAmount:Decimal'
      );
      expect(issuesOf((p) => (p.downPayment.maximumAmount = '999.99'))).toEqual([
        'downPayment.maximumAmount:DownPaymentAmounts'
      ]);
      expect(issuesOf((p) => (p.downPayment.minimumAmount = '1000.001'))).toEqual([
        'downPayment.minimumAmount:CurrencyPrecision'
      ]);
      expect(issuesOf((p) => (p.accountOverrides.downPaymentOverridable = false))).toEqual([
        'downPayment:DownPaymentFixed'
      ]);
      expect(issuesOf((p) => (p.downPayment.inputModes = []))).toEqual(['downPayment.inputModes:InputModes']);
    });

    it('requires eligible products and a valid share when renewal is allowed', () => {
      expect(issuesOf((p) => (p.renewal.eligibleLoanProductIds = []))).toEqual([
        'renewal.eligibleLoanProductIds:RenewalProducts'
      ]);
      expect(issuesOf((p) => (p.renewal.maximumShareOfQuotationPercentage = '0'))).toEqual([
        'renewal.maximumShareOfQuotationPercentage:PercentageRange'
      ]);
      expect(
        issuesOf(
          (p) => (p.renewal = { allowed: false, eligibleLoanProductIds: [], maximumShareOfQuotationPercentage: null })
        )
      ).toEqual([]);
    });

    it('validates fee references, treatments and annual financing', () => {
      expect(issuesOf((p) => (p.fees[1].code = 'OPENING'))).toEqual(['fees[1].code:FeeCodeDuplicate']);
      expect(issuesOf((p) => (p.fees[1].chargeId = 11))).toEqual(['fees[1].chargeId:FeeChargeDuplicate']);
      expect(issuesOf((p) => (p.fees[0].code = 'opening fee'))).toEqual(['fees[0].code:RowCode']);
      expect(issuesOf((p) => (p.fees[0].chargeId = null))).toEqual(['fees[0].chargeId:Required']);
      expect(issuesOf((p) => (p.fees[0].allowedTreatments = ['PAID_SEPARATELY']))).toEqual([
        'fees[0].defaultTreatment:FeeDefaultTreatment'
      ]);
      expect(issuesOf((p) => (p.fees[0].allowedTreatments = []))).toEqual(['fees[0].allowedTreatments:FeeTreatments']);
      expect(issuesOf((p) => (p.fees[1].annualFinancing = 'NOT_APPLICABLE'))).toEqual([
        'fees[1].annualFinancing:FeeAnnualPolicy'
      ]);
      expect(issuesOf((p) => (p.fees[0].annualFinancing = 'FINANCE_FULL_TERM'))).toEqual([
        'fees[0].annualFinancing:FeeAnnualPolicy'
      ]);
      expect(issuesOf((p) => (p.fees[1].annualFinancing = 'FINANCE_FIRST_YEAR_ONLY'))).toEqual([
        'fees[1].defaultTreatment:FeeFinancedFirstYear'
      ]);
      expect(issuesOf((p) => (p.fees[1].defaultTreatment = 'FINANCED'))).toEqual([
        'fees[1].allowedTreatments:FeeCustomerFirstYear'
      ]);
      expect(
        issuesOf((p) => {
          p.fees = Array.from({ length: 31 }, (_, i) => ({ ...p.fees[0], code: `F${i}`, chargeId: 100 + i }));
        })
      ).toEqual(['fees:FeesLimit']);
    });

    it('takes the VAT rate from a native tax group and requires VAT on fees for VAT-applicable fees', () => {
      expect(issuesOf((p) => (p.vat = null))).toEqual(['fees[0].vatApplicable:FeeVat']);
      expect(issuesOf((p) => (p.vat.applyToFees = false))).toEqual(['fees[0].vatApplicable:FeeVat']);
      expect(
        issuesOf((p) => {
          p.vat.applyToFees = false;
          p.vat.applyToInterest = false;
          p.fees[0].vatApplicable = false;
          p.fees[0].vatAmountMode = null;
        })
      ).toEqual(['vat:VatScope']);
      expect(issuesOf((p) => (p.vat.taxGroupId = null))).toEqual(['vat.taxGroupId:Required']);
    });

    it('accepts a VAT amount mode only for a taxable fee, and leaves an unset mode to the backend readiness', () => {
      expect(issuesOf((p) => (p.fees[1].vatAmountMode = 'TAX_INCLUSIVE'))).toEqual([
        'fees[1].vatAmountMode:FeeVatAmountMode'
      ]);
      expect(issuesOf((p) => (p.fees[0].vatAmountMode = null))).toEqual([]);
    });

    it('validates collateral, LTV and liquid guarantee rules', () => {
      expect(issuesOf((p) => (p.collateral.maximumLoanToValuePercentage = '120'))).toEqual([
        'collateral.maximumLoanToValuePercentage:PercentageRange'
      ]);
      expect(issuesOf((p) => (p.collateral.liquidCollateralPercentage = '100.5'))).toEqual([
        'collateral.liquidCollateralPercentage:PercentageRange'
      ]);
      expect(
        issuesOf((p) => {
          p.collateral.liquidCollateralBasis = null;
          p.collateral.eligibleCollateralSavingsProductIds = [];
        })
      ).toEqual([
        'collateral.liquidCollateralBasis:Required',
        'collateral.eligibleCollateralSavingsProductIds:CollateralProducts'
      ]);
      expect(
        issuesOf((p) => {
          p.collateral = {
            maximumLoanToValuePercentage: null,
            liquidCollateralPercentage: '0',
            liquidCollateralBasis: null,
            eligibleCollateralSavingsProductIds: [],
            ltvExposureBasis: null
          };
        })
      ).toEqual(['collateral:CollateralEmpty']);
      expect(issuesOf((p) => (p.collateral = null))).toEqual([]);
      expect(issuesOf((p) => (p.collateral.maximumLoanToValuePercentage = null))).toEqual([
        'collateral.ltvExposureBasis:LtvBasisWithoutLimit'
      ]);
      expect(issuesOf((p) => (p.collateral.ltvExposureBasis = null))).toEqual([]);
    });

    it('validates commission and life-insurance bonuses', () => {
      expect(
        issuesOf((p) => p.bonuses.push({ ...p.bonuses[0], type: 'LIFE_INSURANCE_BONUS', maximumPercentage: '0' }))
      ).toEqual([
        'bonuses[1].code:BonusCodeDuplicate',
        'bonuses[1].maximumPercentage:PercentageRange'
      ]);
      expect(issuesOf((p) => (p.bonuses[0].maximumPercentage = '100.000001'))).toEqual([
        'bonuses[0].maximumPercentage:PercentageRange'
      ]);
    });
  });

  describe('form mapping', () => {
    const builder = new FormBuilder();

    it('round-trips a stored policy exactly through the form', () => {
      const form = createCreditPolicyForm(builder);
      patchCreditPolicyForm(form, builder, creditPolicy(), { currencyCode: 'MXN', name: 'Auto MXN' });
      expect(form.pristine).toBe(true);
      expect(toCreditPolicy(form)).toEqual(creditPolicy());
    });

    it('saves the TIR convention, credit-line caps, LTV basis and fee VAT modes of a loaded policy unchanged', () => {
      // The plugin's PUT replaces the whole policy, so a field the form drops is erased by the next save.
      const response =
        '{"revision":3,"policy":' +
        JSON.stringify(creditPolicy()).replace(/"(\w+)":"(\d+(?:\.\d+)?)"/g, '"$1":$2') +
        '}';
      const loaded = parseCreditPolicyJson<{ policy: CreditProductPolicy }>(response).policy;
      expect(loaded.tirConvention).toBe('DATED_ACTUAL_365_FIXED');
      expect(loaded.collateral.ltvExposureBasis).toBe('TOTAL_FINANCED_PRINCIPAL');
      expect(loaded.fees.map((fee) => fee.vatAmountMode)).toEqual([
        'TAX_EXCLUSIVE',
        null
      ]);
      expect(loaded.creditLineLimits).toEqual([
        { creditLine: 'AUTO', maximumFinancedPrincipal: '750000.00' },
        { creditLine: 'CSAF', maximumFinancedPrincipal: '1500000.5' }
      ]);

      const form = createCreditPolicyForm(builder);
      patchCreditPolicyForm(form, builder, loaded, { currencyCode: 'MXN', name: 'Auto MXN' });
      const body = serializeWriteRequest(3, toCreditPolicy(form));
      expect(parseCreditPolicyJson<{ policy: CreditProductPolicy }>(body).policy).toEqual(loaded);
      expect(body).toContain('"tirConvention":"DATED_ACTUAL_365_FIXED"');
      expect(body).toContain('"ltvExposureBasis":"TOTAL_FINANCED_PRINCIPAL"');
      expect(body).toContain('"vatAmountMode":"TAX_EXCLUSIVE"');
      expect(body).toContain(
        '"creditLineLimits":[{"creditLine":"AUTO","maximumFinancedPrincipal":750000.00},' +
          '{"creditLine":"CSAF","maximumFinancedPrincipal":1500000.5}]'
      );
    });

    it('loads a policy saved before these fields existed and writes them as explicit nulls', () => {
      const legacy = JSON.parse(JSON.stringify(creditPolicy()));
      delete legacy.tirConvention;
      delete legacy.creditLineLimits;
      delete legacy.collateral.ltvExposureBasis;
      legacy.fees.forEach((fee: Record<string, unknown>) => delete fee['vatAmountMode']);
      const form = createCreditPolicyForm(builder);
      patchCreditPolicyForm(form, builder, legacy, null);
      const policy = toCreditPolicy(form);
      expect(policy.tirConvention).toBeNull();
      expect(policy.creditLineLimits).toBeNull();
      expect(policy.collateral.ltvExposureBasis).toBeNull();
      expect(policy.fees.map((fee) => fee.vatAmountMode)).toEqual([
        null,
        null
      ]);
      const body = serializeWriteRequest(3, policy);
      expect(body).toContain('"tirConvention":null');
      expect(body).toContain('"creditLineLimits":null');
    });

    it('starts a new policy from the native identity only, without inferring financial choices', () => {
      const form = createCreditPolicyForm(builder);
      patchCreditPolicyForm(form, builder, null, { currencyCode: 'MXN', name: 'Auto MXN' });
      const policy = toCreditPolicy(form);
      expect(policy.currencyCode).toBe('MXN');
      expect(policy.displayName).toBe('Auto MXN');
      expect(policy.productCode).toBe('');
      expect(policy.supportedAmortizationTypes).toEqual([]);
      expect(policy.defaultAmortizationType).toBeNull();
      expect(policy.interestRate.defaultAnnualRate).toBe('');
      expect(policy.term.defaultNumberOfRepayments).toBeNull();
      expect(policy.vat).toBeNull();
      expect(policy.collateral).toBeNull();
      expect(policy.fees).toEqual([]);
      expect(policy.tirConvention).toBeNull();
      expect(policy.creditLineLimits).toBeNull();
    });

    it('clears only conditionally inapplicable values', () => {
      const form = createCreditPolicyForm(builder);
      patchCreditPolicyForm(form, builder, creditPolicy(), null);
      form.controls.gracePolicies.at(1).patchValue({ graceMode: 'NONE', deferredInterestTreatment: 'CAPITALIZE' });
      form.controls.renewal.controls.allowed.setValue(false);
      form.controls.fees.at(1).patchValue({ recurrence: 'ONE_TIME' });
      form.controls.fees.at(0).controls.vatApplicable.setValue(false);
      form.controls.vat.controls.enabled.setValue(false);
      form.controls.collateral.patchValue({ liquidCollateralPercentage: ' 0 ' });
      form.controls.creditLineLimits.clear();
      const policy = toCreditPolicy(form);
      expect(policy.gracePolicies[1]).toEqual({
        amortizationType: 'PD',
        graceMode: 'NONE',
        principalGracePeriods: 0,
        interestPaymentGracePeriods: 0,
        maximumPrincipalGracePeriods: 0,
        deferredInterestTreatment: 'NOT_APPLICABLE'
      });
      expect(policy.gracePolicies[0].interestPaymentGracePeriods).toBe(2);
      expect(policy.renewal).toEqual({
        allowed: false,
        eligibleLoanProductIds: [],
        maximumShareOfQuotationPercentage: null
      });
      expect(policy.fees[1].annualFinancing).toBe('NOT_APPLICABLE');
      expect(policy.fees[1].defaultTreatment).toBe('PAID_SEPARATELY');
      expect(policy.fees[0].vatAmountMode).toBeNull();
      expect(policy.vat).toBeNull();
      expect(policy.collateral).toEqual({
        maximumLoanToValuePercentage: '80',
        liquidCollateralPercentage: '0',
        liquidCollateralBasis: null,
        eligibleCollateralSavingsProductIds: [],
        ltvExposureBasis: 'TOTAL_FINANCED_PRINCIPAL'
      });
      expect(policy.creditLineLimits).toBeNull();
      expect(policy.tirConvention).toBe('DATED_ACTUAL_365_FIXED');

      form.controls.collateral.patchValue({ maximumLoanToValuePercentage: ' ', liquidCollateralPercentage: '10' });
      expect(toCreditPolicy(form).collateral).toEqual(
        expect.objectContaining({ maximumLoanToValuePercentage: null, ltvExposureBasis: null })
      );
    });

    it('keeps exactly one grace policy per supported method and preserves existing entries', () => {
      const form = createCreditPolicyForm(builder);
      patchCreditPolicyForm(form, builder, creditPolicy(), null);
      const pf = form.controls.gracePolicies.at(0);
      form.controls.supportedAmortizationTypes.setValue(['PF']);
      syncGracePolicies(form, builder);
      expect(form.controls.gracePolicies.length).toBe(1);
      expect(form.controls.gracePolicies.at(0)).toBe(pf);
      form.controls.supportedAmortizationTypes.setValue([
        'PF',
        'PD'
      ]);
      syncGracePolicies(form, builder);
      expect(form.controls.gracePolicies.at(1).getRawValue()).toEqual({
        amortizationType: 'PD',
        graceMode: 'NONE',
        principalGracePeriods: 0,
        maximumPrincipalGracePeriods: 0,
        deferredInterestTreatment: 'NOT_APPLICABLE'
      });
    });

    it('reports mirrored issues as a form-level error', () => {
      const form = createCreditPolicyForm(builder);
      form.setValidators(creditPolicyValidator(() => MXN));
      patchCreditPolicyForm(form, builder, creditPolicy(), null);
      expect(form.valid).toBe(true);
      form.controls.currencyCode.setValue('USD');
      expect(form.errors).toEqual({ policy: [{ field: 'currencyCode', key: 'CurrencyMismatch' }] });
    });
  });

  it('groups backend field paths by UI section', () => {
    expect(sectionOf('fees[2].chargeId')).toBe('fees');
    expect(sectionOf('gracePolicies[0].deferredInterestTreatment')).toBe('grace');
    expect(sectionOf('accountOverrides.principalGraceOverridable')).toBe('grace');
    expect(sectionOf('accountOverrides.downPaymentOverridable')).toBe('downPayment');
    expect(sectionOf('accountOverrides.interestRateOverridable')).toBe('amortization');
    expect(sectionOf('vat.taxGroupId')).toBe('vatCollateral');
    expect(sectionOf('collateral.ltvExposureBasis')).toBe('vatCollateral');
    expect(sectionOf('fees[0].vatAmountMode')).toBe('fees');
    expect(sectionOf('creditLineLimits[1].maximumFinancedPrincipal')).toBe('general');
    expect(sectionOf('creditLineLimits.maximumFinancedPrincipal')).toBe('general');
    expect(sectionOf('tirConvention')).toBe('amortization');
    expect(sectionOf('expectedRevision')).toBeNull();
    expect(sectionOf(null)).toBeNull();
  });

  it('lists the top-level policy fields that changed between versions', () => {
    const next = creditPolicy();
    next.interestRate.defaultAnnualRate = '21';
    next.fees.pop();
    expect(changedPolicyFields(creditPolicy(), next)).toEqual([
      'fees',
      'interestRate'
    ]);
    expect(changedPolicyFields(creditPolicy(), creditPolicy())).toEqual([]);
    const unapproved = creditPolicy();
    unapproved.tirConvention = null;
    unapproved.creditLineLimits = null;
    expect(changedPolicyFields(creditPolicy(), unapproved)).toEqual([
      'creditLineLimits',
      'tirConvention'
    ]);
    expect(changedPolicyFields(null, next)).toEqual([]);
  });

  it('ignores JSON member order but not array order or decimal text', () => {
    const reordered = creditPolicy();
    reordered.interestRate = Object.fromEntries(
      Object.entries(reordered.interestRate).reverse()
    ) as CreditProductPolicy['interestRate'];
    expect(changedPolicyFields(creditPolicy(), reordered)).toEqual([]);

    const swapped = creditPolicy();
    swapped.fees.reverse();
    expect(changedPolicyFields(creditPolicy(), swapped)).toEqual(['fees']);

    const rescaled = creditPolicy();
    rescaled.interestRate.defaultAnnualRate = rescaled.interestRate.defaultAnnualRate + '0';
    expect(changedPolicyFields(creditPolicy(), rescaled)).toEqual(['interestRate']);
  });

  it('mirrors the plugin authorization: ALL_FUNCTIONS or the exact permission', () => {
    const permission = 'PUBLISH_CREDIT_PRODUCT_POLICY';
    expect(creditPolicyPermission(['ALL_FUNCTIONS'], permission, true)).toBe(true);
    expect(creditPolicyPermission([permission], permission, true)).toBe(true);
    expect(creditPolicyPermission(['ALL_FUNCTIONS_READ'], permission, true)).toBe(false);
    expect(creditPolicyPermission(['UPDATE_CREDIT_PRODUCT_POLICY'], permission, true)).toBe(false);
    expect(creditPolicyPermission(null, permission, true)).toBe(false);
    expect(creditPolicyPermission([], permission, false)).toBe(true);
  });

  describe('failure classification', () => {
    const http = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

    it('distinguishes revision conflicts, denial and validation errors with their details', () => {
      expect(classifyFailure(http(409, { defaultUserMessage: 'stale' }))).toEqual({ kind: 'conflict', details: [] });
      expect(classifyFailure(http(403, null)).kind).toBe('denied');
      expect(classifyFailure(http(401, null)).kind).toBe('denied');
      expect(
        classifyFailure(
          http(
            400,
            JSON.stringify({
              defaultUserMessage: 'Validation errors',
              errors: [
                { parameterName: 'fees[0].chargeId', defaultUserMessage: 'Charge 99 does not exist' },
                { parameterName: 'effectiveFrom', developerMessage: 'Must not be retroactive' }
              ]
            })
          )
        )
      ).toEqual({
        kind: 'invalid',
        details: [
          { field: 'fees[0].chargeId', message: 'Charge 99 does not exist' },
          { field: 'effectiveFrom', message: 'Must not be retroactive' }
        ]
      });
      expect(classifyFailure(http(500, 'not json')).kind).toBe('failed');
      expect(classifyFailure(new Error('offline')).kind).toBe('failed');
    });

    it('classifies malformed error bodies without throwing', () => {
      expect(classifyFailure(http(409, { errors: 'not a list' }))).toEqual({ kind: 'conflict', details: [] });
      expect(classifyFailure(http(409, { errors: [null] }))).toEqual({ kind: 'conflict', details: [] });
      expect(
        classifyFailure(
          http(400, {
            errors: [
              null,
              'text',
              { parameterName: 'term', defaultUserMessage: 'Term out of range' },
              { parameterName: 7, defaultUserMessage: { nested: true } }
            ]
          })
        )
      ).toEqual({ kind: 'invalid', details: [{ field: 'term', message: 'Term out of range' }] });
      expect(classifyFailure(http(400, { errors: 'oops', defaultUserMessage: 'Invalid' }))).toEqual({
        kind: 'invalid',
        details: [{ field: null, message: 'Invalid' }]
      });
    });

    it('tells a missing product or version apart from a backend without the credit policy API', () => {
      expect(
        classifyFailure(http(404, { userMessageGlobalisationCode: 'error.msg.credit.product.loan.product.not.found' }))
          .kind
      ).toBe('notFound');
      expect(
        classifyFailure(
          http(404, { userMessageGlobalisationCode: 'error.msg.credit.product.policy.version.not.found' })
        ).kind
      ).toBe('notFound');
      expect(classifyFailure(http(404, { userMessageGlobalisationCode: 'error.msg.resource.not.found' })).kind).toBe(
        'unavailable'
      );
      expect(classifyFailure(http(404, '<html>Not Found</html>')).kind).toBe('unavailable');
    });
  });
});
