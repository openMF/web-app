/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { InvestmentAccessService } from '../investment-access.service';
import { serializeInvestmentJson } from '../investment-json';
import {
  ApplicationInput,
  ApplicationReadiness,
  ApplicationTemplate,
  BeneficiaryAllocation,
  BeneficiaryInput,
  ContractReadiness,
  ContractTemplate,
  Investment,
  InvestmentApplication
} from './investment-contracting.models';
import { InvestmentContractingState } from './investment-contracting.state';
import { InvestmentContractingService } from './investment-contracting.service';

const id = '0b8f8c1e-6a3b-4f61-9d0e-2a4c5b6d7e8f';
const root = '/v1/investment-applications';
const path = root + '/' + id;
const input: ApplicationInput = {
  clientId: 7,
  productId: 41,
  investmentAmount: '10000.01',
  termDays: 90,
  requestedStartDate: '2026-11-19',
  fundingAccountId: 18,
  interestPayoutMode: 'AT_MATURITY',
  capitalizationEnabled: false,
  automaticReinvestment: false,
  requestedReinvestmentCount: 0
};
const application: InvestmentApplication = {
  applicationId: id,
  revision: 1,
  request: input,
  investmentType: 'PROMISSORY_NOTE',
  currencyCode: 'USD',
  applicationStatus: 'DRAFT',
  fundingStatus: 'NOT_STARTED',
  policyRevision: 1,
  createdAtUtc: '2026-11-19T15:00:00Z',
  updatedAtUtc: '2026-11-19T15:00:00Z'
};
const template: ApplicationTemplate = {
  investmentTypes: [
    'PROMISSORY_NOTE',
    'CEDE'
  ],
  interestPayoutModes: ['AT_MATURITY'],
  nativeSubmissionSupported: false,
  approvalSupported: false,
  activationSupported: false
};
const allocation: BeneficiaryAllocation = {
  applicationId: id,
  revision: 0,
  allocationTotal: '0.00',
  allocationStatus: 'MISSING',
  beneficiaries: [],
  internalControlSchemaVerified: false
};
const readiness: ApplicationReadiness = {
  applicationId: id,
  applicationRevision: 1,
  readyForSubmission: false,
  readyForApproval: false,
  readyForActivation: false,
  readyForFunding: false,
  submissionBlockers: [],
  approvalBlockers: [],
  blockers: [
    'INSUFFICIENT_AVAILABLE_FUNDS',
    'BENEFICIARY_SCHEMA_UNVERIFIED'
  ]
};
const contract: ContractReadiness = {
  applicationId: id,
  applicationRevision: 1,
  beneficiaryRevision: 0,
  contractStatus: 'NOT_STARTED',
  contractVersion: null,
  blockers: ['CONTRACT_TEMPLATE_UNAVAILABLE']
};
const contractTemplate: ContractTemplate = {
  contractType: 'PROMISSORY_NOTE',
  approvedTemplateAvailable: false,
  uploadSupported: false,
  signatureVerificationSupported: false,
  blockers: ['CONTRACT_TEMPLATE_UNAVAILABLE']
};
const investment: Investment = {
  applicationId: id,
  clientId: 7,
  productId: 41,
  productName: 'Synthetic note',
  investmentType: 'PROMISSORY_NOTE',
  lifecycle: 'DRAFT',
  applicationStatus: 'DRAFT',
  fundingStatus: 'NOT_STARTED',
  revision: 1,
  currencyCode: 'USD',
  currencyDigits: 2,
  principal: '10000.01',
  termDays: 90,
  requestedStartDate: '2026-11-19',
  mainAccountId: 18,
  mainAccountNo: '000000018',
  createdAtUtc: '2026-11-19T15:00:00Z',
  updatedAtUtc: '2026-11-19T15:00:00Z'
};
const beneficiary: BeneficiaryInput = {
  fullName: 'Synthetic Beneficiary',
  identityType: 'Test ID',
  identityNumber: '00123',
  contact: 'synthetic@example.test',
  relationship: 'Sibling',
  participationPercentage: '50.00'
};

