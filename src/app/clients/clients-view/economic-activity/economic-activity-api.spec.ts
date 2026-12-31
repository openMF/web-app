/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { environment } from 'environments/environment';
import { ClientEconomicActivityService, ClientRiskService } from './client-economic-activity.service';
import { ClientFileCompletenessComponent } from './client-file-completeness.component';
import { ClientFileCompleteness } from './client-file-completeness.scope';
import { CLIENT_ID } from './economic-activity.fixtures';
import { Completeness, EconomicActivityUpdate } from './economic-activity.models';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

function completeness(overrides: Partial<Completeness> = {}): Completeness {
  return {
    clientId: CLIENT_ID,
    personType: 'PERSON',
    percentage: 86,
    complete: 6,
    required: 7,
    fields: [],
    ...overrides
  };
}

describe('economic activity API', () => {
  let http: HttpTestingController;
  const original = environment.enableEconomicActivity;

  beforeEach(() => {
    environment.enableEconomicActivity = true;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ClientFileCompleteness,
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['READ_CLIENTECONOMICACTIVITY'] }) }
        }
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    environment.enableEconomicActivity = original;
  });

  describe('ClientEconomicActivityService', () => {
    it('reads without the cache and handles its own errors', () => {
      const api = TestBed.inject(ClientEconomicActivityService);
      api.get(CLIENT_ID).subscribe();
      api.template(CLIENT_ID).subscribe();
      api.legacy(CLIENT_ID).subscribe();
      api.completeness(CLIENT_ID).subscribe();
      for (const url of [
        '/clients/7/economic-activity',
        '/clients/7/economic-activity/template',
        '/clients/7/economic-activity/legacy',
        '/clients/7/completeness'
      ]) {
        const request = http.expectOne(url);
        expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
        expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
        request.flush({});
      }
    });

    it('sends writes with the given Idempotency-Key', () => {
      const api = TestBed.inject(ClientEconomicActivityService);
      const body: EconomicActivityUpdate = {
        expectedVersion: 0,
        occupationId: 2271,
        industryClassCode: '211112',
        employerName: null,
        seniorityId: null,
        workPhone: null,
        economicDependents: null
      };
      api.update(CLIENT_ID, body, 'key-1').subscribe();
      api
        .acknowledgeCongruence(
          CLIENT_ID,
          { expectedVersion: 0, occupationId: 2271, industryClassCode: '211112' },
          'key-2'
        )
        .subscribe();

      const put = http.expectOne({ method: 'PUT', url: '/clients/7/economic-activity' });
      expect(put.request.body).toEqual(body);
      expect(put.request.headers.get('Idempotency-Key')).toBe('key-1');
      put.flush({});
      const post = http.expectOne({ method: 'POST', url: '/clients/7/economic-activity/congruence-acknowledgement' });
      expect(post.request.headers.get('Idempotency-Key')).toBe('key-2');
      post.flush({});
    });

    it('lists the active seniority values in order', () => {
      let options: unknown;
      TestBed.inject(ClientEconomicActivityService)
        .seniorityOptions()
        .subscribe((value) => (options = value));
      http.expectOne('/codes').flush([
        { id: 1, name: 'Gender' },
        { id: 40, name: 'EMPLOYMENT_SENIORITY' }
      ]);
      http.expectOne('/codes/40/codevalues').flush([
        { id: 33, name: 'Más de 10 años', position: 3, active: true },
        { id: 31, name: 'Menos de 1 año', position: 1, active: true },
        { id: 34, name: 'Retirado', position: 4, active: false },
        { id: 32, name: 'De 1 a 10 años', position: 2, active: true }
      ]);
      expect(options).toEqual([
        { id: 31, name: 'Menos de 1 año' },
        { id: 32, name: 'De 1 a 10 años' },
        { id: 33, name: 'Más de 10 años' }
      ]);
    });

    it('offers no seniority values when the code does not exist', () => {
      let options: unknown;
      TestBed.inject(ClientEconomicActivityService)
        .seniorityOptions()
        .subscribe((value) => (options = value));
      http.expectOne('/codes').flush([{ id: 1, name: 'Gender' }]);
      expect(options).toEqual([]);
    });
  });

  describe('ClientRiskService', () => {
    it('asks for a preview of the pair on screen', () => {
      TestBed.inject(ClientRiskService).preview(CLIENT_ID, 2271, '211112').subscribe();
      const request = http.expectOne((candidate) => candidate.url === '/clients/7/risk-profile');
      expect(request.request.params.get('preview')).toBe('true');
      expect(request.request.params.get('occupationId')).toBe('2271');
      expect(request.request.params.get('industryClassCode')).toBe('211112');
      request.flush({});
    });
  });

  describe('ClientFileCompleteness', () => {
    it('reads once per client and again only when refreshed', () => {
      const scope = TestBed.inject(ClientFileCompleteness);
      scope.setClient(CLIENT_ID);
      TestBed.tick();
      http.expectOne('/clients/7/completeness').flush(completeness());
      scope.setClient(CLIENT_ID);
      TestBed.tick();
      http.expectNone('/clients/7/completeness');
      expect(scope.state().value?.percentage).toBe(86);

      scope.refresh();
      TestBed.tick();
      expect(scope.state()).toEqual(expect.objectContaining({ loading: true, value: completeness() }));
      http.expectOne('/clients/7/completeness').flush(completeness({ percentage: 100, complete: 7 }));
      expect(scope.state().value?.percentage).toBe(100);
    });

    it('drops the answer for a client the view no longer shows', () => {
      const scope = TestBed.inject(ClientFileCompleteness);
      scope.setClient(CLIENT_ID);
      TestBed.tick();
      const first = http.expectOne('/clients/7/completeness');
      scope.setClient(8);
      TestBed.tick();
      expect(first.cancelled).toBe(true);
      http.expectOne('/clients/8/completeness').flush(completeness({ clientId: 8 }));
      expect(scope.state().clientId).toBe(8);
    });

    it('sends nothing when the deployment does not use economic activity', () => {
      environment.enableEconomicActivity = false;
      const scope = TestBed.runInInjectionContext(() => new ClientFileCompleteness());
      scope.setClient(CLIENT_ID);
      TestBed.tick();
      expect(scope.enabled).toBe(false);
      http.expectNone('/clients/7/completeness');
    });
  });
});

