/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import { TimeoutError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import {
  economicActivityGuard,
  economicActivityReadable,
  hasEconomicActivityPermission
} from './economic-activity-access';
import { EconomicActivityDraftStore } from './economic-activity-draft.store';
import {
  completeSelectionValidator,
  createEconomicActivityForm,
  formatPhone,
  formValueOf,
  phoneDigits,
  sameValue,
  toUpdate
} from './economic-activity-form';
import { isLegacyActivityColumn } from './economic-activity-legacy-columns';
import { fieldErrors, newIdempotencyKey, writeFailure, writeOutcome } from './economic-activity-write';
import { CLIENT_ID, failureBody, savedActivity, validationError } from './economic-activity.fixtures';

function httpError(status: number, body: unknown = null): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body });
}

describe('economic activity form', () => {
  it('maps the committed activity to the form and back to the update body', () => {
    const value = formValueOf(savedActivity());
    expect(value).toEqual({
      occupationId: 2271,
      industryClassCode: '211112',
      employerName: 'Petróleos del Golfo',
      seniorityId: 32,
      workPhone: '5512345678',
      economicDependents: 2
    });
    expect(toUpdate({ ...value, employerName: '  ', workPhone: '' }, 3)).toEqual({
      expectedVersion: 3,
      occupationId: 2271,
      industryClassCode: '211112',
      employerName: null,
      seniorityId: 32,
      workPhone: null,
      economicDependents: 2
    });
  });

  it('ignores surrounding spaces when telling a change apart', () => {
    const value = formValueOf(savedActivity());
    expect(sameValue(value, { ...value, employerName: ' Petróleos del Golfo ' })).toBe(true);
    expect(sameValue(value, { ...value, economicDependents: 3 })).toBe(false);
  });

  it('validates the work fields like the backend', () => {
    const form = createEconomicActivityForm();
    form.controls.employerName.setValue('😀'.repeat(120));
    expect(form.controls.employerName.valid).toBe(true);
    form.controls.employerName.setValue('a'.repeat(121));
    expect(form.controls.employerName.hasError('maxCodePoints')).toBe(true);

    form.controls.workPhone.setValue('551234567');
    expect(form.controls.workPhone.hasError('workPhone')).toBe(true);
    form.controls.workPhone.setValue('5512345678');
    expect(form.controls.workPhone.valid).toBe(true);

    for (const bad of [
      -1,
      21,
      2.5,
      Number.NaN
    ]) {
      form.controls.economicDependents.setValue(bad);
      expect(form.controls.economicDependents.hasError('dependents')).toBe(true);
    }
    form.controls.economicDependents.setValue(20);
    expect(form.controls.economicDependents.valid).toBe(true);
  });

  it('asks for both selections once anything is entered in the creation step', () => {
    const form = createEconomicActivityForm();
    form.addValidators(completeSelectionValidator);
    form.updateValueAndValidity();
    expect(form.valid).toBe(true);

    form.controls.employerName.setValue('Pemex');
    expect(form.hasError('selectionIncomplete')).toBe(true);
    form.patchValue({ occupationId: 2271, industryClassCode: '211112' });
    expect(form.valid).toBe(true);
  });

  it('groups phone digits for display and keeps every typed digit', () => {
    expect(formatPhone('5512345678')).toBe('551 234 5678');
    expect(formatPhone('5512')).toBe('551 2');
    expect(phoneDigits('(55) 1234-5678 9')).toBe('55123456789');
  });
});

describe('economic activity writes', () => {
  it('recognises a committed write, a write waiting for a checker and an unclear answer', () => {
    expect(writeOutcome({ commandId: 1, resourceId: CLIENT_ID, changes: { version: 4 } }, CLIENT_ID)).toBe('committed');
    expect(writeOutcome({ commandId: 1, rollbackTransaction: true }, CLIENT_ID)).toBe('pending');
    expect(writeOutcome({ commandId: 1 }, CLIENT_ID)).toBe('pending');
    expect(writeOutcome({ commandId: 1, resourceId: CLIENT_ID }, CLIENT_ID)).toBe('uncertain');
    expect(writeOutcome({ resourceId: 8, changes: { version: 4 } }, CLIENT_ID)).toBe('uncertain');
    expect(writeOutcome(null, CLIENT_ID)).toBe('uncertain');
  });

  it('classifies failures from the codes the backend sends', () => {
    expect(writeFailure(httpError(409, failureBody('error.msg.economic.activity.version.stale', 409)))).toBe('stale');
    expect(
      writeFailure(httpError(403, failureBody('error.msg.economic.activity.congruence.not.acknowledged', 403)))
    ).toBe('blocked');
    expect(writeFailure(httpError(403, failureBody('error.msg.economic.activity.client.ineligible', 400)))).toBe(
      'ineligible'
    );
    expect(writeFailure(httpError(400, validationError('error.msg.economic.activity.work.phone.invalid')))).toBe(
      'invalid'
    );
    expect(writeFailure(httpError(403))).toBe('forbidden');
    expect(writeFailure(httpError(404))).toBe('notFound');
    expect(writeFailure(httpError(0))).toBe('uncertain');
    expect(writeFailure(httpError(502))).toBe('uncertain');
    expect(writeFailure(new TimeoutError())).toBe('uncertain');
    expect(writeFailure(httpError(422))).toBe('failed');
  });

  it('maps field codes in errors[] to form controls', () => {
    const error = httpError(
      400,
      validationError('error.msg.economic.activity.work.phone.invalid', 'error.msg.economic.activity.class.invalid')
    );
    expect(fieldErrors(error)).toEqual({
      workPhone: 'errors.economicActivity.save.fields.workPhone',
      industryClassCode: 'errors.economicActivity.save.fields.industryClassCode'
    });
  });

  it('makes a fresh 32-character key for each new write', () => {
    const key = newIdempotencyKey();
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(newIdempotencyKey()).not.toBe(key);
  });
});

