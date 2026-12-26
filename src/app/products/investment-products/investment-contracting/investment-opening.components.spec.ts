/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Signal, WritableSignal, computed, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { Observable, Subject, of, throwError } from 'rxjs';
import { servicingId, servicingInvestment } from '../investment-management/investment-management.fixtures';
import { InvestmentAuthorizationComponent } from './investment-authorization.component';
import { InvestmentContractingBlockersComponent } from './investment-contracting-blockers.component';
import {
  ApplicationReadiness,
  ContractReadiness,
  Investment,
  InvestmentApplication
} from './investment-contracting.models';
import { InvestmentContractingService } from './investment-contracting.service';
import { InvestmentContractingState } from './investment-contracting.state';
import { InvestmentOpenedComponent } from './investment-opened.component';
import { InvestmentSignedDocumentComponent } from './investment-signed-document.component';
import { InvestmentUnfinishedComponent } from './investment-unfinished.component';

const application: InvestmentApplication = {
  applicationId: servicingId,
  revision: 3,
  request: {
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
  },
  investmentType: 'PROMISSORY_NOTE',
  currencyCode: 'MXN',
  applicationStatus: 'DRAFT',
  fundingStatus: 'NOT_STARTED',
  policyRevision: 1,
  createdAtUtc: '2026-11-19T15:00:00Z',
  updatedAtUtc: '2026-11-19T15:00:00Z'
};
const checks: ApplicationReadiness = {
  applicationId: servicingId,
  applicationRevision: 3,
  readyForSubmission: true,
  readyForApproval: true,
  readyForActivation: false,
  readyForFunding: false,
  submissionBlockers: [],
  approvalBlockers: [],
  blockers: [],
  requiredConfirmations: [
    'CUSTOMER_COMPLIANCE',
    'BENEFICIARY_REVIEW',
    'CONTRACT_SIGNATURE'
  ]
};
const contract: ContractReadiness = {
  applicationId: servicingId,
  applicationRevision: 3,
  beneficiaryRevision: 1,
  contractStatus: 'PREPARATION_DRAFT',
  contractVersion: 1,
  signedDocument: null,
  blockers: []
};