@Component({
  imports: [ClientFileCompletenessComponent],
  providers: [ClientFileCompleteness],
  template: '<mifosx-client-file-completeness></mifosx-client-file-completeness>'
})
class CompletenessHostComponent {}

describe('ClientFileCompletenessComponent', () => {
  let http: HttpTestingController;
  const original = environment.enableEconomicActivity;

  beforeEach(() => {
    environment.enableEconomicActivity = true;
    TestBed.configureTestingModule({
      imports: [
        CompletenessHostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (environment.enableEconomicActivity = original));

  function render(body: Completeness | null, status = 200): HTMLElement {
    const fixture = TestBed.createComponent(CompletenessHostComponent);
    fixture.debugElement.children[0].injector.get(ClientFileCompleteness).setClient(CLIENT_ID);
    fixture.detectChanges();
    const request = http.expectOne('/clients/7/completeness');
    if (status === 200) request.flush(body);
    else request.flush(null, { status, statusText: 'Error' });
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('shows the backend percentage as a progress bar', () => {
    const element = render(completeness());
    const bar = element.querySelector('[role="progressbar"]');
    expect(element.textContent).toContain('Client file');
    expect(element.textContent).toContain('86 %');
    expect(element.textContent).toContain('6 of 7 required fields');
    expect(bar?.getAttribute('aria-valuenow')).toBe('86');
    expect(bar?.getAttribute('aria-valuetext')).toBe('86 % complete, 6 of 7 required fields');
  });

  it('says unavailable instead of 0 % when the backend cannot compute it', () => {
    const element = render(completeness({ percentage: null }));
    expect(element.textContent).toContain('Unavailable');
    expect(element.textContent).not.toContain('0 %');
    expect(element.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('stays hidden when the read fails', () => {
    const element = render(null, 403);
    expect(element.textContent?.trim()).toBe('');
  });
});