describe('economic activity access', () => {
  const original = environment.enableEconomicActivity;
  let permissions: string[];

  beforeEach(() => {
    permissions = ['READ_CLIENTECONOMICACTIVITY'];
    environment.enableEconomicActivity = true;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
  });

  afterEach(() => (environment.enableEconomicActivity = original));

  function guard(clientId = '7'): boolean | UrlTree {
    const route = { parent: { paramMap: convertToParamMap({ clientId }) } } as never;
    return TestBed.runInInjectionContext(() => economicActivityGuard(route, {} as never)) as boolean | UrlTree;
  }

  it('treats ALL_FUNCTIONS and ALL_FUNCTIONS_READ like Fineract', () => {
    expect(hasEconomicActivityPermission(['ALL_FUNCTIONS'], 'UPDATE_CLIENTECONOMICACTIVITY')).toBe(true);
    expect(hasEconomicActivityPermission(['ALL_FUNCTIONS_READ'], 'READ_CLIENTECONOMICACTIVITY')).toBe(true);
    expect(hasEconomicActivityPermission(['ALL_FUNCTIONS_READ'], 'UPDATE_CLIENTECONOMICACTIVITY')).toBe(false);
  });

  it('opens the tab for readers of an enabled deployment', () => {
    expect(guard()).toBe(true);
  });

  it('sends others to the General tab', () => {
    permissions = [];
    expect(TestBed.inject(Router).serializeUrl(guard() as UrlTree)).toBe('/clients/7/general');
    permissions = ['READ_CLIENTECONOMICACTIVITY'];
    environment.enableEconomicActivity = false;
    expect(economicActivityReadable(TestBed.inject(AuthenticationService))).toBe(false);
    expect(TestBed.inject(Router).serializeUrl(guard() as UrlTree)).toBe('/clients/7/general');
  });

  it('rejects a malformed client id', () => {
    expect(TestBed.inject(Router).serializeUrl(guard('abc') as UrlTree)).toBe('/clients');
  });
});

describe('EconomicActivityDraftStore', () => {
  let credentials: { userId: number; sessionId: string };
  const settings = { server: 'https://bank.example', tenantIdentifier: 'default' };

  beforeEach(() => {
    credentials = { userId: 1, sessionId: 'a' };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } },
        { provide: SettingsService, useValue: settings }
      ]
    });
  });

  const draft = {
    value: formValueOf(savedActivity()),
    failure: 'uncertain' as const,
    idempotencyKey: 'k'.repeat(32),
    request: toUpdate(formValueOf(savedActivity()), 0)
  };

  it('hands a draft to its client once', () => {
    const store = TestBed.inject(EconomicActivityDraftStore);
    store.keep(CLIENT_ID, draft);
    expect(store.take(8)).toBeNull();
    expect(store.take(CLIENT_ID)).toEqual(draft);
    expect(store.take(CLIENT_ID)).toBeNull();
  });

  it('drops a draft from another session or tenant', () => {
    const store = TestBed.inject(EconomicActivityDraftStore);
    store.keep(CLIENT_ID, draft);
    credentials = { userId: 2, sessionId: 'b' };
    expect(store.take(CLIENT_ID)).toBeNull();

    credentials = { userId: 1, sessionId: 'a' };
    store.keep(CLIENT_ID, draft);
    settings.tenantIdentifier = 'other';
    expect(store.take(CLIENT_ID)).toBeNull();
    settings.tenantIdentifier = 'default';
  });
});

describe('legacy activity columns', () => {
  it('names only the replaced columns of the socioeconomic table', () => {
    expect(isLegacyActivityColumn('client_socioeconomic_information', 'occupation')).toBe(true);
    expect(isLegacyActivityColumn('client_socioeconomic_information', 'average_monthly_income')).toBe(false);
    expect(isLegacyActivityColumn('other_table', 'occupation')).toBe(false);
  });
});
