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
  Investment,
  InvestmentApplication,
  InvestmentBeneficiary,
  SignedDocument
} from '../../src/app/products/investment-products/investment-contracting/investment-contracting.models';
import {
  formatPercentage,
  percentageUnits
} from '../../src/app/products/investment-products/investment-contracting/investment-contracting-validation';
import { SimulationRequest } from '../../src/app/products/investment-products/investment-simulator/investment-simulator.models';
import { simulationResultFixture } from '../../src/app/products/investment-products/investment-simulator/investment-simulator.fixtures';
import { listInvestments } from './investment-listing';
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
    insufficientFunds: false,
    /** Whether the signed-in user prepared the application and therefore may not authorize it. */
    preparer: true,
    /** Further prerequisites the backend reports for the submission. */
    extraBlockers: [] as string[],
    /** Commit the authorization but answer with an error, like a lost response. */
    loseApproval: false,
    documents: [] as { id: number; name: string }[],
    signed: new Map<number, SignedDocument>(),
    records: [] as InvestmentApplication[],
    payees: [] as InvestmentBeneficiary[],
    beneficiaryHistory: [] as ReturnType<typeof beneficiaryAudit>[],
    snapshots: new Map<number, ReturnType<typeof allocation>>(),
    versions: [] as ContractVersion[],
    appAudit: [] as { id: number; event: string; applicationRevision: number; status: string; detail: object | null }[],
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
      ...(!current
        ? ['CONTRACT_REQUIRED']
        : contractStatus(current) === 'STALE'
          ? ['CONTRACT_STALE']
          : state.signed.has(current.contractVersion)
            ? []
            : ['CONTRACT_DOCUMENT_REQUIRED'])
    ];
  }
  function readiness() {
    const draft = state.records[0].applicationStatus === 'DRAFT';
    const submission = [
      ...state.extraBlockers,
      ...contractBlockers()
    ];
    const approval = [
      ...submission,
      ...(state.insufficientFunds ? ['INSUFFICIENT_AVAILABLE_FUNDS'] : []),
      ...(draft ? ['SUBMISSION_REQUIRED'] : []),
      ...(state.preparer ? ['INDEPENDENT_AUTHORIZER_REQUIRED'] : [])
    ];
    return {
      applicationId: appId,
      applicationRevision: state.records[0].revision,
      readyForSubmission: draft && !submission.length,
      readyForApproval: !draft && !approval.length,
      readyForActivation: false,
      readyForFunding: false,
      submissionBlockers: submission,
      approvalBlockers: approval,
      blockers: [
        ...approval,
        'NATIVE_ACCOUNT_MISSING',
        'NATIVE_APPROVAL_REQUIRED'
      ],
      requiredConfirmations: [
        'CUSTOMER_COMPLIANCE',
        'BENEFICIARY_REVIEW',
        'CONTRACT_SIGNATURE'
      ]
    };
  }
  function investment(): Investment {
    const { request, applicationStatus, ...record } = state.records[0];
    const opened = applicationStatus === 'ACTIVE';
    return {
      applicationId: record.applicationId,
      clientId: request.clientId,
      productId: request.productId,
      productName: request.productId === 42 ? 'Synthetic CEDE' : 'Synthetic Investment',
      investmentType: record.investmentType,
      lifecycle: applicationStatus,
      applicationStatus,
      fundingStatus: record.fundingStatus,
      revision: record.revision,
      currencyCode: record.currencyCode,
      currencyDigits: 2,
      principal: request.investmentAmount,
      annualRatePercent: '7.125',
      termDays: request.termDays,
      requestedStartDate: request.requestedStartDate,
      openingDate: opened ? '2026-11-19' : null,
      maturityDate: opened ? '2027-02-17' : null,
      mainAccountId: request.fundingAccountId,
      mainAccountNo: '000000018',
      nativeAccountId: opened ? 55 : null,
      nativeAccountNo: opened ? '000000055' : null,
      nativeAccountStatus: opened ? 'ACTIVE' : null,
      fundingTransferId: opened ? 77 : null,
      createdAtUtc: record.createdAtUtc,
      updatedAtUtc: record.updatedAtUtc
    };
  }
  function audit(event: string, detail: object | null = null) {
    state.appAudit.push({
      ...stamp,
      id: state.appAudit.length + 1,
      event,
      applicationRevision: state.records[0].revision,
      status: state.records[0].applicationStatus,
      detail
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

  await page.route('**/clients/7/documents**', async (route) => {
    if (route.request().method() === 'POST') {
      state.documents.push({ id: 31 + state.documents.length, name: 'signed-contract.pdf' });
      return json(route, { resourceId: state.documents.at(-1)!.id });
    }
    return json(route, state.documents);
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
            nativeSubmissionSupported: true,
            approvalSupported: true,
            activationSupported: true
          });
    if (path === root && method === 'GET')
      return json(route, listInvestments(state.records.length ? [investment()] : [], url));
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
      if (method === 'PUT' && Number(expectedRevision) === revision && state.records[0].applicationStatus === 'DRAFT')
        return json(route, store(parseInvestmentJson<ApplicationInput>(body), revision + 1));
      return json(route, {}, 409);
    }
    if (relative === '/investment') return json(route, investment());
    if ([
        '/submit',
        '/approve',
        '/return'
      ].includes(relative)) {
      const record = state.records[0];
      const input = JSON.parse(body) as { expectedRevision: number; reason?: string } & Record<string, unknown>;
      if (input.expectedRevision !== record.revision)
        return json(route, { code: 'APPLICATION_REVISION_CONFLICT' }, 409);
      const checks = readiness();
      if (relative === '/submit') {
        if (!checks.readyForSubmission)
          return json(route, { code: 'SUBMISSION_BLOCKED', blockers: checks.submissionBlockers }, 409);
        record.applicationStatus = 'PENDING_AUTHORIZATION';
        audit('APPLICATION_SUBMITTED');
      } else if (record.applicationStatus !== 'PENDING_AUTHORIZATION') {
        return json(route, { code: 'APPLICATION_NOT_SUBMITTED' }, 409);
      } else if (relative === '/return') {
        record.applicationStatus = 'DRAFT';
        audit(state.preparer ? 'APPLICATION_RECALLED' : 'APPLICATION_RETURNED', { reason: input.reason });
      } else {
        if (!checks.readyForApproval)
          return json(route, { code: 'APPROVAL_BLOCKED', blockers: checks.approvalBlockers }, 409);
        if (!input['customerComplianceConfirmed'] || !input['beneficiaryReviewConfirmed'])
          return json(route, { errors: [{ parameterName: 'customerComplianceConfirmed' }] }, 400);
        Object.assign(record, {
          applicationStatus: 'ACTIVE',
          fundingStatus: 'FUNDED',
          nativeFixedDepositAccountId: 55,
          nativeAccountStatus: 'ACTIVE'
        });
        audit('APPLICATION_AUTHORIZED', { note: input['note'] ?? null });
        if (state.loseApproval) {
          state.loseApproval = false;
          return json(route, {}, 502);
        }
      }
      return json(route, investment());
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
    function contractReadiness() {
      const latest = state.versions.at(-1);
      return {
        applicationId: appId,
        applicationRevision: state.records[0].revision,
        beneficiaryRevision: state.beneficiaryHistory.length,
        contractStatus: latest ? contractStatus(latest) : 'NOT_STARTED',
        contractVersion: latest?.contractVersion ?? null,
        signedDocument: latest ? (state.signed.get(latest.contractVersion) ?? null) : null,
        blockers: contractBlockers()
      };
    }
    const linking = /^\/contracts\/(\d+)\/document$/.exec(relative);
    if (linking && method === 'POST') {
      const { documentId } = JSON.parse(body) as { documentId: number };
      const file = state.documents.find((entry) => entry.id === documentId);
      const target = Number(linking[1]);
      if (!file) return json(route, { errors: [{ parameterName: 'documentId' }] }, 400);
      if (target !== state.versions.length || contractStatus(state.versions[target - 1]) !== 'PREPARATION_DRAFT')
        return json(route, {}, 409);
      state.signed.set(target, {
        documentId,
        name: file.name,
        linkedBy: stamp.actorId,
        linkedAtUtc: stamp.recordedAtUtc
      });
      audit('CONTRACT_DOCUMENT_LINKED');
      return json(route, contractReadiness());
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
      if (method === 'GET') return json(route, contractReadiness());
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
    /** A draft whose beneficiaries, contract record and signed document are complete. */
    complete: () => {
      state.payees = [
        {
          beneficiaryId: 'synthetic-1',
          fullName: 'Synthetic Beneficiary',
          relationship: 'Sibling',
          identityType: 'Synthetic ID',
          contact: 'synthetic@example.test',
          participationPercentage: '100.00'
        }
      ];
      state.beneficiaryHistory.push(beneficiaryAudit('BENEFICIARY_ADDED', 'synthetic-1', 0));
      state.versions.push({
        ...stamp,
        contractType: state.records[0].investmentType,
        contractVersion: 1,
        applicationRevision: 1,
        beneficiaryRevision: 1,
        status: 'PREPARATION_DRAFT'
      });
      state.documents.push({ id: 31, name: 'signed-contract.pdf' });
      state.signed.set(1, {
        documentId: 31,
        name: 'signed-contract.pdf',
        linkedBy: stamp.actorId,
        linkedAtUtc: stamp.recordedAtUtc
      });
    },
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
