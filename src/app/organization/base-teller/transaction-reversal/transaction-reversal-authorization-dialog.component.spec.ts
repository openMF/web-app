/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Clipboard } from '@angular/cdk/clipboard';
import { DatePipe } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { TransactionReversalAuthorizationDialogComponent } from './transaction-reversal-authorization-dialog.component';

describe('TransactionReversalAuthorizationDialogComponent', () => {
  const path = '/v2/base-teller/transaction-reversals/authorizations';
  const issued = { id: 83, authorizationNumber: 'synthetic-credential', expiresAt: '2026-10-14T12:15:00Z' };
  let fixture: ComponentFixture<TransactionReversalAuthorizationDialogComponent>;
  let component: TransactionReversalAuthorizationDialogComponent;
  let http: HttpTestingController;
  let closed: Subject<void>;

  beforeEach(() => {
    closed = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [
        TransactionReversalAuthorizationDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: { beforeClosed: () => closed } },
        { provide: MAT_DIALOG_DATA, useValue: { historyId: 'SOURCE:7' } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      transactionReversal: { supervisor: { expiresAt: 'Expires {{date}}' } }
    });
    translate.use('en');
    fixture = TestBed.createComponent(TransactionReversalAuthorizationDialogComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function review(userId = 42): void {
    component.form.controls.cashierUserId.setValue(String(userId));
    component.reviewRequest();
    http.expectOne('/v2/base-teller/transaction-history/SOURCE%3A7').flush({ historyId: 'SOURCE:7' });
    const user = http.expectOne((request) => request.url === `/users/${userId}`);
    expect(user.request.params.get('fields')).toBe('id,username,firstname,lastname,officeName');
    user.flush({ id: userId, username: 'cashier' });
  }

  it('issues only after review and explicit confirmation, displays expiration and clears on close', () => {
    const copy = jest.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    const persist = jest.spyOn(Storage.prototype, 'setItem');
    http.expectNone(path);
    component.issue();
    http.expectNone(path);
    const identifiers = Array.from(
      fixture.nativeElement.querySelectorAll('input[formcontrolname]')
    ) as HTMLInputElement[];
    expect(identifiers.map((field) => field.readOnly)).toEqual([
      false,
      false
    ]);
    review();
    http.expectNone(path);
    component.issue();
    component.issue();
    expect(component.issuing).toBe(true);
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(identifiers.map((field) => field.readOnly)).toEqual([
      true,
      true
    ]);
    const request = http.expectOne(path);
    expect(request.request.body).toEqual({ historyId: 'SOURCE:7', cashierUserId: 42 });
    request.flush(issued);
    fixture.detectChanges();
    expect(component.issuing).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(new DatePipe('en-US').transform(issued.expiresAt, 'medium'));
    expect(fixture.nativeElement.querySelector('input[readonly]').value).toBe(issued.authorizationNumber);
    component.copy();
    expect(copy).toHaveBeenCalledWith(issued.authorizationNumber);
    expect(persist).not.toHaveBeenCalled();
    persist.mockRestore();

    closed.next();
    fixture.detectChanges();
    expect(component.issued).toBeUndefined();
    expect(fixture.nativeElement.querySelector('input[readonly]')).toBeNull();
  });

  it('ignores an issuance result after the cashier or transaction changes', () => {
    review();
    component.issue();
    const pending = http.expectOne(path);
    component.form.controls.cashierUserId.setValue('51');
    component.form.controls.historyId.setValue('SOURCE:8');
    component.issue();
    http.expectNone(path);
    pending.flush(issued);
    expect(component.issued).toBeUndefined();
    expect(component.review).toBeUndefined();
    expect(component.issuing).toBe(false);
  });

  it('cancels lookups and in-flight issuance on close', () => {
    review();
    component.issue();
    const pending = http.expectOne(path);
    closed.next();
    expect(pending.cancelled).toBe(true);
    expect(component.issued).toBeUndefined();
  });
});
