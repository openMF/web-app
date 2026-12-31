/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page } from '@playwright/test';
import { serializeInvestmentJson } from '../../src/app/products/investment-products/investment-json';
import {
  servicingAccount,
  servicingApplication,
  servicingObservation
} from '../../src/app/products/investment-products/investment-management/investment-management.fixtures';
import {
  CancellationEvent,
  CancellationObservation,
  CancellationPreview
} from '../../src/app/products/investment-products/investment-management/investment-servicing.models';
import { managementBackend, noteId } from './investment-management';

export const decisionRow = (
  action: CancellationEvent,
  id = 1,
  actorId = 5,
  nonRenewal = false
): CancellationObservation => ({
  ...servicingObservation('RENEWAL', id),
  actorId,
  action,
  subject: nonRenewal ? 'NON_RENEWAL' : 'EARLY_CANCELLATION',
  nativeAccountId: servicingAccount.id,
  applicationRevision: servicingApplication.revision
});

export async function servicingBackend(page: Page) {
  const base = await managementBackend(page);
  const quote: CancellationPreview = {
    applicationId: noteId,
    nativeAccountId: servicingAccount.id,
    currency: 'USD',
    originalPrincipal: '10000.015',
    currentCyclePrincipal: '10000.015',
    elapsedDays: 30,
    businessDate: '2026-12-19',
    maturityDate: '2027-02-17',
    mode: 'VERSIONED_REFERENCE',
    policy: {
      code: 'NOTE_90',
      version: 4,
      definition: {
        effectiveFrom: '2026-11-19',
        convention: 'ACTUAL_CALENDAR_DAYS_FROM_ACTIVATION',
        basis: 'ORIGINAL_CYCLE_PRINCIPAL_AND_GROSS_EARNED_INTEREST',
        termDays: 90,
        approvalReference: 'B-184',
        bands: [
          { firstDay: 1, lastDay: 30, interestPercent: '100', principalPercent: '10' },
          { firstDay: 31, lastDay: 60, interestPercent: '90', principalPercent: '9' },
          { firstDay: 61, lastDay: 89, interestPercent: '0', principalPercent: '0' }
        ]
      }
    },
    estimatedEarnedInterest: '12.345678',
    previouslyPostedInterest: '4.09999',
    interestPenalty: '12.345678',
    principalPenalty: '1000.0015',
    observedPreviouslyWithheldTax: '0.0001',
    estimatedGrossSettlement: '9000.0135',
    linkedMainAccountId: 22,
    mainAccountStatus: 'MAIN_ACCOUNT_NATIVE_CREDIT_CHECKS_PASSED_POLICY_PENDING',
    requestEligible: true,
    financialExecutionSupported: false,
    blockers: [
      'NATIVE_PRINCIPAL_PENALTY_UNSUPPORTED',
      'SETTLEMENT_WITHHOLDING_UNVERIFIED'
    ]
  };
  const state = {
    base,
    quote,
    noticeDate: '2027-02-15',
    noticeDays: 2,
    noticeEligible: true,
    loseResponse: false,
    failBeforeRecord: false,
    unavailable: false,
    reads: [] as string[],
    writes: [] as { action: CancellationEvent; key: string; nonRenewal: boolean }[],
    decisions: [] as CancellationObservation[]
  };
  const recorded = new Map<string, CancellationObservation>();
  const reconciliation = {
    applicationId: noteId,
    observedAt: '2026-12-19T12:00:00Z',
    complete: false,
    blockers: [
      'APPROVED_WITHHOLDING_EXPECTATION_UNAVAILABLE',
      'PENALTY_ATTRIBUTION_UNVERIFIED'
    ],
    discrepancies: [
      {
        code: 'JOURNAL_DEBIT_CREDIT_MISMATCH',
        severity: 'HIGH',
        resolution: 'OPEN',
        accountId: servicingAccount.id,
        observedAt: '2026-12-19T12:00:00Z',
        nativeReferences: [
          { type: 'JOURNAL', id: 581 },
          { type: 'SAVINGS_TRANSACTION', id: 903 }
        ]
      },
      {
        code: 'REVERSED_NATIVE_TRANSACTION',
        severity: 'REVIEW',
        resolution: 'OPEN',
        accountId: servicingAccount.id,
        observedAt: '2026-12-19T12:00:00Z',
        nativeReferences: [{ type: 'SAVINGS_TRANSACTION', id: 901 }]
      }
    ]
  };
  await page.route(
    (url) =>
      /\/investment-applications\/[^/]+\/(cancellation(?:\/.*)?|tax|accounting|reconciliation(?:\/history)?)$/.test(
        url.pathname
      ) || /\/journalentries\/581$/.test(url.pathname),
    (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const after = Number(url.searchParams.get('after') ?? '0');
      const limit = Number(url.searchParams.get('limit') ?? '20');
      const nonRenewal = url.searchParams.get('nonRenewal') === 'true';
      const suffix = url.pathname.split(noteId)[1] ?? url.pathname;
      const respond = (data: unknown, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: serializeInvestmentJson(data) });
      if (request.method() === 'GET') state.reads.push(suffix);
      if (state.unavailable) return respond({}, 404);
      if (suffix === '/cancellation/preview') return respond(quote);
      if (suffix === '/cancellation/non-renewal')
        return respond({
          applicationId: noteId,
          cycle: 0,
          maturityDate: '2027-02-17',
          businessDate: state.noticeDate,
          windowOpensOn: state.noticeDays === 2 ? '2027-02-15' : '2027-02-16',
          cutoffDate: '2027-02-16',
          noticePolicy: { code: 'NON_RENEWAL', version: 3, definition: { noticeDays: state.noticeDays } },
          requestEligible: state.noticeEligible,
          blockers: state.noticeEligible ? [] : ['OUTSIDE_NON_RENEWAL_NOTICE_WINDOW']
        });
      if (suffix === '/cancellation/history')
        return respond(
          state.decisions
            .filter((row) => row.id > after && row.subject === (nonRenewal ? 'NON_RENEWAL' : 'EARLY_CANCELLATION'))
            .slice(0, limit)
        );
      if (suffix === '/cancellation/closure-evidence')
        return respond({
          accountId: servicingAccount.id,
          status: 'ACTIVE',
          attribution: 'NO_NATIVE_PREMATURE_CLOSURE_OBSERVED',
          matchingTransfers: [],
          withdrawalCandidates: [],
          truncated: false
        });
      if (suffix.startsWith('/cancellation/requests') && request.method() === 'POST') {
        const key = request.headers()['idempotency-key'];
        const parts = suffix.split('/');
        const action = (parts.length === 3 ? 'REQUEST' : parts[4].toUpperCase() + '_' + parts[3]) as CancellationEvent;
        state.writes.push({ key, action, nonRenewal });
        if (state.failBeforeRecord) {
          state.failBeforeRecord = false;
          return route.abort('timedout');
        }
        let row = recorded.get(key);
        if (!row) {
          row = decisionRow(action, Math.max(0, ...state.decisions.map((entry) => entry.id)) + 1, 2, nonRenewal);
          state.decisions.push(row);
          recorded.set(key, row);
        }
        if (state.loseResponse) {
          state.loseResponse = false;
          return respond({}, 504);
        }
        return respond(row);
      }
      if (suffix === '/tax')
        return respond({
          applicationId: noteId,
          businessDate: '2026-12-19',
          periodFrom: url.searchParams.get('from'),
          periodThrough: url.searchParams.get('through'),
          taxPolicyId: 'ISR-OBS',
          taxPolicyVersion: 2,
          profileStatus: 'UNVERIFIED',
          sourcePopulationComplete: false,
          observedLedgerTotals: [
            { currency: 'USD', currencyDigits: 2, accountCount: 2, observedLedgerBalance: '10003.141592' }
          ],
          accounts: [],
          amounts: [
            { kind: 'GROSS_SIMULATION_ESTIMATE', currency: 'USD', nativeReferences: [] },
            { kind: 'TAX_ESTIMATE', currency: 'USD', nativeReferences: [] },
            { kind: 'NATIVE_TAX_WITHHELD', amount: '1.234567', currency: 'USD', nativeReferences: [904] },
            { kind: 'NET_SETTLEMENT', currency: 'USD', nativeReferences: [] }
          ],
          blockers: [
            'INVESTMENT_TREATMENT_UNAPPROVED',
            'TAXABLE_BASIS_UNAPPROVED'
          ],
          withholdingExecutionSupported: false
        });
      if (suffix === '/accounting')
        return respond({
          applicationId: noteId,
          productId: 41,
          currency: 'USD',
          mappings: [{ mappingId: 21, glAccountId: 188, disabled: false }],
          fixedDepositMappingsValid: false,
          clearingAccountValid: false,
          financialExecutionSupported: false,
          blockers: [
            'NATIVE_GL_MAPPING_MISSING_OR_DUPLICATE:4',
            'NATIVE_PRINCIPAL_PENALTY_UNSUPPORTED'
          ]
        });
      if (suffix === '/reconciliation') return respond(reconciliation);
      if (suffix === '/reconciliation/history')
        return respond([
          {
            ...servicingObservation('RENEWAL', 88),
            subject: 'FINANCIAL_RECONCILIATION',
            action: 'ASSESS',
            assessment: reconciliation
          }
        ]);
      if (suffix.endsWith('/journalentries/581'))
        return respond({
          id: 581,
          transactionId: 'S903',
          transactionDate: [
            2026,
            12,
            1
          ],
          entryType: { code: 'DEBIT', value: 'DEBIT' },
          glAccountId: 188,
          amount: '12.345678',
          currency: { code: 'USD', decimalPlaces: 2 },
          reversed: false
        });
      return respond({}, 404);
    }
  );
  return state;
}