describe('Investment opening components', () => {
  let denied: Set<string>;
  let workflow: {
    has: (permission: string) => boolean;
    inScope: <T>(source: Observable<T>) => Observable<T>;
    canSubmit: boolean;
    canApprove: boolean;
    canPrepare: boolean;
    application: WritableSignal<InvestmentApplication | null>;
    investment: WritableSignal<Investment | null>;
    readiness: WritableSignal<ApplicationReadiness | null>;
    contract: WritableSignal<ContractReadiness | null>;
    editable: Signal<boolean>;
    submit: jest.Mock;
    approve: jest.Mock;
    sendBack: jest.Mock;
    linkDocument: jest.Mock;
  };
  let api: Record<string, jest.Mock>;
  let dialog: { open: jest.Mock };
  let answer: Subject<unknown>;

  function start<T>(type: new (...args: never[]) => T, inputs: Record<string, unknown> = {}): ComponentFixture<T> {
    const fixture = TestBed.createComponent(type);
    for (const [
      name,
      value
    ] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  }
  const element = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
  const text = (fixture: ComponentFixture<unknown>) => element(fixture).textContent!.replace(/\s+/g, ' ');
  const button = (fixture: ComponentFixture<unknown>, label: string) =>
    Array.from(element(fixture).querySelectorAll('button')).find((entry) => entry.textContent!.trim() === label);
  const hrefs = (fixture: ComponentFixture<unknown>) =>
    Array.from(element(fixture).querySelectorAll('a')).map((entry) => entry.getAttribute('href'));
  function decide(confirm: boolean) {
    answer.next(confirm ? { confirm } : undefined);
    answer.complete();
  }

  beforeEach(() => {
    denied = new Set();
    answer = new Subject();
    dialog = { open: jest.fn(() => ({ afterClosed: () => answer })) };
    const current = signal<InvestmentApplication | null>(application);
    workflow = {
      has: (permission) => !denied.has(permission),
      inScope: (source) => source,
      canSubmit: true,
      canApprove: true,
      canPrepare: true,
      application: current,
      investment: signal<Investment | null>({ ...servicingInvestment, mainAccountNo: '000000018' }),
      readiness: signal<ApplicationReadiness | null>(checks),
      contract: signal<ContractReadiness | null>(contract),
      editable: computed(() => current()?.applicationStatus === 'DRAFT'),
      submit: jest.fn(),
      approve: jest.fn(),
      sendBack: jest.fn(),
      linkDocument: jest.fn()
    };
    api = {
      getCustomerDocuments: jest.fn(() => of([{ id: 5, name: 'Signed contract' }])),
      uploadCustomerDocument: jest.fn(() => of({ resourceId: 6 })),
      downloadCustomerDocument: jest.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
      list: jest.fn()
    };
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        provideRouter([]),
        { provide: InvestmentContractingState, useValue: workflow },
        { provide: InvestmentContractingService, useValue: api },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', JSON.parse(readFileSync('src/assets/translations/en-US.json', 'utf8')));
    translate.use('en-US');
  });

  describe('submission and authorization', () => {
    const pending = () => workflow.application.set({ ...application, applicationStatus: 'PENDING_AUTHORIZATION' });
    const attest = (fixture: ComponentFixture<unknown>) => {
      element(fixture)
        .querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
        .forEach((box) => box.click());
      fixture.detectChanges();
    };

    it('submits a ready draft only after the confirmation', () => {
      const fixture = start(InvestmentAuthorizationComponent);
      button(fixture, 'Submit for Authorization')!.click();
      expect(dialog.open.mock.calls[0][1].data.dialogContext).toBe(
        'Submit this investment of 10000.01 MXN for authorization'
      );
      expect(workflow.submit).not.toHaveBeenCalled();
      decide(true);
      expect(workflow.submit).toHaveBeenCalledTimes(1);
    });

    it('does nothing when the confirmation is dismissed', () => {
      const fixture = start(InvestmentAuthorizationComponent);
      button(fixture, 'Submit for Authorization')!.click();
      decide(false);
      expect(workflow.submit).not.toHaveBeenCalled();
    });

    it('lists what blocks the submission instead of offering it', () => {
      workflow.readiness.set({ ...checks, readyForSubmission: false, submissionBlockers: ['BENEFICIARIES_REQUIRED'] });
      const fixture = start(InvestmentAuthorizationComponent);
      const goTo = jest.fn();
      fixture.componentInstance.goTo.subscribe(goTo);
      expect(button(fixture, 'Submit for Authorization')).toBeUndefined();
      button(fixture, 'Go to Beneficiary Registration')!.click();
      expect(goTo).toHaveBeenCalledWith(2);
    });

    it('announces what the authorization will need without blocking the submission', () => {
      workflow.readiness.set({
        ...checks,
        readyForApproval: false,
        approvalBlockers: [
          'INSUFFICIENT_AVAILABLE_FUNDS',
          'SUBMISSION_REQUIRED',
          'INDEPENDENT_AUTHORIZER_REQUIRED'
        ]
      });
      const fixture = start(InvestmentAuthorizationComponent);
      expect(button(fixture, 'Submit for Authorization')!.disabled).toBe(false);
      expect(text(fixture)).toContain('These requirements must be met when the investment is authorized.');
      expect(element(fixture).querySelectorAll('li')).toHaveLength(1);
      expect(button(fixture, 'Go to Main Account & Funding')).toBeDefined();
    });

    it('explains a missing submission permission', () => {
      workflow.canSubmit = false;
      const fixture = start(InvestmentAuthorizationComponent);
      expect(button(fixture, 'Submit for Authorization')).toBeUndefined();
      expect(text(fixture)).toContain('You do not have permission to submit investment applications.');
    });

    it('authorizes only with every review the backend asked for, and sends exactly those', () => {
      pending();
      workflow.readiness.set({
        ...checks,
        requiredConfirmations: [
          'CUSTOMER_COMPLIANCE',
          'CONTRACT_SIGNATURE'
        ]
      });
      const fixture = start(InvestmentAuthorizationComponent);
      const authorize = button(fixture, 'Authorize and Open Investment')!;
      expect(element(fixture).querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
      expect(authorize.disabled).toBe(true);
      fixture.componentInstance.authorize();
      expect(dialog.open).not.toHaveBeenCalled();

      attest(fixture);
      fixture.componentInstance.form.controls.note.setValue('  Checked in person ');
      expect(authorize.disabled).toBe(false);
      authorize.click();
      expect(dialog.open.mock.calls[0][1].data.dialogContext).toBe(
        'Open this investment and debit 10000.01 MXN from Main Account 000000018'
      );
      decide(true);
      expect(workflow.approve).toHaveBeenCalledWith({
        customerComplianceConfirmed: true,
        contractSignatureConfirmed: true,
        note: 'Checked in person'
      });
    });

    it('drops the reviews when the readiness they were given for changes', () => {
      pending();
      const fixture = start(InvestmentAuthorizationComponent);
      attest(fixture);
      expect(fixture.componentInstance.confirmed()).toBe(true);
      workflow.readiness.set({ ...checks });
      fixture.detectChanges();
      expect(fixture.componentInstance.confirmed()).toBe(false);
    });

    it('lets the preparer recall but never authorize the application', () => {
      pending();
      workflow.readiness.set({
        ...checks,
        readyForApproval: false,
        approvalBlockers: ['INDEPENDENT_AUTHORIZER_REQUIRED']
      });
      const fixture = start(InvestmentAuthorizationComponent);
      expect(button(fixture, 'Authorize and Open Investment')).toBeUndefined();
      expect(text(fixture)).toContain('another user must authorize it');
      const recall = button(fixture, 'Recall for Changes')!;
      expect(recall.disabled).toBe(true);
      fixture.componentInstance.returnForm.controls.reason.setValue('   ');
      fixture.componentInstance.sendBack();
      expect(workflow.sendBack).not.toHaveBeenCalled();
      fixture.componentInstance.returnForm.controls.reason.setValue(' Wrong amount ');
      fixture.detectChanges();
      recall.click();
      expect(workflow.sendBack).toHaveBeenCalledWith('Wrong amount');
    });

    it('shows a user without authorization rights only the pending state', () => {
      pending();
      workflow.canApprove = false;
      const fixture = start(InvestmentAuthorizationComponent);
      expect(text(fixture)).toContain('You do not have permission to authorize investment applications.');
      expect(element(fixture).querySelectorAll('button')).toHaveLength(0);
    });
  });

  describe('blockers', () => {
    it('names every reason once and links only to screens the user may open', () => {
      denied.add('READ_FINANCIALACTIVITYACCOUNT');
      const fixture = start(InvestmentContractingBlockersComponent, {
        current: 'contract',
        blockers: [
          'NATIVE_RATE_INTEGRATION_UNAVAILABLE',
          'PRODUCT_POLICY_NOT_APPROVED',
          'FUNDING_CLEARING_ACCOUNT_MISSING',
          'CUSTOMER_INACTIVE',
          'CONTRACT_REQUIRED'
        ]
      });
      expect(hrefs(fixture)).toEqual([
        '/products/investment-products/41/rates',
        '/clients/7/general'
      ]);
      expect(text(fixture)).toContain('The liability transfer account is missing');
      // The list is shown in the contract step, so it does not offer to go there.
      expect(element(fixture).querySelectorAll('button')).toHaveLength(0);
    });

    it('mentions reasons it does not know instead of hiding them', () => {
      const fixture = start(InvestmentContractingBlockersComponent, { blockers: ['SOMETHING_NEW'] });
      expect(element(fixture).querySelector('.notice p')?.textContent?.trim()).toBeTruthy();
    });

    it('renders nothing without blockers', () => {
      expect(text(start(InvestmentContractingBlockersComponent, { blockers: [] })).trim()).toBe('');
    });
  });

  describe('signed contract', () => {
    it('links the document the user selects from the native customer documents', () => {
      const fixture = start(InvestmentSignedDocumentComponent);
      expect(api.getCustomerDocuments).toHaveBeenCalledWith(7);
      expect(text(fixture)).toContain('The signed contract must be linked');
      expect(button(fixture, 'Link Document')!.disabled).toBe(true);
      expect(workflow.linkDocument).not.toHaveBeenCalled();
      fixture.componentInstance.selected.setValue(5);
      fixture.detectChanges();
      button(fixture, 'Link Document')!.click();
      expect(workflow.linkDocument).toHaveBeenCalledWith(5);
    });

    it('uploads through the native customer documents and leaves the linking to the user', () => {
      const fixture = start(InvestmentSignedDocumentComponent);
      api['getCustomerDocuments'].mockReturnValue(of([{ id: 6, name: 'contract.pdf' }]));
      button(fixture, 'Upload Document')!.click();
      const file = new File(['synthetic'], 'contract.pdf');
      answer.next({ file, fileName: 'contract.pdf' });
      fixture.detectChanges();
      expect(api['uploadCustomerDocument']).toHaveBeenCalledWith(7, file, 'contract.pdf');
      expect(fixture.componentInstance.selected.value).toBe(6);
      expect(workflow.linkDocument).not.toHaveBeenCalled();
    });

    it('stays busy until the uploaded document is listed', () => {
      const fixture = start(InvestmentSignedDocumentComponent);
      const uploaded = new Subject<{ resourceId: number }>();
      const listed = new Subject<{ id: number; name: string }[]>();
      api['uploadCustomerDocument'].mockReturnValue(uploaded);
      api['getCustomerDocuments'].mockReturnValue(listed);
      button(fixture, 'Upload Document')!.click();
      answer.next({ file: new File(['x'], 'x.pdf'), fileName: 'x.pdf' });
      expect(fixture.componentInstance.busy()).toBe(true);
      uploaded.next({ resourceId: 6 });
      uploaded.complete();
      expect(fixture.componentInstance.busy()).toBe(true);
      listed.next([{ id: 6, name: 'x.pdf' }]);
      listed.complete();
      expect(fixture.componentInstance.busy()).toBe(false);
      expect(fixture.componentInstance.selected.value).toBe(6);
    });

    it('reports a failed upload', () => {
      const fixture = start(InvestmentSignedDocumentComponent);
      api['uploadCustomerDocument'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
      button(fixture, 'Upload Document')!.click();
      answer.next({ file: new File(['x'], 'x.pdf'), fileName: 'x.pdf' });
      fixture.detectChanges();
      expect(fixture.componentInstance.error()).toBe('Investment.forbidden');
      expect(fixture.componentInstance.busy()).toBe(false);
    });

    it('needs the native document permission', () => {
      denied.add('READ_DOCUMENT');
      const fixture = start(InvestmentSignedDocumentComponent);
      expect(api['getCustomerDocuments']).not.toHaveBeenCalled();
      expect(text(fixture)).toContain("You do not have permission to view the customer's documents.");
      expect(element(fixture).querySelectorAll('button')).toHaveLength(0);
    });

    it('shows who linked the document and offers only the download after submission', () => {
      workflow.application.set({ ...application, applicationStatus: 'PENDING_AUTHORIZATION' });
      workflow.contract.set({
        ...contract,
        signedDocument: { documentId: 5, name: 'Signed contract', linkedBy: 3, linkedAtUtc: '2026-11-19T15:00:00Z' }
      });
      const fixture = start(InvestmentSignedDocumentComponent);
      expect(text(fixture)).toContain('Signed contract · linked by user 3');
      expect(button(fixture, 'Link Document')).toBeUndefined();
      expect(button(fixture, 'Upload Document')).toBeUndefined();
      button(fixture, 'Download')!.click();
      expect(api['downloadCustomerDocument']).toHaveBeenCalledWith(7, 5);
      expect(fixture.componentInstance.error()).toBe('Investment.notFound');
    });
  });

  it('shows the references, terms and funding of an opened investment', () => {
    const fixture = start(InvestmentOpenedComponent, { investment: servicingInvestment });
    for (const fact of [
      servicingId,
      '000000055',
      '10,000.015 USD',
      '7.125 %',
      'Debited from Main Account 000000018 (transfer 77)',
      '2026-11-19',
      '2027-02-17',
      'Active'
    ]) expect(text(fixture)).toContain(fact);
    expect(hrefs(fixture)).toEqual([
      '/clients/7/investments/' + servicingId,
      '/clients/7/investments'
    ]);
  });

  describe('unfinished applications', () => {
    const draft: Investment = { ...servicingInvestment, lifecycle: 'DRAFT', applicationStatus: 'DRAFT' };

    it('offers the drafts and submitted applications the backend lists', () => {
      api['list'].mockReturnValue(of({ totalFilteredRecords: 6, pageItems: [draft] }));
      const fixture = start(InvestmentUnfinishedComponent, { clientId: 7 });
      expect(api['list']).toHaveBeenCalledWith({
        clientId: 7,
        status: [
          'DRAFT',
          'PENDING_AUTHORIZATION'
        ],
        limit: 5
      });
      expect(hrefs(fixture)).toEqual([
        '/clients/7/investment-contracting/' + servicingId,
        '/clients/7/investments'
      ]);
      expect(text(fixture)).toContain('View all 6 in the portfolio');
    });

    it('shows a whole draft amount with the decimals of its currency', () => {
      api['list'].mockReturnValue(
        of({ totalFilteredRecords: 1, pageItems: [{ ...draft, principal: '200', currencyDigits: 2 }] })
      );
      expect(text(start(InvestmentUnfinishedComponent, { clientId: 7 }))).toContain('200.00 USD');
    });

    it('stays silent without applications and reports a failed read', () => {
      api['list'].mockReturnValue(of({ totalFilteredRecords: 0, pageItems: [] }));
      const fixture = start(InvestmentUnfinishedComponent, { clientId: 7 });
      expect(text(fixture).trim()).toBe('');
      api['list'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      fixture.componentRef.setInput('clientId', 8);
      fixture.detectChanges();
      expect(element(fixture).querySelector('[role="alert"]')).not.toBeNull();
      api['list'].mockReturnValue(of({ totalFilteredRecords: 1, pageItems: [draft] }));
      button(fixture, 'Retry')!.click();
      fixture.detectChanges();
      expect(text(fixture)).toContain('Synthetic Note');
    });
  });
});
