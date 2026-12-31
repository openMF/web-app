/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';

import { RED, rawRequest } from '../testing/treasury.fixtures';
import { AuthorizationRequest } from '../treasury.models';
import { CheckerDecision, checkerDecisions, decisionKey, needsReason } from './treasury-decision';
import { TreasuryDecisionDialogComponent } from './treasury-decision-dialog.component';

const request = (changes: Parameters<typeof rawRequest>[0] = {}) => rawRequest(changes) as AuthorizationRequest;

describe('checker decisions', () => {
  const checker = {
    userId: 5,
    permissions: [
      'READ_TREASURY',
      'APPROVE_TREASURY_BATCH'
    ]
  };

  it('offers what the backend permits', () => {
    expect(checkerDecisions(request(), checker)).toEqual([
      'APPROVE',
      'REJECT'
    ]);
    expect(checkerDecisions(request(RED), checker)).toEqual([
      'REFER',
      'REJECT'
    ]);
    expect(checkerDecisions(request({ permittedActions: ['REJECT'] }), checker)).toEqual(['REJECT']);
  });

  it('never offers the decision of an executive or the withdrawal of the maker', () => {
    const permittedActions = [
      'APPROVE_EXCEPTION',
      'REJECT_EXCEPTION',
      'WITHDRAW'
    ] as AuthorizationRequest['permittedActions'];

    expect(checkerDecisions(request({ permittedActions }), checker)).toEqual([]);
  });

  it('offers nothing on an own request, whatever the answer says', () => {
    expect(checkerDecisions(request(), { userId: 4, permissions: ['ALL_FUNCTIONS'] })).toEqual([]);
  });

  it('offers nothing without the permission to approve', () => {
    expect(checkerDecisions(request(), { userId: 5, permissions: ['READ_TREASURY'] })).toEqual([]);
    expect(checkerDecisions(request(), { userId: 5, permissions: ['APPROVE_TREASURY_EXCEPTION'] })).toEqual([]);
  });

  it.each([
    'PENDING_EXCEPTION',
    'AUTHORIZED',
    'REJECTED',
    'VOIDED'
  ])('offers nothing once the request is %s', (status) => {
    expect(checkerDecisions(request({ status }), checker)).toEqual([]);
  });

  it('asks for a reason for everything but a standard approval', () => {
    expect(needsReason('APPROVE', request())).toBe(false);
    expect(needsReason('APPROVE', request({ risk: 'AMBER', requirement: 'REINFORCED' }))).toBe(true);
    expect(needsReason('REFER', request(RED))).toBe(true);
    expect(needsReason('REJECT', request())).toBe(true);
  });

  it('gives every decision its own key in the format the backend accepts', () => {
    const keys = [
      decisionKey(),
      decisionKey()
    ];

    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[0]).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/);
  });
});

describe('TreasuryDecisionDialogComponent', () => {
  let fixture: ComponentFixture<TreasuryDecisionDialogComponent>;
  let close: jest.Mock;

  function open(action: CheckerDecision, changes: Parameters<typeof rawRequest>[0] = {}): void {
    close = jest.fn();
    TestBed.configureTestingModule({
      imports: [
        TreasuryDecisionDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { action, request: { ...request(changes), amount: '300.3' } } }
      ]
    });
    fixture = TestBed.createComponent(TreasuryDecisionDialogComponent);
    fixture.detectChanges();
  }
  function confirm(reason?: string): void {
    if (reason !== undefined) {
      fixture.componentInstance.reason.setValue(reason);
    }
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    buttons[buttons.length - 1].click();
    fixture.detectChanges();
  }

  it('shows what is about to be signed', () => {
    open('REFER', RED);
    const text = (fixture.nativeElement as HTMLElement).textContent;

    expect(text).toContain('LOT-20261228-000011');
    expect(text).toContain('300.30 MXN');
    expect(text).toContain('RED');
    expect(text).toContain('EXCEPTION');
    expect(text).toContain('treasury.decision.explanation.REFER');
  });

  it('approves a standard request without a comment', () => {
    open('APPROVE');
    confirm();

    expect(close).toHaveBeenCalledWith({ reason: null });
  });

  it('approves a standard request without a comment when nothing is left of it', () => {
    open('APPROVE');
    confirm('\u0007 ');

    expect(close).toHaveBeenCalledWith({ reason: null });
  });

  it.each([
    '',
    '   ',
    '\n',
    '\u0000',
    ' \u0007\t\u009f '
  ])('does not reject with the empty reason %j', (reason) => {
    open('REJECT');
    confirm(reason);

    expect(close).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('treasury.decision.reasonRequired');
  });

  it('refuses a reason the backend could not store', () => {
    open('REJECT');
    confirm('x'.repeat(1001));

    expect(close).not.toHaveBeenCalled();
  });

  it('sends a reason as one line', () => {
    open('REJECT');
    confirm('  Wrong account\r\nAsk the branch\t ');

    expect(close).toHaveBeenCalledWith({ reason: 'Wrong account Ask the branch' });
  });
});
