/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, Route } from '@playwright/test';
import { serializeInvestmentJson } from '../../src/app/products/investment-products/investment-json';
import {
  Investment,
  InvestmentApplication
} from '../../src/app/products/investment-products/investment-contracting/investment-contracting.models';
import {
  otherServicingId,
  servicingApplication,
  servicingCycle,
  servicingId,
  servicingInvestment,
  servicingMaturity,
  servicingObservation,
  servicingPreview,
  servicingReadiness,
  servicingRenewal,
  servicingSchedule
} from '../../src/app/products/investment-products/investment-management/investment-management.fixtures';
import {
  NativeTransaction,
  NativeTransfer,
  ServicingObservation
} from '../../src/app/products/investment-products/investment-management/investment-management.models';
import { listInvestments } from './investment-listing';
import { simulatorBackend } from './investment-simulator';

export const noteId = servicingId;
export const cedeId = otherServicingId;
/** An application that exists but belongs to customer 8. */
export const foreignId = 'f00dfeed-0000-4000-8000-000000000008';

const root = '/v1/investment-applications';

const cede: InvestmentApplication = {
  ...servicingApplication,
  applicationId: cedeId,
  investmentType: 'CEDE',
  revision: 1,
  request: { ...servicingApplication.request, productId: 42, investmentAmount: '2500.50', termDays: 180 },
  nativeFixedDepositAccountId: null,
  nativeAccountStatus: null,
  rateVersion: 1
};
const foreign: InvestmentApplication = {
  ...servicingApplication,
  applicationId: foreignId,
  request: { ...servicingApplication.request, clientId: 8 }
};

/** The same applications as the customer listing returns them; the foreign one never appears for customer 7. */
const investments: Investment[] = [
  { ...servicingInvestment, productName: 'Synthetic Investment' },
  {
    ...servicingInvestment,
    applicationId: cedeId,
    productId: 42,
    productName: 'Synthetic CEDE',
    investmentType: 'CEDE',
    lifecycle: 'DRAFT',
    applicationStatus: 'DRAFT',
    fundingStatus: 'NOT_STARTED',
    revision: 1,
    principal: '2500.50',
    annualRatePercent: '8.5',
    termDays: 180,
    openingDate: null,
    maturityDate: null,
    nativeAccountId: null,
    nativeAccountNo: null,
    nativeAccountStatus: null,
    fundingTransferId: null,
    createdAtUtc: '2026-11-21T15:00:00Z'
  },
  { ...servicingInvestment, applicationId: foreignId, clientId: 8 }
];

const postings: NativeTransaction[] = [
  {
    id: 901,
    type: 'INTEREST_POSTING',
    date: '2026-11-30',
    amount: '12.340000',
    reversed: true,
    reversal: false,
    originalTransactionId: null
  },
  {
    id: 902,
    type: 'INTEREST_POSTING',
    date: '2026-11-30',
    amount: '12.340000',
    reversed: false,
    reversal: true,
    originalTransactionId: 901
  },
  {
    id: 903,
    type: 'INTEREST_POSTING',
    date: '2026-12-01',
    amount: '12.345678',
    reversed: false,
    reversal: false,
    originalTransactionId: null
  },
  {
    id: 904,
    type: 'WITHHOLD_TAX',
    date: '2026-12-01',
    amount: '1.234567',
    reversed: false,
    reversal: false,
    originalTransactionId: null
  }
];
const payouts: NativeTransfer[] = [
  {
    id: 77,
    type: 'ACCOUNT_TRANSFER',
    date: '2026-12-01',
    sourceTransactionId: 905,
    destinationTransactionId: 906,
    amount: '11.111111',
    effective: true
  }
];
const transfers: NativeTransfer[] = [
  {
    id: 78,
    type: 'ACCOUNT_TRANSFER',
    date: '2026-12-02',
    sourceTransactionId: 907,
    destinationTransactionId: 908,
    amount: '10000.015',
    effective: true
  }
];
/** 25 application audit rows so the first page (20) is full and a second page is needed. */
const applicationAudit = Array.from({ length: 25 }, (_, index) => ({
  id: index + 1,
  event: index === 0 ? 'CREATE' : 'UPDATE',
  applicationRevision: Math.min(index + 1, 3),
  status: 'DRAFT',
  blockers: index === 24 ? ['APPLICATION_DRAFT'] : [],
  actorId: 2,
  recordedAtUtc: `2026-11-${String(19 + Math.floor(index / 5)).padStart(2, '0')}T1${index % 10}:00:00Z`,
  businessDate: '2026-11-19'
}));

