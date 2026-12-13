/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { CreditProductPolicyHistoryComponent } from './credit-product-policy-history.component';
import { CreditProductPolicyReadinessComponent } from './credit-product-policy-readiness.component';
import { CreditProductPolicyService } from './credit-product-policy.service';
import { CreditPolicyAudit } from './credit-product-policy.model';
import {
  auditEntry,
  creditPolicy,
  publishedVersion,
  readiness,
  references,
  template,
  versionSummary
} from './credit-product-policy.fixtures';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

function useEnglish() {
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en-US', english);
  translate.use('en-US');
}

describe('CreditProductPolicyHistoryComponent', () => {
  let fixture: ComponentFixture<CreditProductPolicyHistoryComponent>;
  let component: CreditProductPolicyHistoryComponent;
  let api: Record<'versions' | 'history' | 'version' | 'effective', jest.Mock>;

  const text = () => fixture.nativeElement.textContent as string;
  const testId = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  function previousVersion() {
    const policy = creditPolicy();
    policy.interestRate.defaultAnnualRate = '17';
    return publishedVersion({ version: 1, status: 'EFFECTIVE', effectiveFrom: '2026-02-01', policy });
  }

  function create() {
    fixture = TestBed.createComponent(CreditProductPolicyHistoryComponent);
    component = fixture.componentInstance;
    component.loanProductId = 7;
    component.template = template();
    component.references = references();
    component.ngOnChanges({ loanProductId: new SimpleChange(undefined, 7, true) });
    fixture.detectChanges();
  }

  beforeEach(() => {
    api = {
      versions: jest.fn(() =>
        of([
          versionSummary(),
          versionSummary({
            version: 2,
            draftRevision: 3,
            effectiveFrom: '2026-12-15',
            status: 'SCHEDULED',
            policyHash: 'f0e1d2c3b4a5968778695a4b'
          })
        ])
      ),
      history: jest.fn(() =>
        of([
          auditEntry({
            operation: 'PUBLISH',
            previousRevision: 3,
            revision: 3,
            publishedVersion: 2,
            effectiveFrom: '2026-12-15',
            changedFields: []
          }),
          auditEntry()
        ])
      ),
      version: jest.fn((_id: number, version: number) => of(version === 1 ? previousVersion() : publishedVersion())),
      effective: jest.fn(() => of(previousVersion()))
    };
    TestBed.configureTestingModule({
      imports: [
        CreditProductPolicyHistoryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: CreditProductPolicyService, useValue: api }
      ]
    });
    useEnglish();
  });

  it('lists published versions with their dates, status and hash, and flags scheduled versions', () => {
    create();
    expect(api.versions).toHaveBeenCalledWith(7);
    expect(api.history).toHaveBeenCalledWith(7, 0, 20);
    expect(testId('credit-policy-version-1').textContent).toContain('From 2026-02-01');
    expect(testId('credit-policy-version-1').textContent).toContain('Effective');
    expect(testId('credit-policy-version-1').textContent).toContain('a1b2c3d4e5f6');
    expect(testId('credit-policy-version-1').textContent).not.toContain('a1b2c3d4e5f6a7');
    expect(testId('credit-policy-version-2').textContent).toContain('Scheduled');
    expect(testId('credit-policy-scheduled').textContent).toContain('1 version(s) scheduled to take effect later.');
  });

  it('shows the append-only audit trail with operations, revisions and changed fields', () => {
    create();
    const audit = testId('credit-policy-audit').textContent;
    expect(audit).toContain('Published');
    expect(audit).toContain('Version 2 effective from 2026-12-15');
    expect(audit).toContain('Draft updated');
    expect(audit).toContain('Revision 2 → 3');
    expect(audit).toContain('User #1');
    expect(audit).toContain('Fees');
    expect(audit).toContain('Interest rate');
    expect(text()).not.toContain('Load More History');
  });

  it('pages the audit trail until the backend returns a short page', () => {
    api.history.mockReturnValueOnce(of(Array.from({ length: 20 }, (_, i) => auditEntry({ revision: i + 1 }))));
    create();
    expect(component.auditComplete).toBe(false);
    expect(text()).toContain('Load More History');
    api.history.mockReturnValueOnce(of([auditEntry({ revision: 21 })]));
    component.loadMore();
    fixture.detectChanges();
    expect(api.history).toHaveBeenLastCalledWith(7, 20, 20);
    expect(component.audit.length).toBe(21);
    expect(component.auditComplete).toBe(true);
    expect(text()).not.toContain('Load More History');
    component.loadMore();
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it('opens a published version read-only and lists what changed from the previous version', () => {
    create();
    component.view(component.versions[1]);
    fixture.detectChanges();
    expect(api.version).toHaveBeenCalledWith(7, 2);
    expect(api.version).toHaveBeenCalledWith(7, 1);
    expect(component.versionForm.disabled).toBe(true);
    expect(component.versionForm.controls.productCode.value).toBe('CSAF-AUTO');
    const detail = testId('credit-policy-version-detail').textContent;
    expect(detail).toContain('Version 2');
    expect(detail).toContain('Published versions are immutable and shown read-only.');
    expect(detail).toContain('2026-12-11');
    expect(detail).toContain('f0e1d2c3b4a5968778695a4b');
    expect(testId('credit-policy-version-changes').textContent.trim()).toBe('Interest rate');
    expect(testId('credit-policy-version-readiness').textContent).toContain(
      'PF/PD schedule parity not implemented natively'
    );
    expect(testId('credit-policy-version-tax-rate').textContent).toContain('16.000000');
    expect(
      fixture.nativeElement.querySelector('[data-testid="credit-policy-version-detail"] input:not([disabled])')
    ).toBeNull();
    expect(text()).not.toContain('Add Fee');
    component.closeVersion();
    fixture.detectChanges();
    expect(testId('credit-policy-version-detail')).toBeNull();
  });

  it('marks the first published version instead of comparing it with nothing', () => {
    create();
    component.view(component.versions[0]);
    fixture.detectChanges();
    expect(api.version).toHaveBeenCalledTimes(1);
    expect(component.changedFromPrevious).toBeNull();
    expect(testId('credit-policy-version-changes').textContent.trim()).toBe('First published version.');
  });

  it('still opens a version whose predecessor cannot be read', () => {
    api.version.mockImplementation((_id: number, version: number) =>
      version === 1 ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(publishedVersion())
    );
    create();
    component.view(component.versions[1]);
    fixture.detectChanges();
    expect(component.failure).toBeNull();
    expect(component.selected.version).toBe(2);
    expect(component.changedFromPrevious).toBeNull();
    expect(component.comparisonUnavailable).toBe(true);
    expect(testId('credit-policy-version-changes').textContent.trim()).toBe(
      'The previous version could not be loaded, so changes are not shown.'
    );
    component.closeVersion();
    expect(component.comparisonUnavailable).toBe(false);
  });

  it('looks up the version in force on a date, or on the business date when none is given', () => {
    create();
    component.lookupForm.setValue({ asOf: '2026-06-30' });
    component.checkEffective();
    fixture.detectChanges();
    expect(api.effective).toHaveBeenCalledWith(7, '2026-06-30');
    expect(testId('credit-policy-effective-lookup').textContent).toContain(
      'Version 1 (from 2026-02-01) is in force on 2026-06-30.'
    );
    component.lookupForm.setValue({ asOf: '' });
    component.checkEffective();
    fixture.detectChanges();
    expect(api.effective).toHaveBeenLastCalledWith(7, undefined);
    expect(testId('credit-policy-effective-lookup').textContent).toContain('is in force on the business date.');
  });

  it('reports that no version is in force when the plugin says so, and other failures as failures', () => {
    create();
    api.effective.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 404,
            error: { userMessageGlobalisationCode: 'error.msg.credit.product.policy.version.not.found' }
          })
      )
    );
    component.lookupForm.setValue({ asOf: '2026-01-01' });
    component.checkEffective();
    fixture.detectChanges();
    expect(component.failure).toBeNull();
    expect(testId('credit-policy-effective-lookup').textContent).toContain(
      'No published version is in force on 2026-01-01.'
    );
    api.effective.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404, error: '<html></html>' })));
    component.checkEffective();
    fixture.detectChanges();
    expect(component.failure.kind).toBe('unavailable');
  });

  it('reloads when the editor signals a save or publication and drops a version that no longer exists', () => {
    create();
    component.view(component.versions[1]);
    api.versions.mockReturnValueOnce(of([versionSummary()]));
    component.refresh = 1;
    component.ngOnChanges({ refresh: new SimpleChange(0, 1, false) });
    fixture.detectChanges();
    expect(api.versions).toHaveBeenCalledTimes(2);
    expect(component.selected).toBeNull();
    expect(testId('credit-policy-scheduled')).toBeNull();
  });

  it('does not report an empty history when the history could not be read', () => {
    api.versions.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    create();
    expect(component.loaded).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'The request failed. Try again later.'
    );
    expect(text()).not.toContain('No version has been published yet.');
    expect(text()).not.toContain('No revisions recorded.');
    expect(text()).not.toContain('Load More History');
    expect(text()).toContain('Refresh History');
    component.load();
    fixture.detectChanges();
    expect(component.loaded).toBe(true);
    expect(component.failure).toBeNull();
  });

  it('clears a failed page when the next page is requested', () => {
    api.history.mockReturnValueOnce(of(Array.from({ length: 20 }, (_, i) => auditEntry({ revision: i + 1 }))));
    create();
    api.history.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    component.loadMore();
    expect(component.failure.kind).toBe('failed');
    const page = new Subject<CreditPolicyAudit[]>();
    api.history.mockReturnValueOnce(page);
    component.loadMore();
    expect(component.failure).toBeNull();
    page.next([auditEntry({ revision: 21 })]);
    page.complete();
    expect(component.audit.length).toBe(21);
  });

  it('drops the date lookup and a page still loading when the history refreshes', () => {
    api.history.mockReturnValueOnce(of(Array.from({ length: 20 }, (_, i) => auditEntry({ revision: i + 1 }))));
    create();
    component.lookupForm.setValue({ asOf: '2026-06-30' });
    component.checkEffective();
    expect(component.lookup.version.version).toBe(1);
    const stalePage = new Subject<CreditPolicyAudit[]>();
    api.history.mockReturnValueOnce(stalePage);
    component.loadMore();
    api.history.mockReturnValueOnce(of(Array.from({ length: 20 }, (_, i) => auditEntry({ revision: i + 2 }))));
    component.refresh = 1;
    component.ngOnChanges({ refresh: new SimpleChange(0, 1, false) });
    fixture.detectChanges();
    expect(stalePage.observed).toBe(false);
    stalePage.next([auditEntry({ revision: 99 })]);
    expect(component.audit.map((entry) => entry.revision)).toEqual(Array.from({ length: 20 }, (_, i) => i + 2));
    expect(component.lookup).toBeNull();
    expect(testId('credit-policy-effective-lookup')).toBeNull();
  });

  it('shows an empty history and a load failure clearly', () => {
    api.versions.mockReturnValueOnce(of([]));
    api.history.mockReturnValueOnce(of([]));
    create();
    expect(text()).toContain('No version has been published yet.');
    expect(text()).toContain('No revisions recorded.');
    api.versions.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    component.load();
    fixture.detectChanges();
    expect(component.failure.kind).toBe('denied');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });
});

