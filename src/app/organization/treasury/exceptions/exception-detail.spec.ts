/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AuthorizationDetailComponent } from '../authorization-detail/authorization-detail.component';
import { LINES } from '../testing/treasury.fixtures';
import { AuthorizationDetail } from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import { CHECKER, EXECUTIVE, MAKER, exceptionDetail } from './treasury-exception.fixtures';

const refusal = (status: number, code: string) =>
  throwError(
    () =>
      new HttpErrorResponse({
        status,
        error: { errors: [{ userMessageGlobalisationCode: `error.msg.treasury.${code}` }] }
      })
  );

describe('Exception detail', () => {
  let fixture: ComponentFixture<AuthorizationDetailComponent>;
  let component: AuthorizationDetailComponent;
  let answer: Observable<AuthorizationDetail>;
  let credentials: { userId: number; permissions: string[]; sessionId?: string };
  let result: { reason: string | null } | undefined;
  let api: Record<string, jest.Mock>;
  let dialog: { open: jest.Mock };

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent!;
  const button = (kind: 'approve' | 'reject') =>
    element().querySelector<HTMLButtonElement>(`.decisions button.${kind}`);
  const reviewedButton = () => element().querySelector<HTMLButtonElement>('.decisions button')!;
  const click = (kind: 'approve' | 'reject') => {
    button(kind)!.click();
    fixture.detectChanges();
  };
  const create = () => {
    fixture = TestBed.createComponent(AuthorizationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(() => {
    answer = of(exceptionDetail());
    credentials = {
      userId: EXECUTIVE,
      permissions: [
        'READ_TREASURY',
        'APPROVE_TREASURY_EXCEPTION'
      ]
    };
    result = { reason: 'Agreed by the committee' };
    api = {
      getAuthorization: jest.fn(() => answer),
      getTransactions: jest.fn(() => of({ totalFilteredRecords: 0, pageItems: [] })),
      getHistory: jest.fn(() => of([])),
      approve: jest.fn(),
      reject: jest.fn(),
      approveException: jest.fn(() => of(exceptionDetail({ status: 'AUTHORIZED', permittedActions: [] }))),
      rejectException: jest.fn(() => of(exceptionDetail({ status: 'REJECTED', permittedActions: [] })))
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(result) })) };
    TestBed.configureTestingModule({
      imports: [
        AuthorizationDetailComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        DatePipe,
        { provide: TreasuryService, useValue: api },
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ authorizationId: '5' }), data: {} } }
        }
      ]
    }).overrideProvider(MatDialog, { useValue: dialog });
  });

  it('shows by how much each limit is exceeded and that no limit changes', () => {
    create();
    const exceeded = element().querySelector('mifosx-exceeded-limits')!;
    expect(exceeded.querySelectorAll('section')).toHaveLength(1);
    expect(exceeded.querySelector('.excess')!.textContent).toMatch(/0\.01/);
    expect(text()).toContain('treasury.exceptions.scope');
    expect(text()).toContain('Agreed with the customer');
    expect(text()).toContain('Reviewed with the branch');
  });

  it('approves exactly the content on the screen, with the justification', () => {
    create();
    click('approve');
    expect(dialog.open.mock.calls[0][1].data).toMatchObject({
      action: 'APPROVE_EXCEPTION',
      limits: exceptionDetail().limits
    });
    expect(api.approveException).toHaveBeenCalledTimes(1);
    expect(api.approveException).toHaveBeenCalledWith(5, {
      contentHash: exceptionDetail().contentHash,
      reason: 'Agreed by the committee',
      idempotencyKey: expect.any(String)
    });
    expect(api.approve).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.decision.done.AUTHORIZED');
    expect(text()).toContain('treasury.detail.notPaid');
    expect(button('approve')).toBeNull();
  });

  it('rejects with the justification', () => {
    create();
    click('reject');
    expect(api.rejectException).toHaveBeenCalledWith(5, expect.objectContaining({ reason: 'Agreed by the committee' }));
    expect(api.reject).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.decision.done.REJECTED');
  });

  it.each([
    [
      MAKER,
      'treasury.detail.own'
    ],
    [
      CHECKER,
      'treasury.exceptions.checkedByYou'
    ]
  ])('does not let user %p give a second signature', (userId, explanation) => {
    credentials = { userId, permissions: ['ALL_FUNCTIONS'] };
    create();
    expect(button('approve')).toBeNull();
    expect(button('reject')).toBeNull();
    expect(text()).toContain(explanation);
    component.decide('APPROVE_EXCEPTION');
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('tells everybody else that an executive has to decide', () => {
    credentials = { userId: 9, permissions: [
        'READ_TREASURY',
        'APPROVE_TREASURY_BATCH'
      ] };
    create();
    expect(button('approve')).toBeNull();
    expect(text()).toContain('treasury.detail.waitingForExecutive');
  });

  it('offers only the rejection of an outdated request, and says why', () => {
    answer = of(exceptionDetail({ problems: ['CONFIGURATION_CHANGED'], permittedActions: ['REJECT_EXCEPTION'] }));
    create();
    expect(button('approve')).toBeNull();
    expect(button('reject')).not.toBeNull();
    expect(text()).toContain('CONFIGURATION_CHANGED');
  });

  it.each([
    'limit.exceeded',
    'configuration.changed',
    'content.changed',
    'authorization.expired',
    'self.approval'
  ])('reports no success when the backend refuses with %s', (code) => {
    api.approveException.mockReturnValue(refusal(403, code));
    create();
    click('approve');
    expect(text()).toContain(`treasury.decision.refused.${code.replace(/\./g, '_')}`);
    expect(text()).not.toContain('treasury.decision.done');
    expect(component.unanswered()).toBeNull();
  });

  it('blocks executive approval when transactions return 500', () => {
    api.getTransactions.mockReturnValueOnce(refusal(500, 'unavailable'));
    create();
    expect(button('approve')!.disabled).toBe(true);
    expect(component.canDecide('APPROVE_EXCEPTION')).toBe(false);
    component.decide('APPROVE_EXCEPTION');
    expect(dialog.open).not.toHaveBeenCalled();
    expect(api.approveException).not.toHaveBeenCalled();

    component.loadLines();
    fixture.detectChanges();
    expect(button('approve')!.disabled).toBe(false);
  });

  it('clears earlier transactions after a 409 and blocks review until the new first page loads', () => {
    const previousRows = LINES.pageItems[0].reference;
    const newHash = 'f'.repeat(64);
    api.getTransactions.mockReturnValueOnce(of(LINES)).mockReturnValueOnce(refusal(500, 'unavailable'));
    api.approveException.mockReturnValueOnce(refusal(409, 'content.changed'));
    create();
    expect(text()).toContain(previousRows);
    answer = of(exceptionDetail({}, { contentHash: newHash }));
    click('approve');

    expect(api.approveException).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain(previousRows);
    expect(reviewedButton().textContent).toContain('treasury.decision.reviewed');
    expect(reviewedButton().disabled).toBe(true);
    component.confirmReview();
    component.decide('APPROVE_EXCEPTION');
    expect(api.approveException).toHaveBeenCalledTimes(1);

    api.getTransactions.mockReturnValueOnce(
      of({
        totalFilteredRecords: 1,
        pageItems: [{ ...LINES.pageItems[0], reference: 'NEW-TRANSACTION' }]
      })
    );
    component.loadLines();
    fixture.detectChanges();
    expect(text()).toContain('NEW-TRANSACTION');
    expect(reviewedButton().disabled).toBe(false);
    reviewedButton().click();
    fixture.detectChanges();
    click('approve');
    expect(api.approveException).toHaveBeenCalledTimes(2);
    expect(api.approveException).toHaveBeenLastCalledWith(5, expect.objectContaining({ contentHash: newHash }));
  });

  it.each([
    [
      'another executive',
      { userId: 9 }
    ],
    [
      'a new session of the same user',
      { sessionId: 'second-session' }
    ]
  ])('blocks executive approval after a sign-in by %s while the dialog was open', (_, change) => {
    const confirmation = new Subject<{ reason: string }>();
    dialog.open.mockReturnValue({ afterClosed: () => confirmation });
    credentials = { ...credentials, sessionId: 'first-session' };
    create();
    click('approve');
    credentials = { ...credentials, ...change };
    confirmation.next({ reason: 'Agreed by the committee' });
    fixture.detectChanges();

    expect(api.approveException).not.toHaveBeenCalled();
    expect(text()).toContain('treasury.decision.signInChanged');
    expect(button('approve')!.disabled).toBe(true);
  });

  it('sends one decision at a time', () => {
    api.approveException.mockReturnValue(new Subject());
    create();
    click('approve');
    component.decide('REJECT_EXCEPTION');
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(api.rejectException).not.toHaveBeenCalled();
  });

  describe('without an answer', () => {
    beforeEach(() => {
      create();
      api.approveException.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
      click('approve');
    });

    it('sends the same decision with the same key and clears a failed outcome check on success', () => {
      expect(text()).toContain('treasury.decision.unknown');
      answer = refusal(503, 'unavailable');
      component.checkOutcome();
      fixture.detectChanges();
      expect(text()).toContain('treasury.errors.load');

      component.sendAgain();
      fixture.detectChanges();
      const [
        first,
        second
      ] = api.approveException.mock.calls;
      expect(second).toEqual(first);
      expect(text()).toContain('treasury.decision.done.AUTHORIZED');
      expect(text()).not.toContain('treasury.errors.load');
    });

    it('finds out that the request still waits for the executive', () => {
      component.checkOutcome();
      fixture.detectChanges();
      expect(text()).toContain('treasury.decision.stillPending');
      expect(component.reviewRequired()).toBe(true);
      expect(api.approveException).toHaveBeenCalledTimes(1);
    });

    it('finds out that the decision was recorded', () => {
      answer = of(exceptionDetail({ status: 'AUTHORIZED', permittedActions: [] }));
      component.checkOutcome();
      fixture.detectChanges();
      expect(text()).toContain('treasury.decision.noLongerPending');
      expect(button('approve')).toBeNull();
    });
  });
});