/**
 * Synthetic BE-06/07/08 servicing contracts over the FE-02 customer fixture. Cursor pagination, tenant echo and
 * Idempotency-Key replay follow the backend contract; values are display data, never financial evidence.
 */
export async function managementBackend(page: Page) {
  const simulator = await simulatorBackend(page);
  const state = {
    /** Relative path prefixes answered with an error status, e.g. ['/renewals', 404]. */
    failures: new Map<string, number>(),
    investments: [...investments],
    /** Store the next recorded observation but answer with this status (a lost response). */
    loseNextRecord: 0,
    reads: [] as string[],
    writes: [] as { method: string; path: string; key: string | null; body: string | null }[],
    renewalHistory: [] as ServicingObservation[],
    maturityHistory: [] as ServicingObservation[]
  };
  const recorded = new Map<string, ServicingObservation>();
  const applications: Record<string, InvestmentApplication> = {
    [noteId]: servicingApplication,
    [cedeId]: cede,
    [foreignId]: foreign
  };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: serializeInvestmentJson(body) });
  const page_ = <T>(rows: T[], url: URL, key: (row: T) => number) => {
    const after = Number(url.searchParams.get('after') ?? 0);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return rows.filter((row) => key(row) > after).slice(0, limit);
  };
  const byId = (row: { id: number }) => row.id;

  await page.route(
    (url) => /\/clients\/\d+\/accounts$/.test(url.pathname),
    (route) =>
      json(route, {
        fixedDepositAccounts: [
          { id: 55, accountNo: '000000055', productName: 'Synthetic Investment', status: { value: 'Active' } },
          { id: 60, accountNo: '000000060', productName: 'Synthetic legacy deposit', status: { value: 'Active' } }
        ],
        savingsAccounts: [],
        loanAccounts: []
      })
  );

  await page.route(
    (url) => /\/investment-applications(\/|$)/.test(url.pathname),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.split('/api')[1] ?? '';
      const method = request.method();
      if (method === 'GET') state.reads.push(path + url.search);
      else
        state.writes.push({
          method,
          path,
          key: request.headers()['idempotency-key'] ?? null,
          body: request.postData()
        });
      if (path === root) {
        const status = state.failures.get(root);
        return status ? json(route, { errors: [] }, status) : json(route, listInvestments(state.investments, url));
      }
      const match = /^\/v1\/investment-applications\/([0-9a-f-]{36})(\/.*)?$/.exec(path);
      const application = match && applications[match[1]];
      if (!application) return json(route, { errors: [] }, 404);
      const id = application.applicationId;
      const relative = match[2] ?? '';
      for (const [
        prefix,
        status
      ] of state.failures) if (relative.startsWith(prefix)) return json(route, { errors: [] }, status);
      const note = id === noteId;

      if (relative === '') return json(route, application);
      if (relative === '/audit')
        return json(route, page_(note ? applicationAudit : applicationAudit.slice(0, 1), url, byId));

      if (relative === '/interest/readiness')
        return json(
          route,
          note
            ? servicingReadiness
            : {
                ...servicingReadiness,
                applicationId: id,
                configuredRate: '8.5',
                rateVersion: 1,
                nativeAccount: null,
                blockers: [
                  'APPLICATION_DRAFT',
                  'NATIVE_ACCOUNT_MISSING_OR_UNVERIFIED'
                ]
              }
        );
      if (relative === '/interest/schedule')
        return json(route, { ...servicingSchedule, applicationId: id, applicationRevision: application.revision });
      const period = /^\/interest\/periods\/(\d+)$/.exec(relative);
      if (period) {
        const row = servicingSchedule.periods.find((item) => item.periodNumber === Number(period[1]));
        return row ? json(route, row) : json(route, { errors: [] }, 404);
      }
      if (relative === '/interest/history')
        return json(
          route,
          page_(
            note
              ? [
                  servicingObservation('INTEREST', 1, {
                    payoutMode: 'AT_MATURITY',
                    blockers: ['TAX_INTEGRATION_UNVERIFIED']
                  })
                ]
              : [],
            url,
            byId
          )
        );
      if (relative === '/interest/postings') return json(route, page_(note ? postings : [], url, byId));
      if (relative === '/interest/payouts') return json(route, page_(note ? payouts : [], url, byId));

      if (relative === '/renewals/current')
        return json(
          route,
          note
            ? servicingRenewal
            : {
                ...servicingRenewal,
                applicationId: id,
                currentCycle: null,
                mode: 'NONE',
                lineage: null,
                dueStatus: 'UNVERIFIED',
                blockers: ['NATIVE_ACCOUNT_MISSING_OR_UNVERIFIED']
              }
        );
      if (relative === '/renewals/history') return json(route, page_(note ? state.renewalHistory : [], url, byId));
      if (relative === '/renewals/cycles')
        return json(
          route,
          page_(note ? [servicingCycle] : [], url, (row) => row.number)
        );

      if (relative === '/maturity/status')
        return json(
          route,
          note
            ? servicingMaturity
            : {
                ...servicingMaturity,
                applicationId: id,
                nativeMaturityDate: null,
                nativeStatus: null,
                maturityStatus: 'UNVERIFIED',
                proposedPath: 'BLOCKED',
                blockers: ['NATIVE_ACCOUNT_MISSING_OR_UNVERIFIED']
              }
        );
      if (relative === '/maturity/settlement-preview')
        return json(route, {
          ...servicingPreview,
          status: note ? servicingMaturity : { ...servicingMaturity, applicationId: id, nativeMaturityDate: null }
        });
      if (relative === '/maturity/history') return json(route, page_(note ? state.maturityHistory : [], url, byId));
      if (relative === '/maturity/transfer-evidence') return json(route, page_(note ? transfers : [], url, byId));

      const action =
        method === 'POST' && relative === '/renewals/prepare'
          ? 'RENEWAL'
          : method === 'POST' && relative === '/maturity/reconcile'
            ? 'MATURITY'
            : null;
      if (action) {
        const key = request.headers()['idempotency-key'];
        if (!key || !/^[A-Za-z0-9._:-]{1,100}$/.test(key)) return json(route, { errors: [] }, 400);
        const replay = recorded.get(key);
        if (replay) return replay.subject === action ? json(route, replay) : json(route, { errors: [] }, 409);
        const history = action === 'RENEWAL' ? state.renewalHistory : state.maturityHistory;
        const observation = servicingObservation(
          action,
          (action === 'RENEWAL' ? 100 : 200) + history.length,
          action === 'RENEWAL'
            ? {
                mode: servicingRenewal.mode,
                dueStatus: servicingRenewal.dueStatus,
                blockers: servicingRenewal.blockers
              }
            : { status: servicingMaturity, settlementEvidenceStatus: 'NO_EFFECTIVE_MATCHING_TRANSFER_OBSERVED' }
        );
        recorded.set(key, observation);
        history.push(observation);
        if (state.loseNextRecord) {
          const status = state.loseNextRecord;
          state.loseNextRecord = 0;
          return json(route, { errors: [] }, status);
        }
        return json(route, observation);
      }
      return json(route, { errors: [] }, 404);
    }
  );
  return Object.assign(state, { simulator });
}