describe('CreditProductPolicyReadinessComponent', () => {
  let fixture: ComponentFixture<CreditProductPolicyReadinessComponent>;
  let component: CreditProductPolicyReadinessComponent;

  const testId = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        CreditProductPolicyReadinessComponent,
        TranslateModule.forRoot()
      ]
    });
    useEnglish();
    fixture = TestBed.createComponent(CreditProductPolicyReadinessComponent);
    component = fixture.componentInstance;
    component.heading = 'Readiness';
  });

  it('keeps configuration blockers, native execution blockers and unsupported capabilities apart', () => {
    component.readiness = readiness({
      configurationReady: false,
      blockers: [
        { code: 'CHARGE_INACTIVE:OPENING', type: 'CONFIGURATION', field: 'fees[0].chargeId', detail: 'Charge 11' },
        ...readiness().blockers
      ]
    });
    component.publishable = false;
    component.capabilities = template().capabilities;
    fixture.detectChanges();
    const configuration = testId('credit-policy-readiness-configuration').textContent;
    expect(configuration).toContain('Native charge inactive (OPENING)');
    expect(configuration).toContain('Fees and recurring costs');
    expect(configuration).toContain('Charge 11');
    expect(configuration).not.toContain('PF/PD schedule parity');
    const execution = testId('credit-policy-readiness-execution').textContent;
    expect(execution).toContain('PF/PD schedule parity not implemented natively');
    expect(execution).toContain('Native charge not collected at disbursement (OPENING)');
    expect(execution).not.toContain('Native charge inactive');
    const capabilities = testId('credit-policy-readiness-capabilities').textContent;
    expect(capabilities).toContain('Decreasing payments (PD)');
    expect(capabilities).toContain('Configuration only');
    expect(capabilities).toContain('Financial execution');
    expect(capabilities).toContain('Not supported');
    expect(capabilities).not.toContain('Product classification');
    // Each capability keeps its name and support level apart, like the blockers above it.
    expect(testId('credit-policy-readiness-capabilities').querySelectorAll('li.blocker').length).toBe(2);
    expect(testId('credit-policy-readiness-publishable').textContent.trim()).toBe('No');
    expect(fixture.nativeElement.textContent).toContain('A published policy does not mean PF/PD loans can be executed');
  });

  it('says when nothing blocks and hides publication state for validation results', () => {
    component.readiness = readiness({ nativeExecutionReady: true, blockers: [] });
    fixture.detectChanges();
    expect(testId('credit-policy-readiness-configuration').textContent).toContain('No configuration blockers.');
    expect(testId('credit-policy-readiness-execution').textContent).toContain('No native execution blockers reported.');
    expect(testId('credit-policy-readiness-publishable')).toBeNull();
    expect(testId('credit-policy-readiness-capabilities')).toBeNull();
  });

  it('shows codes this client does not know yet instead of hiding them', () => {
    component.readiness = readiness({
      blockers: [{ code: 'FUTURE_BLOCKER:X1', type: 'CONFIGURATION', field: null, detail: null }]
    });
    component.capabilities = [
      { feature: 'FUTURE_FEATURE', configurationSupported: false, nativeExecutionSupported: false, detail: 'Later' }
    ];
    fixture.detectChanges();
    expect(testId('credit-policy-readiness-configuration').textContent).toContain('FUTURE_BLOCKER (X1)');
    expect(testId('credit-policy-readiness-capabilities').textContent).toContain('FUTURE_FEATURE');
    expect(testId('credit-policy-readiness-capabilities').textContent).toContain('Later');
  });
});
