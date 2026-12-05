/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { TellerAmlScreeningComponent } from './teller-aml-screening.component';
import { TellerAmlScreening, TellerAmlService, TellerAmlTransaction } from './teller-aml.service';
import { TELLER_AML_POSTING_AVAILABLE } from './teller-aml-posting';

const path = '/v2/base-teller/aml/screenings';
const reference = '2fc4ede5-c1d4-4f50-a494-6bf50850c03e';
const input: TellerAmlTransaction = {
  operation: 'DEPOSIT',
  clientId: 41,
  accountId: 54,
  method: 'CASH',
  paymentTypeId: 1,
  amount: '300000.00',
  currency: 'MXN',
  transactionDate: '2026-12-04'
};

function result(partial: Partial<TellerAmlScreening> = {}): TellerAmlScreening {
  return {
    correlationId: reference,
    decision: 'ALLOW',
    reason: 'SCREENED_CLEAR',
    policyVersion: 'synthetic-v1',
    screenedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    escalationRequired: false,
    ...partial
  };
}

describe('Teller AML screening', () => {
  let fixture: ComponentFixture<TellerAmlScreeningComponent>;
  let http: HttpTestingController;
  let permissions: string[];
  let scope: { tenantIdentifier: string; baseServerUrl: string };

  beforeEach(() => {
    permissions = [
      'CREATE_BASE_TELLER_AML',
      'READ_BASE_TELLER_AML'
    ];
    scope = { tenantIdentifier: 'tenant-a', baseServerUrl: 'test-api' };
    TestBed.configureTestingModule({
      imports: [
        TellerAmlScreeningComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 33, permissions }) } },
        { provide: SettingsService, useValue: scope }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TellerAmlScreeningComponent);
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  function screen(transaction = input) {
    fixture.componentRef.setInput('transaction', transaction);
    fixture.detectChanges();
  }

  it.each([
    'ALLOW',
    'ALERT',
    'BLOCK',
    'REVIEW_REQUIRED',
    'UNAVAILABLE'
  ] as const)('renders the backend %s decision without granting financial authorization', (decision) => {
    screen();
    http.expectOne(path).flush(result({ decision }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-aml-decision]')?.dataset.amlDecision).toBe(decision);
    expect(TELLER_AML_POSTING_AVAILABLE).toBe(false);
  });

  it('sends the supplied client, account, date, payment type and exact BigDecimal', () => {
    screen({ ...input, method: 'CHECK', paymentTypeId: 8 });
    const request = http.expectOne(path);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toContain('"amount":300000.00');
    expect(JSON.parse(request.request.body)).toEqual({
      transaction: { ...input, method: 'CHECK', paymentTypeId: 8, amount: 300000 },
      idempotencyKey: expect.stringMatching(/^[0-9a-f]{32}$/)
    });
    request.flush(result({ decision: 'BLOCK', reason: 'CONFIRMED_MATCH' }));
  });

  it.each([
    'amount',
    'clientId',
    'accountId',
    'method'
  ] as const)('cancels obsolete screenings when %s changes', (key) => {
    screen();
    const old = http.expectOne(path);
    screen({ ...input, [key]: { amount: '500000', clientId: 43, accountId: 82, method: 'CHECK' }[key] });
    expect(old.cancelled).toBe(true);
    http.expectOne(path).flush(result({ decision: 'BLOCK', reason: 'CONFIRMED_MATCH' }));
    expect(fixture.componentInstance.result().state).toBe('result');
  });

  it('does not render a response from a previous tenant', () => {
    screen();
    scope.tenantIdentifier = 'tenant-b';
    http.expectOne(path).flush(result());
    expect(fixture.componentInstance.result()).toEqual({ state: 'unavailable' });
  });

  it('times out and renders unavailable without retrying the request', fakeAsync(() => {
    screen();
    const request = http.expectOne(path);
    tick(15000);
    expect(request.cancelled).toBe(true);
    expect(fixture.componentInstance.result()).toEqual({ state: 'unavailable' });
  }));

  it('normalizes the native Jackson epoch-seconds representation', () => {
    screen();
    http.expectOne(path).flush({
      ...result(),
      screenedAt: 1796360400.125,
      expiresAt: (Date.now() + 60_000) / 1000
    });
    expect(fixture.componentInstance.result()).toMatchObject({
      screening: { screenedAt: new Date(1796360400125).toISOString() }
    });
  });

  it('expires a clear screening according to the backend timestamp', fakeAsync(() => {
    screen();
    http.expectOne(path).flush(result({ expiresAt: new Date(Date.now() + 1000).toISOString() }));
    tick(1000);
    expect(fixture.componentInstance.result().state).toBe('expired');
  }));

  it.each([
    null,
    {},
    { decision: 'ALLOW' }
  ])('fails closed for malformed success: %j', (body) => {
    screen();
    http.expectOne(path).flush(body);
    expect(fixture.componentInstance.result()).toEqual({ state: 'unavailable' });
  });

  it('maps representative evidence gaps to a compliance message', () => {
    screen();
    http.expectOne(path).flush(result({ decision: 'REVIEW_REQUIRED', reason: 'PARTY_EVIDENCE_INCOMPLETE' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('tellerAml.partiesIncomplete');
  });

  it.each([
    '299999.99',
    '300000.00',
    '499999.99',
    '500000.00'
  ])('renders the backend escalation decision at %s MXN', (amount) => {
    screen({ ...input, amount });
    http.expectOne(path).flush(result({ escalationRequired: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('tellerAml.escalationRequired');
  });

  it('does not call screening without AML permission', () => {
    permissions = ['DEPOSIT_SAVINGSACCOUNT'];
    screen();
    http.expectNone(path);
    expect(fixture.componentInstance.result()).toEqual({ state: 'permission' });
  });

  it('signals an authoritative permission denial', () => {
    screen();
    http.expectOne(path).flush({}, { status: 403, statusText: 'Forbidden' });
    expect(fixture.componentInstance.result()).toEqual({ state: 'permission' });
  });

  it('rejects a status response bound to a different reference', () => {
    const mismatch = jest.fn();
    TestBed.inject(TellerAmlService).status(reference).subscribe({ error: mismatch });
    http.expectOne(path + '/' + reference).flush(result({ correlationId: '2097ca2c-0d5e-48c4-9558-aa36fae771c4' }));
    expect(mismatch).toHaveBeenCalledTimes(1);
  });
});
