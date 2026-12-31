/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ApplicationRef, ChangeDetectionStrategy, Component } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { IndustryClass } from 'app/shared/economic-classification/economic-classification.models';
import { IndustryClassFieldComponent } from 'app/shared/economic-classification/industry-class-field/industry-class-field.component';
import {
  industryClass,
  manufacturingClass,
  occupation
} from 'app/shared/economic-classification/testing/economic-classification.fixtures';
import { ClientEconomicActivityTabComponent } from './client-economic-activity-tab.component';
import { ClientFileCompleteness } from './client-file-completeness.scope';
import { EconomicActivityDraftStore } from './economic-activity-draft.store';
import {
  CLIENT_ID,
  activityTemplate,
  congruence,
  failureBody,
  legacyValues,
  newActivity,
  riskProfile,
  savedActivity,
  validationError
} from './economic-activity.fixtures';
import { EconomicActivityValue, toUpdate } from './economic-activity-form';
import { EconomicActivity, EconomicActivityTemplate, RiskResult } from './economic-activity.models';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));
const BASE = `/clients/${CLIENT_ID}/economic-activity`;
const RISK = `/clients/${CLIENT_ID}/risk-profile`;

@Component({
  imports: [ClientEconomicActivityTabComponent],
  template: '<mifosx-client-economic-activity-tab></mifosx-client-economic-activity-tab>',
  changeDetection: ChangeDetectionStrategy.OnPush
})
class OnPushHostComponent {}

function riskResult(overrides: Partial<RiskResult> = {}): RiskResult {
  return {
    clientId: CLIENT_ID,
    preview: true,
    version: 3,
    risk: riskProfile({ activityRisk: 'LOW', overallRisk: 'MEDIUM' }),
    congruence: congruence(),
    ...overrides
  };
}