describe('Investment contracting state and BE-04/BE-05 transport', () => {
  let http: HttpTestingController;
  let state: InvestmentContractingState;
  let api: InvestmentContractingService;
  let permissions: Set<string> | null;

  beforeEach(() => {
    permissions = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        InvestmentContractingState,
        {
          provide: InvestmentAccessService,
          useValue: { has: (permission: string) => permissions?.has(permission) ?? true }
        }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(InvestmentContractingService);
  });
  afterEach(() => http.verify());

  function reply(url: string, body: unknown, method = 'GET'): TestRequest {
    const request = http.expectOne({ url, method });
    request.flush(serializeInvestmentJson(body));
    return request;
  }
  function details(
    revision = 1,
    beneficiaries = allocation,
    current = contract,
    checks: Partial<ApplicationReadiness> = {},
    opened: Partial<Investment> = {}
  ): void {
    reply(path + '/investment', { ...investment, revision, ...opened });
    reply(path + '/readiness', { ...readiness, applicationRevision: revision, ...checks });
    reply(path + '/beneficiaries', beneficiaries);
    reply(path + '/contracts', { ...current, applicationRevision: revision });
    reply(path + '/contracts/template', contractTemplate);
  }
  function open(existing = true, loadDetails = true): void {
    state = TestBed.inject(InvestmentContractingState);
    state.reset(7);
    state.open(existing ? id : null, () => {});
    reply(root + '/template', template);
    if (existing) {
      reply(path, application);
      if (loadDetails) details();
    }
  }

  it('shows backend capabilities, funding blockers and application status unchanged', () => {
    open();
    expect(state.application().applicationStatus).toBe('DRAFT');
    expect(state.application().fundingStatus).toBe('NOT_STARTED');
    expect(state.readiness()).toEqual(readiness);
    expect(state.template()).toEqual(template);
    expect(state.contractTemplate()).toEqual(contractTemplate);
  });

  it('rejects a cross-customer response and cancels obsolete requests on customer changes', () => {
    state = TestBed.inject(InvestmentContractingState);
    const apply = jest.fn();
    state.reset(8);
    state.open(id, apply);
    reply(root + '/template', template);
    reply(path, application);
    expect(state.appError()).toBe('Investment.contracting.wrongApplication');
    expect(apply).not.toHaveBeenCalled();
    http.expectNone(path + '/beneficiaries');
    state.reset(7);
    state.open(id, apply);
    const pending = http.expectOne(path);
    const pendingTemplate = http.expectOne(root + '/template');
    state.reset(8);
    expect(pending.cancelled).toBe(true);
    expect(pendingTemplate.cancelled).toBe(true);
    expect(state.allocation()).toBeNull();
    expect(state.appError()).toBe('');
  });

  it.each([
    0,
    408,
    500,
    502,
    503,
    504,
    200
  ])('reconciles uncertain status %s with identical create payload and key', (status) => {
    open(false);
    const accepted = jest.fn();
    state.save(input, accepted);
    state.save(input, accepted);
    const first = http.expectOne({ url: root, method: 'POST' });
    expect(first.request.body).toContain('"investmentAmount":10000.01');
    expect(first.request.body).toMatch(/"requestKey":"fe03-[0-9a-f]+"/);
    if (status === 0) first.error(new ProgressEvent('network error'));
    else if (status === 200) first.flush('unparseable');
    else first.flush('{}', { status, statusText: 'Uncertain outcome' });
    expect(state.issue()).toBe('create');
    expect(accepted).not.toHaveBeenCalled();
    state.save({ ...input, investmentAmount: '200.00' }, accepted);
    http.expectNone(root);
    state.reconcileCreate(accepted);
    const replay = reply(root, application, 'POST');
    expect(replay.request.body).toBe(first.request.body);
    expect(accepted).toHaveBeenCalledWith(application);
  });

  it.each([
    400,
    401,
    403,
    422
  ])('restores interrupted detail reads when an update returns HTTP %s', (status) => {
    open(true, false);
    const interrupted = http.match((request) => request.method === 'GET');
    expect(interrupted).toHaveLength(5);

    state.save(input, jest.fn());
    expect(interrupted.every((request) => request.cancelled)).toBe(true);
    http.expectOne(path + '?expectedRevision=1').flush('{}', { status, statusText: 'Update rejected' });

    expect(state.saving()).toBe(false);
    expect(state.issue()).toBeNull();
    expect(state.error()).toBeTruthy();
    details();
    expect(state.readiness()).toEqual(readiness);
    expect(state.allocation()).toEqual(allocation);
    expect(state.contract()).toEqual(contract);
  });

  it('restores interrupted details when the prerequisite check is forbidden', () => {
    open(true, false);
    const interrupted = http.match((request) => request.method === 'GET');
    state.validate();
    expect(interrupted.every((request) => request.cancelled)).toBe(true);
    http.expectOne({ url: path + '/validate', method: 'POST' }).flush('{}', {
      status: 403,
      statusText: 'Forbidden'
    });
    details();
    expect(state.error()).toBe('Investment.forbidden');
    expect(state.readiness()).toEqual(readiness);
  });

  it('replaces complete inputs with expectedRevision and refreshes readiness', () => {
    open();
    const accept = jest.fn();
    const changed = { ...input, investmentAmount: '200.01' };
    state.save(changed, accept);
    const request = reply(path + '?expectedRevision=1', { ...application, request: changed, revision: 2 }, 'PUT');
    expect(request.request.body).toEqual(serializeInvestmentJson(changed));
    expect(request.request.body).not.toContain('requestKey');
    details(2);
    expect(state.application().revision).toBe(2);
    expect(state.readiness().applicationRevision).toBe(2);
  });

  it('checks the server revision after a conflict and requires explicit review', () => {
    open();
    const accept = jest.fn();
    state.save(input, accept);
    http.expectOne(path + '?expectedRevision=1').flush('{}', { status: 409, statusText: 'Conflict' });
    expect(state.error()).toBe('Investment.contracting.conflict.application');
    state.reconcile();
    reply(path, { ...application, revision: 2 });
    details(2);
    expect(state.latestApplication().revision).toBe(2);
    expect(state.application().revision).toBe(1);
    expect(accept).not.toHaveBeenCalled();
    expect(state.acceptLatest().revision).toBe(2);
  });

  it('adds, updates and retires beneficiaries using the allocation revision', () => {
    open();
    const entry = {
      fullName: beneficiary.fullName,
      relationship: beneficiary.relationship,
      identityType: beneficiary.identityType,
      contact: beneficiary.contact,
      participationPercentage: '50.00',
      beneficiaryId: 'a'
    };
    const active: BeneficiaryAllocation = {
      ...allocation,
      revision: 1,
      beneficiaries: [entry],
      allocationTotal: '50.00',
      allocationStatus: 'INCOMPLETE'
    };
    const success = jest.fn();
    state.saveBeneficiary(beneficiary, undefined, success);
    const add = reply(path + '/beneficiaries?expectedRevision=0', { revision: 1 }, 'POST');
    expect(add.request.body).toContain('"participationPercentage":50.00');
    details(1, active);
    state.saveBeneficiary(beneficiary, 'a', success);
    reply(path + '/beneficiaries/a?expectedRevision=1', { revision: 2 }, 'PUT');
    details(1, { ...active, revision: 2 });
    state.retireBeneficiary('a', 2);
    reply(path + '/beneficiaries/a?expectedRevision=2', { revision: 3 }, 'DELETE');
    details(1, { ...allocation, revision: 3 });
    expect(success).toHaveBeenCalledTimes(2);
    expect(state.allocation().revision).toBe(3);
  });

  it('keeps a beneficiary write locked until refreshed after a conflict or uncertainty', () => {
    open();
    state.saveBeneficiary(beneficiary, undefined, jest.fn());
    http.expectOne(path + '/beneficiaries?expectedRevision=0').flush('{}', { status: 503, statusText: 'Unavailable' });
    expect(state.issue()).toBe('beneficiary');
    state.saveBeneficiary(beneficiary, undefined, jest.fn());
    http.expectNone(path + '/beneficiaries?expectedRevision=0');
    state.reconcile();
    reply(path, application);
    details(1, { ...allocation, revision: 1, allocationTotal: '50.00', allocationStatus: 'INCOMPLETE' });
    expect(state.issue()).toBeNull();
    expect(state.allocation().revision).toBe(1);
  });

  it('rejects a duplicate identity at the field and limits the active count', () => {
    open();
    state.saveBeneficiary(beneficiary, undefined, jest.fn());
    http.expectOne(path + '/beneficiaries?expectedRevision=0').flush(
      JSON.stringify({
        errors: [
          { parameterName: 'identityNumber', defaultUserMessage: 'The identity already appears in this allocation.' }
        ]
      }),
      { status: 400, statusText: 'Bad Request' }
    );
    expect(state.fields()['identityNumber']).toBe('Investment.contracting.duplicateIdentity');
    state.allocation.set({
      ...allocation,
      beneficiaries: Array.from({ length: 50 }, (_, index) => ({
        beneficiaryId: String(index),
        fullName: '',
        relationship: '',
        identityType: '',
        contact: '',
        participationPercentage: '0.01'
      }))
    });
    state.saveBeneficiary(beneficiary, undefined, jest.fn());
    http.expectNone(path + '/beneficiaries?expectedRevision=0');
  });

  it('checks all three current revisions and prepares only metadata for an exact allocation', () => {
    open();
    state.prepareContract();
    http.expectNone({ url: path + '/contracts', method: 'POST' });
    const complete = { ...allocation, allocationTotal: '100.00', allocationStatus: 'COMPLETE' as const, revision: 3 };
    state.allocation.set(complete);
    const current = { ...contract, beneficiaryRevision: 3 };
    state.contract.set(current);
    state.prepareContract();
    reply(path, application);
    reply(path + '/beneficiaries', complete);
    reply(path + '/contracts', current);
    const request = reply(
      path + '/contracts',
      {
        contractVersion: 1,
        applicationRevision: 1,
        beneficiaryRevision: 3,
        status: 'PREPARATION_DRAFT'
      },
      'POST'
    );
    expect(request.request.body).toBe(
      '{"expectedApplicationRevision":1,"expectedBeneficiaryRevision":3,"expectedContractVersion":0}'
    );
    details(1, complete, { ...current, contractVersion: 1, contractStatus: 'PREPARATION_DRAFT' });
    expect(state.contract().contractStatus).toBe('PREPARATION_DRAFT');
    http.expectNone((candidate) => /\/(generate|submit|approve|activate|fund)$/.test(candidate.url));
  });

  it('discovers concurrent contract changes before sending a write', () => {
    open();
    const complete = { ...allocation, allocationTotal: '100.00', allocationStatus: 'COMPLETE' as const };
    state.allocation.set(complete);
    state.prepareContract();
    reply(path, application);
    reply(path + '/beneficiaries', complete);
    reply(path + '/contracts', { ...contract, contractVersion: 1 });
    http.expectNone({ url: path + '/contracts', method: 'POST' });
    expect(state.issue()).toBe('contract');
  });

  it('keeps an unconfirmed preparation unconfirmed until it reads the current contract version', () => {
    open();
    const complete = { ...allocation, allocationTotal: '100.00', allocationStatus: 'COMPLETE' as const };
    state.allocation.set(complete);
    state.prepareContract();
    reply(path, application);
    reply(path + '/beneficiaries', complete);
    reply(path + '/contracts', contract);
    http.expectOne({ url: path + '/contracts', method: 'POST' }).flush('{}', { status: 502, statusText: 'Unknown' });
    expect(state.issue()).toBe('contract');
    state.reconcile();
    reply(path, application);
    details(1, complete, { ...contract, contractVersion: 1, contractStatus: 'PREPARATION_DRAFT' });
    expect(state.contract().contractStatus).toBe('PREPARATION_DRAFT');
    expect(state.message()).toBe('Investment.contracting.reconciled');
  });

  it('uses POST validate deliberately and exposes cursor-based read-only history', () => {
    open();
    state.validate();
    reply(path + '/validate', readiness, 'POST');
    details();
    expect(state.message()).toBe('Investment.contracting.checked');
    api.getApplicationAudit(id, 25).subscribe();
    reply(path + '/audit?after=25&limit=20', []);
    api.getBeneficiaryHistory(id, 4).subscribe();
    reply(path + '/beneficiaries/history?after=4&limit=20', []);
    api.getBeneficiaryRevision(id, 3).subscribe();
    reply(path + '/beneficiaries/history/3', allocation);
    api.getContractHistory(id, 1).subscribe();
    reply(path + '/contracts/history?after=1&limit=20', []);
    api.getContractVersion(id, 1).subscribe((version) => expect(version.status).toBe('SUPERSEDED'));
    reply(path + '/contracts/1', { status: 'SUPERSEDED', supersededBy: 2 });
  });

  it('does not issue restricted reads or writes with application-read permission alone', () => {
    permissions = new Set(['READ_INVESTMENT_APPLICATION']);
    state = TestBed.inject(InvestmentContractingState);
    state.reset(7);
    state.open(id, () => {});
    reply(root + '/template', template);
    reply(path, application);
    reply(path + '/investment', investment);
    reply(path + '/readiness', readiness);
    state.prepareContract();
    state.saveBeneficiary(beneficiary, undefined, jest.fn());
    state.validate();
    state.save(input, jest.fn());
    http.expectNone((request) => request.method !== 'GET' || /beneficiaries|contracts/.test(request.url));
  });

  it('handles backend unavailability and uses the local forbidden message for a rejected write', () => {
    state = TestBed.inject(InvestmentContractingState);
    state.reset(7);
    state.open(null, () => {});
    http.expectOne(root + '/template').flush('{}', { status: 503, statusText: 'Unavailable' });
    expect(state.templateError()).toBe('Investment.unavailable');
    state.open(null, () => {});
    reply(root + '/template', template);
    state.save(input, jest.fn());
    http.expectOne(root).flush('{}', { status: 403, statusText: 'Forbidden' });
    expect(state.error()).toBe('Investment.forbidden');
    expect(state.issue()).toBeNull();
  });

  describe('submission, authorization and return', () => {
    const revisionBody = '{"expectedRevision":1';
    const ready: Partial<ApplicationReadiness> = { readyForSubmission: true, readyForApproval: true };
    const pending: InvestmentApplication = { ...application, applicationStatus: 'PENDING_AUTHORIZATION' };
    const active: InvestmentApplication = {
      ...application,
      applicationStatus: 'ACTIVE',
      fundingStatus: 'FUNDED',
      nativeFixedDepositAccountId: 91
    };
    const document = {
      documentId: 5,
      name: 'signed.pdf',
      linkedBy: 3,
      linkedAtUtc: '2026-11-19T15:00:00Z'
    };

    function openAs(current: InvestmentApplication, checks: Partial<ApplicationReadiness> = ready): void {
      state = TestBed.inject(InvestmentContractingState);
      state.reset(7);
      state.open(id, () => {});
      reply(root + '/template', template);
      reply(path, current);
      details(1, allocation, contract, checks, { applicationStatus: current.applicationStatus });
    }
    function refuse(action: string, status: number, body: object): void {
      http
        .expectOne({ url: path + '/' + action, method: 'POST' })
        .flush(JSON.stringify(body), { status, statusText: 'Refused' });
    }

    it('submits the reviewed revision once and reports success after reading the application back', () => {
      openAs(application);
      state.submit();
      state.submit();
      const write = http.expectOne({ url: path + '/submit', method: 'POST' });
      expect(write.request.body).toBe(revisionBody + '}');
      write.flush(serializeInvestmentJson({ ...investment, applicationStatus: 'PENDING_AUTHORIZATION' }));
      expect(state.message()).toBe('');
      expect(state.editable()).toBe(true);
      reply(path, pending);
      expect(state.message()).toBe('Investment.contracting.submitted');
      expect(state.editable()).toBe(false);
      details(1, allocation, contract, {}, { applicationStatus: 'PENDING_AUTHORIZATION' });
    });

    it('sends nothing while the backend still reports blockers', () => {
      openAs(application, { readyForSubmission: false, submissionBlockers: ['BENEFICIARIES_REQUIRED'] });
      state.submit();
      state.approve({});
      http.expectNone({ method: 'POST' });
    });

    it('does not confirm a submission that the backend did not record', () => {
      openAs(application);
      state.submit();
      reply(path + '/submit', investment, 'POST');
      reply(path, application);
      expect(state.message()).toBe('');
      expect(state.issue()).toBe('submission');
      expect(state.error()).toBe('Investment.contracting.uncertain');
    });

    it('shows which prerequisites refused the authorization and reads the state again', () => {
      openAs(pending);
      state.approve({ contractSignatureConfirmed: true, note: 'Checked' });
      const write = http.expectOne({ url: path + '/approve', method: 'POST' });
      expect(write.request.body).toBe(revisionBody + ',"contractSignatureConfirmed":true,"note":"Checked"}');
      write.flush('{"code":"APPROVAL_BLOCKED","blockers":["INSUFFICIENT_AVAILABLE_FUNDS"]}', {
        status: 409,
        statusText: 'Conflict'
      });
      expect(state.refusal()).toEqual(['INSUFFICIENT_AVAILABLE_FUNDS']);
      expect(state.error()).toBe('Investment.contracting.refused.authorization');
      expect(state.issue()).toBeNull();
      expect(state.application()).toEqual(pending);
      details(1, allocation, contract, { readyForApproval: false }, { applicationStatus: 'PENDING_AUTHORIZATION' });
    });

    it('drops an earlier refusal only once the latest status was read completely', () => {
      openAs(pending);
      state.approve({});
      refuse('approve', 409, { code: 'APPROVAL_BLOCKED', blockers: ['INSUFFICIENT_AVAILABLE_FUNDS'] });
      details(1, allocation, contract, { readyForApproval: false }, { applicationStatus: 'PENDING_AUTHORIZATION' });

      state.checkLatest();
      http.expectOne({ url: path, method: 'GET' }).flush('{}', { status: 503, statusText: 'Unavailable' });
      expect(state.refusal()).toEqual(['INSUFFICIENT_AVAILABLE_FUNDS']);

      state.checkLatest();
      reply(path, pending);
      details(1, allocation, contract, ready, { applicationStatus: 'PENDING_AUTHORIZATION' });
      expect(state.refusal()).toEqual([]);
      expect(state.error()).toBe('');
    });

    it.each([
      { action: 'submit', section: 'submission', from: application, run: () => state.submit() },
      { action: 'approve', section: 'authorization', from: pending, run: () => state.approve({}) },
      { action: 'return', section: 'return', from: pending, run: () => state.sendBack('Wrong amount') }
    ])('keeps $action unconfirmed when only reading it back was refused', ({ action, section, from, run }) => {
      for (const status of [
        400,
        401,
        403,
        404
      ]) {
        openAs(from);
        run();
        reply(path + '/' + action, investment, 'POST');
        http.expectOne({ url: path, method: 'GET' }).flush('{}', { status, statusText: 'Refused' });
        expect(state.issue()).toBe(section);
        expect(state.error()).toBe('Investment.contracting.uncertain');
        expect(state.message()).toBe('');
        run();
        http.expectNone({ method: 'POST' });
      }
    });

    it.each([
      {
        name: 'a lost race for the balance',
        body: {
          userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
          errors: [
            {
              userMessageGlobalisationCode: 'error.msg.savingsaccount.transaction.insufficient.account.balance'
            }
          ]
        },
        message: 'Investment.contracting.blockers.INSUFFICIENT_AVAILABLE_FUNDS'
      },
      {
        name: 'a missing native permission',
        body: { userMessageGlobalisationCode: 'error.msg.not.authorized' },
        message: 'Investment.contracting.openingForbidden'
      }
    ])('explains $name', ({ body, message }) => {
      openAs(pending);
      state.approve({});
      refuse('approve', 403, body);
      expect(state.error()).toBe(message);
      expect(state.issue()).toBeNull();
    });

    it('never repeats an authorization whose outcome is unknown and shows the opened investment instead', () => {
      openAs(pending);
      state.approve({});
      refuse('approve', 502, {});
      expect(state.issue()).toBe('authorization');
      expect(state.error()).toBe('Investment.contracting.uncertain');
      state.approve({});
      http.expectNone({ url: path + '/approve', method: 'POST' });

      state.reconcile();
      reply(path, active);
      details(1, allocation, contract, {}, { applicationStatus: 'ACTIVE', nativeAccountId: 91 });
      expect(state.issue()).toBeNull();
      expect(state.application()).toEqual(active);
      expect(state.latestApplication()).toBeNull();
      expect(state.investment()?.nativeAccountId).toBe(91);
      expect(state.message()).toBe('Investment.contracting.reconciled');
    });

    it('returns only a submitted application and makes it editable again', () => {
      openAs(application);
      state.sendBack('Wrong amount');
      http.expectNone({ method: 'POST' });

      openAs(pending);
      state.sendBack('Wrong amount');
      const write = reply(path + '/return', investment, 'POST');
      expect(write.request.body).toBe(revisionBody + ',"reason":"Wrong amount"}');
      reply(path, application);
      expect(state.editable()).toBe(true);
      expect(state.message()).toBe('Investment.contracting.returned');
      details();
    });

    it('locks terms, beneficiaries and the contract of a submitted application', () => {
      openAs(pending);
      state.save(input, jest.fn());
      state.saveBeneficiary(beneficiary, undefined, jest.fn());
      state.prepareContract();
      state.validate();
      state.contract.set({ ...contract, contractStatus: 'PREPARATION_DRAFT', contractVersion: 1 });
      state.linkDocument(5);
      http.expectNone((request) => request.method !== 'GET');
    });

    it('links the signed document to the prepared contract version and verifies the answer', () => {
      openAs(application);
      state.linkDocument(5);
      http.expectNone({ method: 'POST' });
      const prepared: ContractReadiness = { ...contract, contractStatus: 'PREPARATION_DRAFT', contractVersion: 2 };
      state.contract.set(prepared);
      state.linkDocument(5);
      const write = reply(path + '/contracts/2/document', { ...prepared, signedDocument: document }, 'POST');
      expect(write.request.body).toBe('{"documentId":5}');
      expect(state.message()).toBe('Investment.contracting.documentLinked');
      details(1, allocation, { ...prepared, signedDocument: document });
      expect(state.contract()?.signedDocument).toEqual(document);
    });

    it('needs the matching permission for every transition', () => {
      permissions = new Set(['READ_INVESTMENT_APPLICATION']);
      state = TestBed.inject(InvestmentContractingState);
      state.reset(7);
      state.open(id, () => {});
      reply(root + '/template', template);
      reply(path, pending);
      reply(path + '/investment', investment);
      reply(path + '/readiness', { ...readiness, ...ready });
      state.submit();
      state.approve({});
      state.sendBack('Reason');
      http.expectNone({ method: 'POST' });
    });
  });
});
