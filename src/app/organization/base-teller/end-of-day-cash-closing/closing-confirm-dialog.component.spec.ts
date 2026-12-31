/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import english from 'assets/translations/en-US.json';
import { ClosingConfirmDialogComponent } from './closing-confirm-dialog.component';
import { ClosingRecord, ClosingRequest } from './end-of-day-closing.models';
import { EndOfDayClosingComponent } from './end-of-day-closing.component';
import { EndOfDayClosingService } from './end-of-day-closing.service';

const PATH = '/v2/base-teller/end-of-day-closing';
const request: ClosingRequest = {
  cashierId: 3,
  businessDate: '2026-12-15',
  idempotencyKey: 'declaration-key',
  currencies: [
    { currencyCode: 'MXN', denominations: [], vouchers: '0', checks: [] },
    { currencyCode: 'USD', denominations: [], vouchers: '0', checks: [] }
  ]
};
const balance = (currencyCode: string, expectedTotal: string, shortage: string) => ({
  currencyCode,
  decimalPlaces: 2,
  denominations: [] as never[],
  checks: [] as never[],
  expectedTotal,
  shortage,
  expectedCash: expectedTotal,
  expectedChecks: '0',
  expectedVouchers: '0',
  coinTotal: '0',
  billTotal: '0',
  declaredCash: '0',
  selectedChecks: '0',
  vouchers: '0',
  declaredTotal: '0',
  overage: '0',
  reconciliationStatus: shortage === '0' ? 'BALANCED' : 'SHORTAGE'
});
/** The reported closing: 8,000 MXN expected and nothing declared, USD never used. */
const record = (status = 'PREVIEW', expected = '8000.000000'): ClosingRecord =>
  ({
    status,
    balancesByCurrency: [
      balance('MXN', expected, expected),
      balance('USD', '0', '0')
    ]
  }) as unknown as ClosingRecord;
const refused = (code: string) => JSON.stringify({ errors: [{ userMessageGlobalisationCode: code }] });

