/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, Route } from '@playwright/test';
import {
  parseInvestmentJson,
  serializeInvestmentJson
} from '../../src/app/products/investment-products/investment-json';
import {
  ApplicationInput,
  BeneficiaryInput,
  ContractPreparation,
  ContractVersion,
  InvestmentApplication,
  InvestmentBeneficiary
} from '../../src/app/products/investment-products/investment-contracting/investment-contracting.models';
import {
  formatPercentage,
  percentageUnits
} from '../../src/app/products/investment-products/investment-contracting/investment-contracting-validation';
import { SimulationRequest } from '../../src/app/products/investment-products/investment-simulator/investment-simulator.models';
import { simulationResultFixture } from '../../src/app/products/investment-products/investment-simulator/investment-simulator.fixtures';
import { simulatorBackend } from './investment-simulator';

export const appId = '5012ec87-e50d-48ce-ab80-f40f885f2a01';
const root = '/v1/investment-applications';
const stamp = { actorId: 2, recordedAtUtc: '2026-11-19T16:00:00Z', businessDate: '2026-11-19' };

export async function contractingBackend(page: Page) {
  const simulator = await simulatorBackend(page);
  const state = {
    writes: [] as { method: string; path: string; body: string; expectedRevision: string | null }[],
    loseCreate: false,
    loseBeneficiary: false,
    templateUnavailable: false,
    reprice: false,
    holdPreview: null as Promise<void> | null,
    readyForFunding: false,
    insufficientFunds: true,
    records: [] as InvestmentApplication[],
    payees: [] as InvestmentBeneficiary[],
    beneficiaryHistory: [] as ReturnType<typeof beneficiaryAudit>[],
    snapshots: new Map<number, ReturnType<typeof allocation>>(),
    versions: [] as ContractVersion[],
    appAudit: [] as { id: number; event: string; applicationRevision: number; status: string }[],
    holdBeneficiaries: null as Promise<void> | null
  };
  const recordedKeys = new Map<string, string>();
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: serializeInvestmentJson(body)
    });
  function allocation() {
    const units = state.payees.reduce((sum, row) => sum + percentageUnits(row.participationPercentage)!, 0n);
    return {
      applicationId: appId,
      revision: state.beneficiaryHistory.length,
      beneficiaries: state.payees,
      allocationTotal: formatPercentage(units),
      allocationStatus: units === 10000n ? 'COMPLETE' : state.payees.length ? 'INCOMPLETE' : 'MISSING',
      internalControlSchemaVerified: false
    };
  }
  function beneficiaryAudit(event: string, beneficiaryId: string, previous: number) {
    return {
      ...stamp,
      event,
      beneficiaryId,
      revision: previous + 1,
      beneficiaryCount: state.payees.length,
      allocationTotal: allocation().allocationTotal
    };
  }
  function contractStatus(version: ContractVersion) {
    if (version.contractVersion < state.versions.length) return 'SUPERSEDED';
    return version.applicationRevision === state.records[0].revision &&
      version.beneficiaryRevision === state.beneficiaryHistory.length
      ? 'PREPARATION_DRAFT'
      : 'STALE';
  }
  function contractBlockers() {
    const current = state.versions.at(-1);
    return [
      ...(state.payees.length
        ? allocation().allocationStatus === 'COMPLETE'
          ? []
          : ['BENEFICIARY_ALLOCATION_INCOMPLETE']
        : ['BENEFICIARIES_REQUIRED']),
      'BENEFICIARY_SCHEMA_UNVERIFIED',
      ...(current ? (contractStatus(current) === 'STALE' ? ['CONTRACT_STALE'] : []) : ['CONTRACT_REQUIRED']),
      'CONTRACT_TEMPLATE_UNAVAILABLE',
      'SIGNATURE_VERIFICATION_UNAVAILABLE'
    ];
  }
  function readiness() {
    return {
      applicationId: appId,
      applicationRevision: state.records[0].revision,
      readyForSubmission: false,
      readyForApproval: false,
      readyForActivation: false,
      readyForFunding: state.readyForFunding,
      submissionBlockers: ['NATIVE_RATE_INTEGRATION_UNAVAILABLE'],
      approvalBlockers: contractBlockers(),
      blockers: [
        ...contractBlockers(),
        'NATIVE_ACTIVATION_FUNDING_UNVERIFIED',
        ...(state.insufficientFunds ? ['INSUFFICIENT_AVAILABLE_FUNDS'] : [])
      ]
    };
  }
  function audit(event: string) {
    state.appAudit.push({
      ...stamp,
      id: state.appAudit.length + 1,
      event,
      applicationRevision: state.records[0].revision,
      status: 'DRAFT'
    });
  }
  function store(body: ApplicationInput, revision: number): InvestmentApplication {
    const record: InvestmentApplication = {
      applicationId: appId,
      request: body,
      investmentType: body.productId === 42 ? 'CEDE' : 'PROMISSORY_NOTE',
      currencyCode: 'USD',
      revision,
      applicationStatus: 'DRAFT',
      fundingStatus: 'NOT_STARTED',
      policyRevision: 1,
      rateVersion: 3,
      nativeFixedDepositAccountId: null,
      createdAtUtc: stamp.recordedAtUtc,
      updatedAtUtc: stamp.recordedAtUtc
    };
    state.records[0] = record;
    audit(revision === 1 ? 'APPLICATION_CREATED' : 'APPLICATION_UPDATED');
    return record;
  }
  await page.route('**/investment-products/simulations/validate', async (route) => {
    if (state.holdPreview) await state.holdPreview;
    const input = parseInvestmentJson<SimulationRequest>(route.request().postData()!);
    const preview = simulationResultFixture(input, { simulationId: null, policyRevision: state.reprice ? 2 : 1 });
    return json(route, preview);
  });

  await page.route('**/investment-applications**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/api')[1];
    const method = route.request().method();
    const body = route.request().postData() ?? '';
    const expectedRevision = url.searchParams.get('expectedRevision');
    if (method !== 'GET') state.writes.push({ method, path, body, expectedRevision });

    if (path === root + '/template')
      return state.templateUnavailable
        ? json(route, {}, 503)
        : json(route, {
            investmentTypes: [
              'PROMISSORY_NOTE',
              'CEDE'
            ],
            interestPayoutModes: [
              'AT_MATURITY',
              'MONTHLY'
            ],
            nativeSubmissionSupported: false,
            approvalSupported: false,
            activationSupported: false
          });
    if (path === root && method === 'POST') {
      const input = parseInvestmentJson<ApplicationInput & { requestKey: string }>(body);
      if (recordedKeys.has(input.requestKey)) {
        return recordedKeys.get(input.requestKey) === body ? json(route, state.records[0]) : json(route, {}, 409);
      }
      if (input.clientId !== 7 || input.fundingAccountId !== 18) return json(route, {}, 400);
      recordedKeys.set(input.requestKey, body);
      const record = store(input, 1);
      if (state.loseCreate) {
        state.loseCreate = false;
        return json(route, {}, 502);
      }
      return json(route, record);
    }

    const prefix = root + '/' + appId;
    if (!state.records.length || !(path === prefix || path.startsWith(prefix + '/'))) return json(route, {}, 404);
    const relative = path.slice(prefix.length);
    if (relative === '') {
      if (method === 'GET') return json(route, state.records[0]);
      const revision = state.records[0].revision;
      if (method === 'PUT' && Number(expectedRevision) === revision)
        return json(route, store(parseInvestmentJson<ApplicationInput>(body), revision + 1));
      return json(route, {}, 409);
    }
    if (relative === '/readiness' || relative === '/validate') {
      if (method === 'POST') audit('PREREQUISITES_CHECKED');
      return json(route, readiness());
    }
    if (relative === '/audit') return json(route, state.appAudit);
    if (relative === '/beneficiaries/history') return json(route, state.beneficiaryHistory);
    const snapshot = /^\/beneficiaries\/history\/(\d+)$/.exec(relative);
    if (snapshot) return json(route, state.snapshots.get(Number(snapshot[1])) ?? {});
    if (relative === '/beneficiaries' && method === 'GET') {
      if (state.holdBeneficiaries) await state.holdBeneficiaries;
      return json(route, allocation());
    }
    if (relative.startsWith('/beneficiaries')) {
      const revision = state.beneficiaryHistory.length;
      if (Number(expectedRevision) !== revision) return json(route, {}, 409);
      const id = method === 'POST' ? 'synthetic-' + (revision + 1) : relative.split('/').at(-1)!;
      if (method === 'DELETE') {
        state.payees = state.payees.filter((entry) => entry.beneficiaryId !== id);
      } else {
        const { identityNumber, ...input } = parseInvestmentJson<BeneficiaryInput>(body);
        if (!identityNumber) return json(route, {}, 400);
        state.payees = [
          ...state.payees.filter((entry) => entry.beneficiaryId !== id),
          { ...input, beneficiaryId: id }
        ];
      }
      const event =
        method === 'POST' ? 'BENEFICIARY_ADDED' : method === 'PUT' ? 'BENEFICIARY_UPDATED' : 'BENEFICIARY_RETIRED';
      const row = beneficiaryAudit(event, id, revision);
      state.beneficiaryHistory.push(row);
      state.snapshots.set(row.revision, allocation());
      if (state.loseBeneficiary) {
        state.loseBeneficiary = false;
        return json(route, {}, 503);
      }
      return json(route, row);
    }
    if (relative === '/contracts/template')
      return json(route, {
        contractType: state.records[0].investmentType,
        approvedTemplateAvailable: false,
        uploadSupported: false,
        signatureVerificationSupported: false,
        blockers: [
          'CONTRACT_TEMPLATE_UNAVAILABLE',
          'SIGNATURE_VERIFICATION_UNAVAILABLE'
        ]
      });
    if (relative === '/contracts') {
      const latest = state.versions.at(-1);
      if (method === 'GET')
        return json(route, {
          applicationId: appId,
          applicationRevision: state.records[0].revision,
          beneficiaryRevision: state.beneficiaryHistory.length,
          contractStatus: latest ? contractStatus(latest) : 'NOT_STARTED',
          contractVersion: latest?.contractVersion ?? null,
          blockers: contractBlockers()
        });
      const input = parseInvestmentJson<ContractPreparation>(body);
      if (
        input.expectedApplicationRevision !== state.records[0].revision ||
        input.expectedBeneficiaryRevision !== state.beneficiaryHistory.length ||
        input.expectedContractVersion !== state.versions.length
      )
        return json(route, {}, 409);
      if (allocation().allocationStatus !== 'COMPLETE') return json(route, {}, 400);
      const entry: ContractVersion = {
        ...stamp,
        contractType: state.records[0].investmentType,
        contractVersion: state.versions.length + 1,
        applicationRevision: input.expectedApplicationRevision,
        beneficiaryRevision: input.expectedBeneficiaryRevision,
        status: 'PREPARATION_DRAFT'
      };
      state.versions.push(entry);
      return json(route, entry);
    }
    function version(row: ContractVersion) {
      const status = contractStatus(row);
      return { ...row, status, supersededBy: status === 'SUPERSEDED' ? row.contractVersion + 1 : null };
    }
    if (relative === '/contracts/history') return json(route, state.versions.map(version));
    const versionPath = /^\/contracts\/(\d+)$/.exec(relative);
    if (versionPath && state.versions[Number(versionPath[1]) - 1])
      return json(route, version(state.versions[Number(versionPath[1]) - 1]));
    return json(route, {}, 404);
  });
  return Object.assign(state, {
    simulator,
    seed: (clientId = 7) =>
      store(
        {
          clientId,
          productId: 41,
          investmentAmount: '10000.00',
          termDays: 90,
          requestedStartDate: '2026-11-19',
          fundingAccountId: 18,
          interestPayoutMode: 'AT_MATURITY',
          capitalizationEnabled: false,
          automaticReinvestment: false,
          requestedReinvestmentCount: 0
        },
        1
      )
  });
}
