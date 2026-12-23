/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { ApplicationRef, ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { CreditProductPolicyComponent } from './credit-product-policy.component';
import { CreditProductPolicyService } from './credit-product-policy.service';
import {
  CreditPolicyConfiguration,
  CreditPolicyReadiness,
  CreditPolicyValidation,
  CreditPolicyVersion,
  VersionSummary
} from './credit-product-policy.model';
import {
  configuration,
  creditPolicy,
  publicationReadiness,
  publishedVersion,
  readiness,
  references,
  template,
  unconfigured,
  versionSummary
} from './credit-product-policy.fixtures';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));
/** Stands in for the application shell, whose content component renders routed pages with OnPush. */
@Component({
  selector: 'mifosx-on-push-shell',
  template: '<mifosx-credit-product-policy></mifosx-credit-product-policy>',
  imports: [CreditProductPolicyComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
class OnPushShellComponent {}

const ALL = [
  'READ_CREDIT_PRODUCT_POLICY',
  'UPDATE_CREDIT_PRODUCT_POLICY',
  'PUBLISH_CREDIT_PRODUCT_POLICY'
];

describe('CreditProductPolicyComponent', () => {
  let fixture: ComponentFixture<CreditProductPolicyComponent>;
  let component: CreditProductPolicyComponent;
  let api: Record<string, jest.Mock>;
  let permissions: string[];
  let dialogResult: { confirm?: boolean } | undefined;
  let dialog: { open: jest.Mock };
  const rbac = environment.productionModeEnableRBAC;

  const text = () => fixture.nativeElement.textContent as string;
  const testId = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const http = (status: number, error: unknown = null) => throwError(() => new HttpErrorResponse({ status, error }));

  function create() {
    fixture = TestBed.createComponent(CreditProductPolicyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = [...ALL];
    dialogResult = { confirm: true };
    api = {
      template: jest.fn(() => of(template())),
      configuration: jest.fn(() => of(configuration())),
      readiness: jest.fn(() => of(publicationReadiness())),
      references: jest.fn(() => of(references())),
      save: jest.fn(() => of(configuration({ revision: 4 }))),
      validate: jest.fn(() =>
        of({
          loanProductId: 7,
          currentRevision: 3,
          policy: creditPolicy(),
          nativeContext: configuration().nativeContext,
          readiness: readiness({
            configurationReady: false,
            blockers: [
              { code: 'CHARGE_INACTIVE:OPENING', type: 'CONFIGURATION', field: 'fees[0].chargeId', detail: null },
              { code: 'VAT_ON_INTEREST_NOT_NATIVE', type: 'EXECUTION', field: 'vat.applyToInterest', detail: null }
            ]
          })
        })
      ),
      publish: jest.fn(() => of(publishedVersion())),
      versions: jest.fn(() => of([versionSummary()])),
      version: jest.fn(() => of(publishedVersion())),
      history: jest.fn(() => of([])),
      effective: jest.fn(() => of(publishedVersion()))
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(dialogResult) })) };
    TestBed.configureTestingModule({
      imports: [
        CreditProductPolicyComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CreditProductPolicyService, useValue: api },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 11) } },
        { provide: MatDialog, useValue: dialog },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: { paramMap: new BehaviorSubject(convertToParamMap({ productId: '7' })) },
            paramMap: new BehaviorSubject(convertToParamMap({}))
          }
        }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
  });
  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  it('loads the policy of the native loan product from the route and keeps the native identity authoritative', () => {
    create();
    expect(api.configuration).toHaveBeenCalledWith(7);
    expect(api.readiness).toHaveBeenCalledWith(7);
    expect(component.state).toBe('ready');
    expect(testId('credit-policy-native').textContent).toContain('Auto MXN');
    expect(testId('credit-policy-native').textContent).toContain('MXN (2 decimal places)');
    expect(testId('credit-policy-revision').textContent).toContain('3');
    expect(testId('credit-policy-currency').textContent).toContain('MXN');
    expect(text()).toContain('Configuration only: no loans, charges or accounting entries are created.');
    expect(component.form.pristine).toBe(true);
    expect(component.form.valid).toBe(true);
  });

  it('starts an unconfigured product from the native currency and name only', () => {
    api.configuration.mockReturnValue(of(unconfigured()));
    api.readiness.mockReturnValue(
      of(publicationReadiness({ revision: 0, status: 'UNCONFIGURED', publishable: false }))
    );
    create();
    expect(component.form.controls.currencyCode.value).toBe('MXN');
    expect(component.form.controls.displayName.value).toBe('Auto MXN');
    expect(component.form.controls.supportedAmortizationTypes.value).toEqual([]);
    expect(component.publishBlockedReason).toBe('creditProductPolicy.publish.needsDraft');
    expect(testId('credit-policy-publish-blocked').textContent).toContain('Save a draft before publishing.');
  });

  it('saves the draft with the loaded revision, then refreshes readiness and history', () => {
    create();
    component.form.controls.interestRate.controls.defaultAnnualRate.setValue('21.25');
    component.form.markAsDirty();
    testId('credit-policy-save').click();
    fixture.detectChanges();
    expect(api.save).toHaveBeenCalledTimes(1);
    const [
      id,
      revision,
      policy
    ] = api.save.mock.calls[0];
    expect(id).toBe(7);
    expect(revision).toBe(3);
    expect(policy.interestRate.defaultAnnualRate).toBe('21.25');
    expect(policy.fees[0].chargeId).toBe(11);
    expect(api.readiness).toHaveBeenCalledTimes(2);
    expect(component.historyRefresh).toBe(1);
    expect(component.form.pristine).toBe(true);
    expect(testId('credit-policy-notice').textContent).toContain('Draft revision 4 saved.');
  });

  it('stops contradictory input before sending it and names the affected sections', () => {
    create();
    component.form.controls.productCode.setValue('bad code');
    component.form.controls.gracePolicies.at(0).controls.deferredInterestTreatment.setValue('NOT_APPLICABLE');
    testId('credit-policy-save').click();
    fixture.detectChanges();
    expect(api.save).not.toHaveBeenCalled();
    const issues = testId('credit-policy-issues').textContent;
    expect(issues).toContain('2 issue(s) need attention');
    expect(issues).toContain('General product configuration');
    expect(issues).toContain('Grace period policies');
    expect(text()).toContain('Only zero-payment grace defers interest, and it must say how the interest is recovered.');
  });

  it('shows backend validation errors with their fields', () => {
    api.save.mockReturnValue(
      http(400, {
        errors: [{ parameterName: 'fees[0].chargeId', defaultUserMessage: 'Charge 11 is not active.' }]
      })
    );
    create();
    component.saveDraft();
    fixture.detectChanges();
    const failure = testId('credit-policy-failure').textContent;
    expect(failure).toContain('The server rejected the configuration:');
    expect(failure).toContain('fees[0].chargeId');
    expect(failure).toContain('Charge 11 is not active.');
  });

  it('never overwrites a concurrent change: a 409 blocks saving until the latest revision is reloaded', () => {
    api.save.mockReturnValue(http(409, { defaultUserMessage: 'stale' }));
    create();
    component.form.controls.displayName.setValue('My unsaved name');
    component.form.markAsDirty();
    component.saveDraft();
    fixture.detectChanges();
    expect(testId('credit-policy-conflict').textContent).toContain('revision conflict');
    expect((testId('credit-policy-save') as HTMLButtonElement).disabled).toBe(true);
    component.saveDraft();
    expect(api.save).toHaveBeenCalledTimes(1);

    const latest = configuration({ revision: 5 });
    latest.policy.displayName = 'Changed elsewhere';
    api.configuration.mockReturnValue(of(latest));
    api.readiness.mockReturnValue(of(publicationReadiness({ revision: 5 })));
    (testId('credit-policy-conflict').querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.conflict).toBe(false);
    expect(component.configuration.revision).toBe(5);
    expect(component.form.controls.displayName.value).toBe('Changed elsewhere');
    expect(testId('credit-policy-conflict')).toBeNull();
  });

  it('keeps edits made while a save is pending, unsaved, on top of the new revision', () => {
    const saved = new Subject<CreditPolicyConfiguration>();
    api.save.mockReturnValue(saved);
    create();
    component.form.controls.displayName.setValue('Sent name');
    component.form.markAsDirty();
    component.saveDraft();
    component.form.controls.displayName.setValue('Typed while saving');
    saved.next(configuration({ revision: 4 }));
    saved.complete();
    fixture.detectChanges();
    expect(component.configuration.revision).toBe(4);
    expect(component.form.controls.displayName.value).toBe('Typed while saving');
    expect(component.form.dirty).toBe(true);
    expect(component.hasUnsavedChanges).toBe(true);
    expect(testId('credit-policy-notice').textContent).toContain('Draft revision 4 saved.');

    api.save.mockReturnValue(of(configuration({ revision: 5 })));
    component.saveDraft();
    expect(api.save).toHaveBeenLastCalledWith(7, 4, expect.objectContaining({ displayName: 'Typed while saving' }));
    expect(component.form.pristine).toBe(true);
  });

  it('keeps edits made while a publication is pending', () => {
    const published = new Subject<CreditPolicyVersion>();
    api.publish.mockReturnValue(published);
    create();
    component.publishForm.controls.effectiveFrom.setValue('2026-12-15');
    component.publish();
    expect(api.publish).toHaveBeenCalledTimes(1);
    component.form.controls.displayName.setValue('Typed while publishing');
    component.form.markAsDirty();
    published.next(publishedVersion());
    published.complete();
    fixture.detectChanges();
    expect(api.configuration).toHaveBeenCalledTimes(2);
    expect(component.form.controls.displayName.value).toBe('Typed while publishing');
    expect(component.form.dirty).toBe(true);
    expect(component.publishForm.controls.effectiveFrom.value).toBe('');
  });

  it('replaces an outstanding readiness check when a newer revision is saved', () => {
    create();
    const oldReadiness = new Subject<CreditPolicyReadiness>();
    api.readiness.mockReturnValueOnce(oldReadiness).mockReturnValueOnce(of(publicationReadiness({ revision: 4 })));
    api.save.mockReturnValueOnce(of(configuration({ revision: 4 })));
    component.reviewReadiness();
    expect(component.checkingReadiness).toBe(true);

    component.saveDraft();
    oldReadiness.next(publicationReadiness({ revision: 3 }));
    oldReadiness.complete();
    expect(api.readiness).toHaveBeenCalledTimes(3);
    expect(component.publication.revision).toBe(4);
    expect(component.checkingReadiness).toBe(false);
    expect(component.canPublishNow).toBe(true);
  });

  it('holds publication busy through refresh and retries a failed refresh without overwriting edits', () => {
    create();
    const refreshing = new Subject<CreditPolicyConfiguration>();
    api.configuration.mockReturnValueOnce(refreshing);
    component.publishForm.controls.effectiveFrom.setValue('2026-12-15');
    component.publish();
    expect(component.busy).toBe(true);
    expect(component.configuration.latestVersion.version).toBe(2);
    expect(component.configuration.readiness).toBeNull();
    expect(component.publication).toBeNull();
    component.saveDraft();
    expect(api.save).not.toHaveBeenCalled();

    refreshing.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(component.busy).toBe(false);
    expect(component.canPublishNow).toBe(false);
    expect(testId('credit-policy-failure')).not.toBeNull();
    expect(testId('credit-policy-notice').textContent).toContain('Version 2 published');
    expect(testId('credit-policy-readiness-refresh').textContent).toContain('Retry');

    const retry = new Subject<CreditPolicyConfiguration>();
    api.configuration.mockReturnValueOnce(retry);
    testId('credit-policy-readiness-refresh').click();
    expect(component.busy).toBe(true);
    component.form.controls.displayName.setValue('Typed during retry');
    component.form.markAsDirty();
    component.publishForm.controls.effectiveFrom.setValue('2026-12-22');
    retry.next(configuration({ latestVersion: versionSummary({ version: 2, draftRevision: 3 }) }));
    retry.complete();
    fixture.detectChanges();

    expect(component.busy).toBe(false);
    expect(component.failure).toBeNull();
    expect(component.form.controls.displayName.value).toBe('Typed during retry');
    expect(component.form.dirty).toBe(true);
    expect(component.publishForm.controls.effectiveFrom.value).toBe('2026-12-22');
    component.form.markAsPristine();
    expect(component.publishBlockedReason).toBe('creditProductPolicy.publish.alreadyPublished');
    expect(component.canPublishNow).toBe(false);
    expect(api.publish).toHaveBeenCalledTimes(1);
  });

  it('drops a validation result for values that changed while it was pending', () => {
    const validated = new Subject<CreditPolicyValidation>();
    api.validate.mockReturnValue(validated);
    create();
    component.validateDraft();
    component.form.controls.displayName.setValue('Edited during validation');
    validated.next({
      loanProductId: 7,
      currentRevision: 3,
      policy: creditPolicy(),
      nativeContext: configuration().nativeContext,
      readiness: readiness()
    } as CreditPolicyValidation);
    validated.complete();
    fixture.detectChanges();
    expect(component.busy).toBe(false);
    expect(component.validation).toBeNull();
    expect(testId('credit-policy-validation')).toBeNull();
    expect(testId('credit-policy-notice')).toBeNull();
  });

  it('ignores responses for a product the page no longer shows', () => {
    const params = TestBed.inject(ActivatedRoute).parent.paramMap as BehaviorSubject<ParamMap>;
    const product7 = new Subject<CreditPolicyConfiguration>();
    api.configuration.mockReturnValueOnce(product7);
    create();
    expect(component.state).toBe('loading');

    api.configuration.mockReturnValueOnce(of(configuration({ loanProductId: 8, revision: 1 })));
    params.next(convertToParamMap({ productId: '8' }));
    expect(product7.observed).toBe(false);
    product7.next(configuration({ revision: 9 }));
    expect(component.configuration.loanProductId).toBe(8);
    expect(component.configuration.revision).toBe(1);

    const saved = new Subject<CreditPolicyConfiguration>();
    api.save.mockReturnValue(saved);
    component.saveDraft();
    expect(api.save).toHaveBeenCalledWith(8, 1, expect.anything());
    expect(component.busy).toBe(true);
    api.configuration.mockReturnValueOnce(of(configuration({ loanProductId: 9, revision: 2 })));
    params.next(convertToParamMap({ productId: '9' }));
    expect(saved.observed).toBe(false);
    saved.error(new HttpErrorResponse({ status: 409 }));
    fixture.detectChanges();
    expect(component.busy).toBe(false);
    expect(component.conflict).toBe(false);
    expect(component.failure).toBeNull();
    expect(component.configuration.loanProductId).toBe(9);
  });

  it('clears a failed readiness check when readiness is checked again, but not other failures', () => {
    create();
    api.readiness.mockReturnValueOnce(http(500));
    testId('credit-policy-readiness-refresh').click();
    fixture.detectChanges();
    expect(testId('credit-policy-failure')).not.toBeNull();
    const pending = new Subject<CreditPolicyReadiness>();
    api.readiness.mockReturnValueOnce(pending);
    component.reviewReadiness();
    fixture.detectChanges();
    expect(testId('credit-policy-failure')).toBeNull();
    pending.next(publicationReadiness());
    pending.complete();

    api.save.mockReturnValue(http(400, { defaultUserMessage: 'Rejected' }));
    component.saveDraft();
    component.reviewReadiness();
    fixture.detectChanges();
    expect(testId('credit-policy-failure').textContent).toContain('Rejected');

    api.save.mockReturnValue(http(409));
    component.saveDraft();
    api.readiness.mockReturnValueOnce(http(500));
    component.reviewReadiness();
    component.reviewReadiness();
    fixture.detectChanges();
    expect(component.conflict).toBe(true);
    expect(testId('credit-policy-conflict')).not.toBeNull();
  });

  it('validates the current form without saving and separates configuration from execution blockers', () => {
    create();
    testId('credit-policy-validate').click();
    fixture.detectChanges();
    expect(api.validate).toHaveBeenCalledWith(7, 3, expect.objectContaining({ productCode: 'CSAF-AUTO' }));
    expect(api.save).not.toHaveBeenCalled();
    expect(testId('credit-policy-validation-configuration').textContent).toContain('Native charge inactive (OPENING)');
    expect(testId('credit-policy-validation-execution').textContent).toContain('VAT on interest is not native');
    component.form.controls.displayName.setValue('Edited');
    fixture.detectChanges();
    expect(testId('credit-policy-validation')).toBeNull();
  });

  it('publishes the saved revision after confirmation, with the expected revision and effective date', () => {
    create();
    expect(component.publishForm.controls.effectiveFrom.value).toBe('2026-12-11');
    component.publishForm.controls.effectiveFrom.setValue('2026-12-15');
    fixture.detectChanges();
    const button = testId('credit-policy-publish') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    button.click();
    fixture.detectChanges();
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(dialog.open.mock.calls[0][1].data.dialogContext).toContain(
      'Publish draft revision 3 as immutable version 2, effective from 2026-12-15'
    );
    expect(api.publish).toHaveBeenCalledWith(7, 3, '2026-12-15');
    expect(api.configuration).toHaveBeenCalledTimes(2);
    expect(testId('credit-policy-notice').textContent).toContain(
      'Version 2 published, effective from 2026-12-15 (Scheduled).'
    );
  });

  it('clears the effective date after publishing without flagging it as an error', () => {
    const scheduled = versionSummary({
      version: 2,
      draftRevision: 3,
      effectiveFrom: '2026-12-15',
      status: 'SCHEDULED'
    });
    api.configuration
      .mockReturnValueOnce(of(configuration()))
      .mockReturnValueOnce(of(configuration({ latestVersion: scheduled })));
    api.readiness
      .mockReturnValueOnce(of(publicationReadiness()))
      .mockReturnValueOnce(of(publicationReadiness({ publishable: false })));
    create();
    component.publishForm.controls.effectiveFrom.setValue('2026-12-15');
    fixture.detectChanges();
    (testId('credit-policy-publish') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api.publish).toHaveBeenCalledWith(7, 3, '2026-12-15');
    expect(component.publishForm.controls.effectiveFrom.value).toBe('');
    expect(testId('credit-policy-publish-blocked').textContent).toContain('This revision is already published.');
    expect(fixture.nativeElement.querySelector('.publication .mat-form-field-invalid')).toBeNull();
  });

  it('does not publish when the confirmation is cancelled', () => {
    dialogResult = undefined;
    create();
    component.publish();
    expect(dialog.open).toHaveBeenCalled();
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('requires the publish permission; the update permission alone cannot publish', () => {
    permissions = [
      'READ_CREDIT_PRODUCT_POLICY',
      'UPDATE_CREDIT_PRODUCT_POLICY'
    ];
    create();
    expect(testId('credit-policy-publish')).toBeNull();
    expect(testId('credit-policy-publish-denied').textContent).toContain('PUBLISH_CREDIT_PRODUCT_POLICY');
    component.publish();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(testId('credit-policy-save')).not.toBeNull();
  });

  it('shows read-only users the configuration without editing or publishing actions', () => {
    permissions = ['READ_CREDIT_PRODUCT_POLICY'];
    create();
    expect(testId('credit-policy-read-only')).not.toBeNull();
    expect(component.form.disabled).toBe(true);
    expect(testId('credit-policy-save')).toBeNull();
    expect(testId('credit-policy-validate')).toBeNull();
    expect(testId('credit-policy-publish')).toBeNull();
    component.form.markAsDirty();
    expect(component.hasUnsavedChanges).toBe(false);
    component.saveDraft();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('treats ALL_FUNCTIONS as every credit policy permission but not ALL_FUNCTIONS_READ', () => {
    permissions = ['ALL_FUNCTIONS_READ'];
    create();
    expect(component.canUpdate).toBe(false);
    expect(component.canPublish).toBe(false);
    permissions = ['ALL_FUNCTIONS'];
    expect(component.canUpdate).toBe(true);
    expect(component.canPublish).toBe(true);
  });

  it('gates publication on saved, reviewed, publishable revisions and non-retroactive dates', () => {
    create();
    const reason = () => component.publishBlockedReason;
    component.publishForm.controls.effectiveFrom.setValue('2026-12-15');
    expect(reason()).toBeNull();
    component.form.markAsDirty();
    expect(reason()).toBe('creditProductPolicy.publish.unsaved');
    component.form.markAsPristine();
    component.publication = publicationReadiness({ revision: 2 });
    expect(reason()).toBe('creditProductPolicy.publish.needsReadiness');
    component.publication = publicationReadiness({
      publishable: false,
      readiness: readiness({
        configurationReady: false,
        blockers: [{ code: 'NATIVE_PRODUCT_CLOSED', type: 'CONFIGURATION', field: null, detail: null }]
      })
    });
    expect(reason()).toBe('creditProductPolicy.publish.notPublishable');
    component.configuration.latestVersion = versionSummary({ version: 2, draftRevision: 3 });
    expect(reason()).toBe('creditProductPolicy.publish.alreadyPublished');
    component.configuration.latestVersion = versionSummary();
    component.publication = publicationReadiness();
    component.publishForm.controls.effectiveFrom.setValue('');
    expect(reason()).toBe('creditProductPolicy.publish.dateRequired');
    component.publishForm.controls.effectiveFrom.setValue('2026-12-10');
    expect(reason()).toBe('creditProductPolicy.publish.retroactive');
    component.configuration.latestVersion = versionSummary({ effectiveFrom: '2026-12-20', status: 'SCHEDULED' });
    component.publishForm.controls.effectiveFrom.setValue('2026-12-20');
    expect(reason()).toBe('creditProductPolicy.publish.afterLatest');
  });

  it('reports native configuration blockers separately from native execution gaps', () => {
    api.readiness.mockReturnValue(
      of(
        publicationReadiness({
          publishable: false,
          readiness: readiness({
            configurationReady: false,
            blockers: [
              { code: 'NATIVE_PRODUCT_CLOSED', type: 'CONFIGURATION', field: null, detail: null },
              { code: 'PF_PD_SCHEDULE_PARITY_NOT_IMPLEMENTED', type: 'EXECUTION', field: null, detail: null }
            ]
          })
        })
      )
    );
    create();
    expect(testId('credit-policy-readiness-configuration').textContent).toContain('Native product closed');
    expect(testId('credit-policy-readiness-execution').textContent).toContain(
      'PF/PD schedule parity not implemented natively'
    );
    expect(testId('credit-policy-readiness-publishable').textContent).toContain('No');
    expect(testId('credit-policy-readiness-capabilities').textContent).toContain('Decreasing payments (PD)');
    expect((testId('credit-policy-publish') as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    [
      403,
      null,
      'denied',
      'You do not have permission to view'
    ],
    [
      404,
      { userMessageGlobalisationCode: 'error.msg.credit.product.loan.product.not.found' },
      'notFound',
      'not found'
    ],
    [
      404,
      '<html>Not Found</html>',
      'unavailable',
      'Savings Plugin credit product policy API did not respond'
    ],
    [
      500,
      null,
      'failed',
      'could not be loaded'
    ]
  ])('shows the %s screen state (%s) as %s', (status, body, state, message) => {
    api.configuration.mockReturnValue(http(status as number, body));
    create();
    expect(component.state).toBe(state);
    expect(testId('credit-policy-state').textContent).toContain(message);
    expect(testId('credit-policy-save')).toBeNull();
  });

  it('renders responses that arrive after the triggering event inside the OnPush application shell', () => {
    const saved = new Subject<CreditPolicyConfiguration>();
    const versions = new Subject<VersionSummary[]>();
    api.save.mockReturnValue(saved);
    api.versions.mockReturnValue(versions);
    const shell = TestBed.createComponent(OnPushShellComponent);
    const appRef = TestBed.inject(ApplicationRef);
    appRef.attachView(shell.componentRef.hostView);
    appRef.tick();
    const page = shell.nativeElement as HTMLElement;
    const find = (id: string) => page.querySelector(`[data-testid="${id}"]`);
    expect(find('credit-policy-revision').textContent).toContain('3');
    expect(find('credit-policy-version-1')).toBeNull();

    versions.next([versionSummary()]);
    versions.complete();
    appRef.tick();
    expect(find('credit-policy-version-1').textContent).toContain('From 2026-02-01');

    (find('credit-policy-save') as HTMLButtonElement).click();
    appRef.tick();
    expect(find('credit-policy-notice')).toBeNull();
    saved.next(configuration({ revision: 4 }));
    saved.complete();
    appRef.tick();
    expect(find('credit-policy-notice').textContent).toContain('Draft revision 4 saved.');
    expect(find('credit-policy-revision').textContent).toContain('4');
  });
});