describe('ClosingConfirmDialogComponent', () => {
  let fixture: ComponentFixture<ClosingConfirmDialogComponent>;
  let http: HttpTestingController;
  const close = jest.fn();

  beforeEach(() => {
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [
        ClosingConfirmDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: { request, preview: record() } },
        { provide: MatDialogRef, useValue: { close, disableClose: false } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ username: 'teller' }) } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ClosingConfirmDialogComponent);
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  const text = () => (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  /** Currency, status and one labelled amount of each summary card. */
  const summary = (label: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('mat-card')).map((card) => {
      const row = Array.from(card.querySelectorAll('dt')).findIndex((term) => term.textContent === label);
      return [
        card.querySelector('h3')!.textContent,
        card.querySelector('strong')!.textContent,
        card.querySelectorAll('dd')[row].textContent
      ];
    });
  const accept = () => fixture.nativeElement.querySelector('mat-dialog-actions button:last-child') as HTMLButtonElement;
  const type = (control: string, value: string) => {
    const input = fixture.nativeElement.querySelector(`[formcontrolname=${control}]`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const authorize = (username = 'primary') => {
    type('username', username);
    type('credential', 'synthetic-key');
    accept().click();
    fixture.detectChanges();
  };
  const answerPreview = (latest = record()) => {
    http.expectOne(PATH + '/preview').flush(JSON.stringify(latest));
    fixture.detectChanges();
  };

  it('explains the mandatory authorization and shows an exact, unaggregated summary', () => {
    expect(text()).toContain(english.eod.authorizationRequired);
    expect(text()).toContain(english.eod.authorizationEligibility);
    expect(summary('Expected Total')).toEqual([
      [
        'MXN',
        'Shortage',
        '8,000.00'
      ],
      [
        'USD',
        'Balanced',
        '0.00'
      ]
    ]);
    expect(summary('Shortage').map((row) => row[2])).toEqual([
      '8,000.00',
      '0.00'
    ]);
    expect(accept().disabled).toBe(true);
  });

  it('checks the balances again, then completes the same declaration once', () => {
    authorize();
    accept().click();
    expect(text()).toContain(english.web1232.states.submitting);
    answerPreview();
    const sent = http.expectOne(PATH);
    expect(sent.request.body).toEqual({
      ...request,
      authorization: { username: 'primary', credential: 'synthetic-key' }
    });
    expect(fixture.componentInstance.form.controls.credential.value).toBe('');
    sent.flush(JSON.stringify(record('COMPLETED')));
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED' }));
  });

  it('asks for a new authorization when the balances changed and sends nothing meanwhile', () => {
    authorize();
    answerPreview(record('PREVIEW', '8500.000000'));
    http.expectNone(PATH);
    expect(text()).toContain(english.eod.balancesChanged);
    expect(summary('Expected Total')[0]).toEqual([
      'MXN',
      'Shortage',
      '8,500.00'
    ]);
    expect(accept().disabled).toBe(true);
    expect(fixture.componentInstance.awaitingAuthorization).toBe(true);

    authorize();
    answerPreview(record('PREVIEW', '8500.000000'));
    http.expectOne(PATH).flush(JSON.stringify(record('COMPLETED', '8500.000000')));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps the closing open for another attempt after a refused authorization', () => {
    authorize();
    answerPreview();
    http
      .expectOne(PATH)
      .flush(refused('error.msg.base.teller.end.of.day.authorization.invalid'), { status: 403, statusText: '' });
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('[role=alert]') as HTMLElement;
    expect(alert.textContent).toContain(english.eod.invalidAuthorization);
    expect(alert.textContent).toContain(english.eod.authorizationRejected);
    expect(close).not.toHaveBeenCalled();
    expect(fixture.componentInstance.awaitingAuthorization).toBe(true);
    // A definite refusal is not an unknown outcome, so the balances are checked again.
    authorize();
    answerPreview();
    http.expectOne(PATH);
  });

  it('resends an unanswered completion with its key instead of previewing a closed register', () => {
    authorize();
    answerPreview();
    http.expectOne(PATH).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(text()).toContain(english.eod.network);
    expect(fixture.componentInstance.awaitingAuthorization).toBe(false);
    authorize();
    http.expectNone(PATH + '/preview');
    const again = http.expectOne(PATH);
    expect(again.request.body.idempotencyKey).toBe('declaration-key');
    again.flush(JSON.stringify(record('COMPLETED')));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps an unknown outcome unknown when the retry is refused', () => {
    authorize();
    answerPreview();
    http.expectOne(PATH).error(new ProgressEvent('error'));
    authorize();
    http
      .expectOne(PATH)
      .flush(refused('error.msg.base.teller.end.of.day.authorization.invalid'), { status: 403, statusText: '' });
    fixture.detectChanges();
    expect(text()).toContain(english.eod.invalidAuthorization);
    expect(text()).not.toContain(english.eod.authorizationRejected);
    expect(fixture.componentInstance.awaitingAuthorization).toBe(false);
    authorize();
    http.expectNone(PATH + '/preview');
    http.expectOne(PATH);
  });

  it('checks the balances again when only that check was lost', () => {
    authorize();
    http.expectOne(PATH + '/preview').error(new ProgressEvent('error'));
    fixture.detectChanges();
    authorize();
    answerPreview();
    http.expectOne(PATH);
  });

  it('refuses the signed-in user as authorizer before any request', () => {
    type('username', ' teller ');
    type('credential', 'synthetic-key');
    expect(text()).toContain(english.web1232.closing.selfAuthorizationRejected);
    expect(accept().disabled).toBe(true);
    fixture.componentInstance.accept();
  });

  it('stops at a register that was never opened', () => {
    authorize();
    answerPreview();
    http.expectOne(PATH).flush(refused('error.msg.base.teller.closing.not.opened'), { status: 403, statusText: '' });
    fixture.detectChanges();
    expect(text()).toContain(english.web1232.closing.notOpened);
    expect(text()).not.toContain(english.eod.authorizationRejected);
    expect(fixture.componentInstance.mustPreview).toBe(true);
    expect(fixture.componentInstance.awaitingAuthorization).toBe(false);
  });
});

describe('EndOfDayClosingComponent after the confirmation', () => {
  const closed = new Subject<ClosingRecord | null>();
  const confirmation = { awaitingAuthorization: true, unresolved: false, error: '' };
  let fixture: ComponentFixture<EndOfDayClosingComponent>;

  beforeAll(() => Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'synthetic-uuid' }));
  afterAll(() => Reflect.deleteProperty(crypto, 'randomUUID'));
  beforeEach(() => {
    const cashier = { cashierId: 3, cashierName: 'Teller', tellerName: 'Window', officeName: 'Office', closed: false };
    TestBed.configureTestingModule({
      imports: [
        EndOfDayClosingComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: EndOfDayClosingService,
          useValue: {
            context: () =>
              of({
                businessDate: '2026-12-15',
                cashiers: [cashier],
                currencies: [{ currencyCode: 'MXN', decimalPlaces: 2, denominations: [] }],
                completedClosingIds: []
              }),
            preview: () => of(record())
          }
        }
      ]
    });
    // The component's own imports provide MatDialog, so the spy replaces its method.
    fixture = TestBed.createComponent(EndOfDayClosingComponent);
    const dialog = fixture.debugElement.injector.get(MatDialog);
    jest.spyOn(dialog, 'open').mockReturnValue({ componentInstance: confirmation, afterClosed: () => closed } as never);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    fixture.detectChanges();
  });

  const text = () => (fixture.nativeElement as HTMLElement).textContent!;
  const dismiss = (awaitingAuthorization: boolean, error: string, unresolved = false) => {
    fixture.componentInstance.preview();
    Object.assign(confirmation, { awaitingAuthorization, error, unresolved });
    closed.next(null);
    fixture.detectChanges();
  };

  it('says the register is still open when nobody authorized the closing', () => {
    dismiss(true, 'eod.invalidAuthorization');
    expect(text()).toContain(english.eod.awaitingAuthorization);
    expect(text()).not.toContain(english.eod.success);
    fixture.componentInstance.changedCashier();
    fixture.detectChanges();
    expect(text()).not.toContain(english.eod.awaitingAuthorization);
  });

  it('never claims the register is open when the outcome is unknown', () => {
    dismiss(false, 'eod.invalidAuthorization', true);
    expect(text()).not.toContain(english.eod.awaitingAuthorization);
    expect(text()).toContain(english.eod.network);
  });
});