describe('ClientEconomicActivityTabComponent', () => {
  let fixture: ComponentFixture<ClientEconomicActivityTabComponent>;
  let component: ClientEconomicActivityTabComponent;
  let http: HttpTestingController;
  let element: HTMLElement;
  const dialog = { open: jest.fn() };
  const pendingApproval = { notify: jest.fn(), handle: jest.fn() };
  const completeness = { refresh: jest.fn() };

  function configure(): void {
    TestBed.configureTestingModule({
      imports: [
        ClientEconomicActivityTabComponent,
        OnPushHostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        DatePipe,
        DecimalPipe,
        { provide: MatDialog, useValue: dialog },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: ClientFileCompleteness, useValue: completeness },
        {
          provide: ActivatedRoute,
          useValue: { parent: { snapshot: { paramMap: convertToParamMap({ clientId: String(CLIENT_ID) }) } } }
        },
        {
          provide: SettingsService,
          useValue: {
            server: 'https://bank.example',
            tenantIdentifier: 'default',
            dateFormat: 'dd MMMM yyyy',
            language: { name: 'English', code: 'en' },
            decimals: 0
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId: 1, sessionId: 'session', permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    http = TestBed.inject(HttpTestingController);
  }

  function create(): void {
    fixture = TestBed.createComponent(ClientEconomicActivityTabComponent);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  }

  function load(
    activity: EconomicActivity = savedActivity(),
    template: EconomicActivityTemplate = activityTemplate()
  ): void {
    http.expectOne(`${BASE}/template`).flush(template);
    http.expectOne(BASE).flush(activity);
    fixture.detectChanges();
  }

  function text(): string {
    return element.textContent?.replace(/\s+/g, ' ') ?? '';
  }

  function saveButton(): HTMLButtonElement {
    return element.querySelector('[data-testid="economic-activity-save"]') as HTMLButtonElement;
  }

  /** Chooses another class the way the picker dialog does when it closes with a class. */
  function chooseClass(cls = manufacturingClass()): void {
    const field = fixture.debugElement.query(By.directive(IndustryClassFieldComponent))
      .componentInstance as unknown as { choose(chosen: IndustryClass): void };
    field.choose(cls);
    fixture.detectChanges();
  }

  /** The catalog reads the pickers make for an occupation and a class they have not been given. */
  function resolvePickers(code = '211112', occupationId = 2271): void {
    http.expectOne(`/occupations/id/${occupationId}`).flush(occupation({ id: occupationId }));
    http
      .expectOne(`/industry-catalog/classes/${code}`)
      .flush(code === '211112' ? industryClass() : manufacturingClass());
    fixture.detectChanges();
  }

  function previewRequest(code: string, occupationId = occupation().id): TestRequest {
    return http.expectOne(
      (request) =>
        request.url === RISK &&
        request.params.get('preview') === 'true' &&
        request.params.get('industryClassCode') === code &&
        request.params.get('occupationId') === String(occupationId)
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    configure();
  });

  afterEach(() => http.verify());

  describe('reading', () => {
    beforeEach(() => create());

    it('shows the committed activity without catalog requests and with the committed risk', () => {
      load();

      expect(component.form.getRawValue()).toEqual({
        occupationId: 2271,
        industryClassCode: '211112',
        employerName: 'Petróleos del Golfo',
        seniorityId: 32,
        workPhone: '5512345678',
        economicDependents: 2
      });
      expect(component.dirty()).toBe(false);
      expect(saveButton().disabled).toBe(true);
      expect((element.querySelector('input[mifosxGroupedPhone]') as HTMLInputElement).value).toBe('551 234 5678');
      expect(element.querySelector('[data-testid="summary-activity"]')?.textContent).toContain(
        'Extracción de gas natural no asociado'
      );
      expect(element.querySelector('[data-testid="summary-income"]')?.textContent).toContain('25,000');
      expect(text()).toContain('SCIAN 211112 · Minería');
      expect(text()).toContain('Saved');
      expect(text()).toContain('Overall risk');
      expect(element.querySelector('[data-testid="economic-activity-audit"]')?.textContent).toContain(
        'Last change: 01 December 2026 · mifos'
      );
    });

    it('says when the activity was never saved', () => {
      load(newActivity());
      http.expectOne(`${BASE}/legacy`).flush(legacyValues({ status: 'NO_DATA', fields: [] }));
      fixture.detectChanges();

      expect(element.querySelector('[data-testid="economic-activity-audit"]')?.textContent).toContain('Not saved yet');
      expect(text()).toContain('Choose an occupation and an activity to see their effect on the risk profile.');
      expect(element.querySelector('[data-testid="legacy-panel"]')).toBeNull();
    });

    it('shows a missing risk factor as unavailable, never as low', () => {
      load(
        savedActivity({
          risk: riskProfile({
            transactionalRisk: null,
            transactionalRiskStatus: 'SOURCE_UNAVAILABLE',
            overallRisk: null
          })
        })
      );

      expect(text()).toContain('The transactional profile source is not configured.');
      expect(text()).toContain('Risk unavailable');
      expect(text()).toContain('The overall risk cannot be calculated until every factor is available.');
    });

    it('says when the committed risk was never calculated', () => {
      load(savedActivity({ risk: null }));

      expect(text()).toContain('The risk profile has not been calculated yet.');
      expect(text()).not.toContain('Low risk');
    });

    it('reports a failed read with a retry', () => {
      const activityRequest = http.expectOne(BASE);
      http.expectOne(`${BASE}/template`).flush(null, { status: 503, statusText: 'Unavailable' });
      expect(activityRequest.cancelled).toBe(true);
      fixture.detectChanges();

      expect(text()).toContain('The economic activity could not be loaded.');
      (element.querySelector('[data-testid="economic-activity-notice"] button') as HTMLButtonElement).click();
      load();
      expect(component.loadState()).toBe('ready');
    });

    it('is read only without the update permission and explains why', () => {
      load(savedActivity(), activityTemplate({ permissions: { read: true, update: false, acknowledge: false } }));

      expect(component.form.disabled).toBe(true);
      expect(saveButton()).toBeNull();
      expect(element.querySelector('[data-testid="economic-activity-read-only"]')?.textContent).toContain(
        'You can view the economic activity but not change it.'
      );
    });

    it('is read only while the catalogs are unavailable or the client is ineligible', () => {
      const capabilities = activityTemplate().capabilities;
      load(savedActivity(), activityTemplate({ capabilities: { ...capabilities, catalogAvailable: false } }));
      expect(component.editable()).toBe(false);
      expect(text()).toContain('The classification catalogs are not available yet');
    });
  });

  describe('editing', () => {
    beforeEach(() => {
      create();
      load();
    });

    it('enables Save only for a valid change', () => {
      component.form.controls.employerName.setValue('Otra empresa');
      fixture.detectChanges();
      expect(component.dirty()).toBe(true);
      expect(saveButton().disabled).toBe(false);
      expect(text()).toContain('Unsaved changes');

      component.form.controls.workPhone.setValue('55123');
      fixture.detectChanges();
      expect(saveButton().disabled).toBe(true);

      component.form.controls.workPhone.setValue('5512345678');
      component.form.controls.employerName.setValue('Petróleos del Golfo');
      fixture.detectChanges();
      expect(component.dirty()).toBe(false);
      expect(saveButton().disabled).toBe(true);
    });

    it('rejects more dependents than allowed', () => {
      component.form.controls.economicDependents.setValue(21);
      fixture.detectChanges();
      expect(component.form.controls.economicDependents.hasError('dependents')).toBe(true);
      expect(saveButton().disabled).toBe(true);
    });

    it('protects unsaved changes and restores the committed values on Cancel', () => {
      component.form.controls.employerName.setValue('Otra empresa');
      fixture.detectChanges();
      expect(component.hasUnsavedChanges()).toBe(true);

      dialog.open.mockReturnValueOnce({ afterClosed: () => of(true), getState: () => 1, close: jest.fn() });
      component.cancel();
      fixture.detectChanges();

      expect(dialog.open).toHaveBeenCalled();
      expect(component.form.controls.employerName.value).toBe('Petróleos del Golfo');
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('keeps the draft when Cancel is not confirmed', () => {
      component.form.controls.employerName.setValue('Otra empresa');
      dialog.open.mockReturnValueOnce({ afterClosed: () => of(false), getState: () => 1, close: jest.fn() });
      component.cancel();
      expect(component.form.controls.employerName.value).toBe('Otra empresa');
    });
  });

  describe('risk preview', () => {
    beforeEach(() => {
      create();
      load();
    });

    it('asks the backend once the pair settles and marks the result as a preview', fakeAsync(() => {
      chooseClass();
      expect(text()).toContain('Calculating the risk…');
      tick(249);
      http.expectNone((request) => request.url === RISK);
      tick(1);
      previewRequest('336110').flush(riskResult());
      fixture.detectChanges();

      expect(text()).toContain('Preview, not saved');
      expect(text()).toContain('Medium risk');
    }));

    it('drops a preview for a pair that is no longer on screen', fakeAsync(() => {
      chooseClass();
      tick(250);
      const first = previewRequest('336110');

      chooseClass(industryClass({ id: 211111, code: '211111', name: 'Extracción de petróleo' }));
      expect(first.cancelled).toBe(true);
      tick(250);
      previewRequest('211111').flush(riskResult({ risk: riskProfile({ overallRisk: 'LOW' }) }));
      fixture.detectChanges();
      expect(text()).toContain('Low risk');
    }));

    it('debounces quick changes into one request', fakeAsync(() => {
      chooseClass();
      tick(100);
      chooseClass(industryClass({ id: 211111, code: '211111', name: 'Extracción de petróleo' }));
      tick(250);
      previewRequest('211111').flush(riskResult());
      http.expectNone((request) => request.url === RISK);
    }));

    it('goes back to the committed risk without a request when the committed pair returns', fakeAsync(() => {
      chooseClass();
      tick(250);
      previewRequest('336110').flush(riskResult());
      chooseClass(industryClass());
      tick(250);
      http.expectNone((request) => request.url === RISK);
      fixture.detectChanges();
      expect(text()).toContain('Saved');
    }));

    it('reports a failed preview and retries it', fakeAsync(() => {
      chooseClass();
      tick(250);
      previewRequest('336110').flush(failureBody('error.msg.economic.activity.risk.policy.unavailable', 503), {
        status: 503,
        statusText: 'Unavailable'
      });
      fixture.detectChanges();
      expect(text()).toContain('The risk policy is not configured, so the risk cannot be calculated.');

      component.retryPreview();
      fixture.detectChanges();
      tick(250);
      previewRequest('336110').flush(riskResult());
      fixture.detectChanges();
      expect(text()).toContain('Preview, not saved');
    }));
  });

  describe('congruence', () => {
    const incompatible = congruence({ status: 'INCOMPATIBLE', ok: false, acknowledged: false });

    function showIncompatiblePreview(template = activityTemplate()): void {
      create();
      load(savedActivity(), template);
      chooseClass();
      tick(250);
      previewRequest('336110').flush(riskResult({ congruence: incompatible }));
      fixture.detectChanges();
    }

    it('asks to review an incompatible pair', fakeAsync(() => {
      showIncompatiblePreview();
      expect(text()).toContain('Review the congruence');
      expect(text()).toContain(
        'The occupation “Ingenieros en sistemas y en informática” is not usually compatible with the activity “Fabricación de automóviles y camionetas”.'
      );
      expect(element.querySelector('[data-testid="congruence-confirm"]')).not.toBeNull();
    }));

    it('never presents a pair without a rule as compatible', fakeAsync(() => {
      create();
      load();
      chooseClass();
      tick(250);
      previewRequest('336110').flush(riskResult({ congruence: congruence({ status: 'NO_RULE', ok: null }) }));
      fixture.detectChanges();
      expect(text()).toContain('No congruence rule exists for this pair, so it has not been confirmed as compatible.');
    }));

    it('stops Save while blocking applies to the unconfirmed pair', fakeAsync(() => {
      showIncompatiblePreview(activityTemplate({ congruenceBlocking: true }));
      expect(component.blockedByCongruence()).toBe(true);
      expect(saveButton().disabled).toBe(true);
      expect(text()).toContain('The economic activity cannot be saved until this pair is confirmed.');
    }));

    it('keeps a confirmation of the draft pair as a proposal for the save at the same version', fakeAsync(() => {
      showIncompatiblePreview();
      (element.querySelector('[data-testid="congruence-confirm"]') as HTMLButtonElement).click();

      const request = http.expectOne(`${BASE}/congruence-acknowledgement`);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ expectedVersion: 3, occupationId: 2271, industryClassCode: '336110' });
      expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f]{32}$/);
      request.flush({
        commandId: 11,
        resourceId: CLIENT_ID,
        clientId: CLIENT_ID,
        changes: { version: 3, proposed: true, congruence: { ...incompatible, acknowledged: true } }
      });
      fixture.detectChanges();
      tick(250);
      previewRequest('336110').flush(riskResult({ congruence: { ...incompatible, acknowledged: true } }));
      http.expectNone(BASE);
      fixture.detectChanges();

      expect(text()).toContain('Pair confirmed. Save the changes to apply it.');
      expect(text()).toContain('Incompatible pair confirmed as correct.');
      expect(component.activity()?.version).toBe(3);

      saveButton().click();
      expect(http.expectOne({ method: 'PUT', url: BASE }).request.body.expectedVersion).toBe(3);
      flush();
    }));

    it('reloads the activity after confirming the committed pair', fakeAsync(() => {
      const committedIncompatible = savedActivity({ congruence: incompatible });
      create();
      load(committedIncompatible);
      expect(text()).toContain('Review the congruence');

      component.acknowledge();
      http.expectOne(`${BASE}/congruence-acknowledgement`).flush({
        commandId: 12,
        resourceId: CLIENT_ID,
        changes: { version: 4, congruence: { ...incompatible, acknowledged: true } }
      });
      http.expectOne(BASE).flush(savedActivity({ version: 4, congruence: { ...incompatible, acknowledged: true } }));
      fixture.detectChanges();

      expect(component.activity()?.version).toBe(4);
      expect(completeness.refresh).toHaveBeenCalled();
      expect(text()).toContain('Pair confirmed as correct.');
      flush();
    }));

    it('does not show a confirmation waiting for a checker as done', fakeAsync(() => {
      showIncompatiblePreview(
        activityTemplate({
          capabilities: { ...activityTemplate().capabilities, acknowledgementRequiresApproval: true }
        })
      );
      expect(text()).toContain('Your confirmation will be sent for approval.');
      component.acknowledge();
      http.expectOne(`${BASE}/congruence-acknowledgement`).flush({ commandId: 13, rollbackTransaction: true });
      fixture.detectChanges();

      expect(pendingApproval.notify).toHaveBeenCalled();
      expect(text()).toContain('The confirmation of this pair is waiting for approval.');
      expect(text()).not.toContain('Incompatible pair confirmed as correct.');
      expect(element.querySelector('[data-testid="congruence-confirm"]')).toBeNull();
    }));

    it('drops the confirmation state when the pair changes', fakeAsync(() => {
      showIncompatiblePreview();
      chooseClass(industryClass({ id: 211111, code: '211111', name: 'Extracción de petróleo' }));
      fixture.detectChanges();
      expect(component.congruence()).toBeNull();
      tick(250);
      previewRequest('211111').flush(riskResult());
      fixture.detectChanges();
      expect(text()).not.toContain('Review the congruence');
    }));

    it('hides Confirm without the acknowledge permission', fakeAsync(() => {
      showIncompatiblePreview(activityTemplate({ permissions: { read: true, update: true, acknowledge: false } }));
      expect(element.querySelector('[data-testid="congruence-confirm"]')).toBeNull();
      expect(text()).toContain('You do not have permission to confirm this pair.');
    }));
  });

  describe('saving', () => {
    beforeEach(() => {
      create();
      load();
      component.form.patchValue({ employerName: '  Nueva Empresa  ', workPhone: '5598765432', seniorityId: null });
      component.form.markAsDirty();
      fixture.detectChanges();
    });

    it('sends the draft once, then reloads the committed activity and the file completeness', () => {
      saveButton().click();
      component.save();
      fixture.detectChanges();

      const request = http.expectOne({ method: 'PUT', url: BASE });
      expect(request.request.body).toEqual({
        expectedVersion: 3,
        occupationId: 2271,
        industryClassCode: '211112',
        employerName: 'Nueva Empresa',
        seniorityId: null,
        workPhone: '5598765432',
        economicDependents: 2
      });
      expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f]{32}$/);
      expect(saveButton().disabled).toBe(true);
      expect(saveButton().textContent).toContain('Saving…');

      request.flush({ commandId: 20, clientId: CLIENT_ID, resourceId: CLIENT_ID, changes: { version: 4 } });
      fixture.detectChanges();
      // The form stays locked until the read shows the saved values, so nothing typed now is lost.
      expect(component.form.disabled).toBe(true);
      expect(saveButton().disabled).toBe(true);
      http
        .expectOne(BASE)
        .flush(
          savedActivity({ version: 4, employerName: 'Nueva Empresa', workPhone: '5598765432', seniorityId: null })
        );
      fixture.detectChanges();

      expect(component.dirty()).toBe(false);
      expect(component.form.enabled).toBe(true);
      expect(completeness.refresh).toHaveBeenCalledTimes(1);
      expect(pendingApproval.notify).not.toHaveBeenCalled();
      expect(text()).toContain('The economic activity was saved.');
    });

    it('keeps the committed values while a change waits for a checker', () => {
      component.save();
      http.expectOne({ method: 'PUT', url: BASE }).flush({ commandId: 21, rollbackTransaction: true });
      fixture.detectChanges();

      expect(pendingApproval.notify).toHaveBeenCalledWith({ commandId: 21, rollbackTransaction: true });
      expect(component.form.controls.employerName.value).toBe('Petróleos del Golfo');
      expect(component.updatePending()).toBe(true);
      expect(text()).toContain('A change of the economic activity is waiting for approval.');
      expect(completeness.refresh).not.toHaveBeenCalled();
    });

    it('repeats an unanswered save with the same key and a changed one with a new key', () => {
      component.save();
      const first = http.expectOne({ method: 'PUT', url: BASE });
      const key = first.request.headers.get('Idempotency-Key');
      first.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      fixture.detectChanges();
      expect(text()).toContain('The result is unknown. Save again');
      expect(component.form.controls.employerName.value).toBe('  Nueva Empresa  ');

      component.save();
      const retry = http.expectOne({ method: 'PUT', url: BASE });
      expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
      retry.flush({}, { status: 504, statusText: 'Gateway Timeout' });

      component.form.controls.employerName.setValue('Otra');
      fixture.detectChanges();
      component.save();
      const changed = http.expectOne({ method: 'PUT', url: BASE });
      expect(changed.request.headers.get('Idempotency-Key')).not.toBe(key);
      changed.flush({ commandId: 22, resourceId: CLIENT_ID, changes: { version: 4 } });
      http.expectOne(BASE).flush(savedActivity({ version: 4, employerName: 'Otra' }));
    });

    it('treats a command id with a committed version as saved, not as pending', () => {
      component.save();
      http
        .expectOne({ method: 'PUT', url: BASE })
        .flush({ commandId: 23, resourceId: CLIENT_ID, changes: { version: 4 } });
      http.expectOne(BASE).flush(savedActivity({ version: 4 }));
      expect(pendingApproval.notify).not.toHaveBeenCalled();
    });

    it('reloads after a conflict but keeps the draft and never retries by itself', () => {
      component.save();
      http
        .expectOne({ method: 'PUT', url: BASE })
        .flush(failureBody('error.msg.economic.activity.version.stale', 409), { status: 409, statusText: 'Conflict' });
      http.expectOne(BASE).flush(savedActivity({ version: 5, lastModifiedByUsername: 'ana' }));
      fixture.detectChanges();

      expect(component.activity()?.version).toBe(5);
      expect(component.form.controls.employerName.value).toBe('  Nueva Empresa  ');
      expect(text()).toContain('Someone else changed this economic activity.');
      expect(text()).toContain('· ana');
      http.expectNone({ method: 'PUT', url: BASE });

      component.save();
      expect(http.expectOne({ method: 'PUT', url: BASE }).request.body.expectedVersion).toBe(5);
    });

    it('marks the fields the backend rejected', () => {
      component.save();
      http
        .expectOne({ method: 'PUT', url: BASE })
        .flush(validationError('error.msg.economic.activity.work.phone.invalid'), {
          status: 400,
          statusText: 'Bad Request'
        });
      fixture.detectChanges();

      expect(component.form.controls.workPhone.getError('server')).toBe(
        'errors.economicActivity.save.fields.workPhone'
      );
      expect(text()).toContain('The work phone was rejected.');
      expect(text()).toContain('Some values were rejected. Review the highlighted fields.');
      expect(saveButton().disabled).toBe(true);

      component.form.controls.workPhone.setValue('5598765431');
      fixture.detectChanges();
      expect(component.form.controls.workPhone.getError('server')).toBeNull();
    });

    it('explains a refused save', () => {
      component.save();
      http
        .expectOne({ method: 'PUT', url: BASE })
        .flush(failureBody('error.msg.economic.activity.congruence.not.acknowledged', 403), {
          status: 403,
          statusText: 'Forbidden'
        });
      fixture.detectChanges();
      expect(text()).toContain('Confirm the occupation and activity pair before saving.');
    });

    it('tells a failed reload apart from a failed save', () => {
      component.save();
      http
        .expectOne({ method: 'PUT', url: BASE })
        .flush({ commandId: 24, resourceId: CLIENT_ID, changes: { version: 4 } });
      http.expectOne(BASE).flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(text()).toContain('The change was saved, but the page could not load the result.');
      expect(component.refreshFailed()).toBe(true);
      expect(saveButton().disabled).toBe(true);
      expect(component.form.enabled).toBe(true);

      (element.querySelector('[data-testid="economic-activity-notice"] button') as HTMLButtonElement).click();
      http.expectOne(BASE).flush(savedActivity({ version: 4, employerName: 'Nueva Empresa', workPhone: '5598765432' }));
      fixture.detectChanges();
      expect(component.refreshFailed()).toBe(false);
    });
  });

  describe('legacy values', () => {
    beforeEach(() => create());

    it('shows the earlier values read only until a class is chosen', () => {
      load(newActivity());
      http.expectOne(`${BASE}/legacy`).flush(legacyValues());
      fixture.detectChanges();

      const panel = element.querySelector('[data-testid="legacy-panel"]');
      expect(panel?.textContent).toContain('Minería');
      expect(panel?.textContent).toContain('These values have no approved mapping to the new catalogs.');
      expect(element.querySelector('[data-testid="legacy-apply"]')).toBeNull();
      expect(component.form.controls.industryClassCode.value).toBeNull();

      chooseClass();
      expect(element.querySelector('[data-testid="legacy-panel"]')).toBeNull();
    });

    it('copies an approved mapping into the form without saving it', () => {
      load(newActivity());
      http
        .expectOne(`${BASE}/legacy`)
        .flush(legacyValues({ status: 'MAPPED', occupationId: 2271, industryClassCode: '211112' }));
      fixture.detectChanges();

      (element.querySelector('[data-testid="legacy-apply"]') as HTMLButtonElement).click();
      expect(component.form.getRawValue().industryClassCode).toBe('211112');
      expect(component.form.getRawValue().occupationId).toBe(2271);
      expect(component.hasUnsavedChanges()).toBe(true);

      resolvePickers();
      expect(element.querySelector('[data-testid="summary-activity"]')?.textContent).toContain(
        'Extracción de gas natural no asociado'
      );
      http.expectNone({ method: 'PUT', url: BASE });
    });

    it('keeps a class chosen while the mapped values are still being read', () => {
      load(newActivity());
      http
        .expectOne(`${BASE}/legacy`)
        .flush(legacyValues({ status: 'MAPPED', occupationId: 2271, industryClassCode: '211112' }));
      fixture.detectChanges();

      (element.querySelector('[data-testid="legacy-apply"]') as HTMLButtonElement).click();
      const mapped = http.expectOne('/industry-catalog/classes/211112');
      chooseClass();
      expect(mapped.cancelled).toBe(true);
      http.expectOne('/occupations/id/2271').flush(occupation());
      fixture.detectChanges();

      expect(component.form.getRawValue().industryClassCode).toBe('336110');
      expect(component.selectedClass()?.code).toBe('336110');
    });

    it('does not read the earlier values once a class is saved', () => {
      load();
      http.expectNone(`${BASE}/legacy`);
    });
  });

  describe('a draft left by client creation', () => {
    const value: EconomicActivityValue = {
      occupationId: 2271,
      industryClassCode: '211112',
      employerName: 'Pemex',
      seniorityId: null,
      workPhone: '',
      economicDependents: null
    };
    const KEY = 'a'.repeat(32);

    function keepDraft(failure: 'uncertain' | 'failed' = 'uncertain'): void {
      TestBed.inject(EconomicActivityDraftStore).keep(CLIENT_ID, {
        value,
        failure,
        idempotencyKey: KEY,
        request: toUpdate(value, 0)
      });
    }

    it('restores it at once with the reason and repeats an unanswered save with its key', () => {
      keepDraft();
      create();
      load(newActivity());
      http.expectOne(`${BASE}/legacy`).flush(legacyValues({ status: 'NO_DATA', fields: [] }));
      fixture.detectChanges();

      // Restored before the catalog details arrive, so the unsaved-changes guard already applies.
      expect(component.form.controls.employerName.value).toBe('Pemex');
      expect(component.hasUnsavedChanges()).toBe(true);
      expect(text()).toContain('The economic activity entered while creating the client was not saved.');
      expect(text()).toContain('The result is unknown.');

      resolvePickers();
      component.save();
      const retry = http.expectOne({ method: 'PUT', url: BASE });
      expect(retry.request.body).toEqual(toUpdate(value, 0));
      expect(retry.request.headers.get('Idempotency-Key')).toBe(KEY);
    });

    it('keeps what the user types while the catalog details are read', () => {
      keepDraft('failed');
      create();
      load(newActivity());
      http.expectOne(`${BASE}/legacy`).flush(legacyValues({ status: 'NO_DATA', fields: [] }));
      fixture.detectChanges();

      component.form.controls.employerName.setValue('Pemex Exploración');
      resolvePickers();

      expect(component.form.controls.employerName.value).toBe('Pemex Exploración');
      expect(component.selectedOccupation()?.id).toBe(2271);
    });

    it('uses a new key when the activity changed since the creation save', () => {
      keepDraft();
      create();
      // Someone else saved version 3 meanwhile, with other values.
      load(savedActivity({ employerName: 'Otra empresa' }));
      fixture.detectChanges();
      expect(component.form.controls.employerName.value).toBe('Pemex');

      component.save();
      const save = http.expectOne({ method: 'PUT', url: BASE });
      expect(save.request.body).toEqual(toUpdate(value, 3));
      expect(save.request.headers.get('Idempotency-Key')).not.toBe(KEY);
    });

    it('stays stored while the tab is read only', () => {
      keepDraft();
      create();
      load(
        newActivity(),
        activityTemplate({ capabilities: { ...activityTemplate().capabilities, catalogAvailable: false } })
      );
      http.expectOne(`${BASE}/legacy`).flush(legacyValues({ status: 'NO_DATA', fields: [] }));
      fixture.detectChanges();

      expect(component.form.controls.employerName.value).not.toBe('Pemex');
      expect(component.dirty()).toBe(false);
      expect(TestBed.inject(EconomicActivityDraftStore).take(CLIENT_ID)?.value).toEqual(value);
    });
  });

  it('updates under an OnPush parent once responses arrive', () => {
    const host = TestBed.createComponent(OnPushHostComponent);
    const appRef = TestBed.inject(ApplicationRef);
    host.detectChanges();
    http.expectOne(`${BASE}/template`).flush(activityTemplate());
    http.expectOne(BASE).flush(savedActivity());
    // Nothing marks the OnPush parent; the tab's own state must bring the update.
    appRef.tick();
    host.detectChanges();

    const root: HTMLElement = host.nativeElement;
    expect(root.querySelector('[data-testid="summary-activity"]')?.textContent).toContain(
      'Extracción de gas natural no asociado'
    );
  });
});
