/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { OrganizationService } from 'app/organization/organization.service';
import { ChangeDetectorRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FormGroupDirective } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatStepper } from '@angular/material/stepper';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { BaseTellerService } from '../base-teller.service';
import { TellerAmlService } from '../aml/teller-aml.service';
import { BaseTellerMultiDepositService } from './base-teller-multi-deposit.service';
import { DepositCheckListComponent } from './deposit-check-list.component';
import { BaseTellerDepositReceipt, CheckClearingStatus } from './deposit-checks.models';
import {
  DepositPosition,
  DepositResult,
  MultiDepositSession,
  OperationState,
  SessionMutation
} from './multi-deposit.models';
import { SavingsAccountDepositComponent } from './savings-account-deposit.component';

const position: DepositPosition = {
  customer: {
    clientId: 8,
    accountNo: '0008',
    externalId: null,
    displayName: 'Alex Test',
    officeId: 1,
    officeName: 'Test',
    status: '300'
  },
  savingsAccounts: [
    {
      accountId: 77,
      accountNo: '000077',
      productId: 1,
      productName: 'Voluntary Savings',
      currencyCode: 'MXN',
      status: '300',
      balance: '2500.00',
      accountType: 'SAVINGS',
      depositEligible: true,
      depositRestrictions: []
    }
  ],
  loanAccounts: []
};
const accountDetails = {
  id: 77,
  clientId: 8,
  accountNo: '000077',
  productName: 'Voluntary Savings',
  currency: { code: 'MXN', decimalPlaces: 2 },
  status: { active: true, value: 'Active' },
  summary: { accountBalance: 2500 }
};

function session(changes: Partial<MultiDepositSession> = {}): MultiDepositSession {
  return {
    id: 6,
    reference: 'MDS-6',
    status: 'OPEN',
    version: 1,
    businessDate: '2026-12-14',
    customer: {
      clientId: 8,
      accountNo: '0008',
      displayName: 'Alex Test',
      officeId: 1,
      officeName: 'Test',
      legalForm: 'PERSON'
    },
    cashier: {
      cashierId: 2,
      staffId: 3,
      cashierName: 'Teller',
      tellerId: 4,
      tellerName: 'Counter',
      officeId: 1,
      officeName: 'Test'
    },
    operatorId: 9,
    operatorUsername: 'teller',
    currencyCode: 'MXN',
    decimalPlaces: 2,
    paymentTypeId: 1,
    balance: {
      cashReceived: '0.00',
      allocated: '0.00',
      reserved: '0.00',
      changeDelivered: '0.00',
      available: '0.00',
      remaining: '0.00'
    },
    pendingShortfall: null,
    tenders: [],
    deposits: [],
    change: null,
    availableActions: ['ADD_CASH'],
    blockers: [],
    ...changes
  };
}

function receipt(changes: Partial<BaseTellerDepositReceipt> = {}): BaseTellerDepositReceipt {
  return {
    receiptNumber: 'BTD-1',
    status: 'PENDING_COLLECTION',
    failureMessage: null,
    clientId: 8,
    customerName: 'Alex Test',
    savingsAccountId: 77,
    savingsAccountNo: '000077',
    savingsProductId: 1,
    savingsProductName: 'Voluntary Savings',
    savingsTransactionId: null,
    fundingType: 'CHECK',
    amount: '1500.50',
    currencyCode: 'MXN',
    resultingBalance: null,
    tellerId: 4,
    cashierId: 2,
    operatorId: 9,
    operatorName: 'teller',
    officeId: 1,
    officeName: 'Test',
    createdOnUtc: '2026-12-14T10:00:00Z',
    completedOnUtc: null,
    denominations: [],
    checks: [],
    ...changes
  };
}

const sbc = (checkNumber: string, amount: string, clearingStatus: CheckClearingStatus = 'SUBJECT_TO_COLLECTION') => ({
  checkType: 'Personal',
  bank: 'BBVA',
  checkNumber,
  amount,
  clearingStatus
});

describe('SavingsAccountDepositComponent WEB-1566 checks and review', () => {
  let fixture: ComponentFixture<SavingsAccountDepositComponent>;
  let component: SavingsAccountDepositComponent;
  let workflow: ReturnType<typeof fakeWorkflow>;

  function fakeWorkflow(initial: MultiDepositSession | null) {
    const current = signal<MultiDepositSession | null>(initial);
    const busy = signal(false);
    const pending = signal<{ mutation: SessionMutation } | null>(null);
    return {
      session: current,
      busy,
      pending,
      state: signal<OperationState | null>(null),
      lastReceipt: signal<BaseTellerDepositReceipt | null>(null),
      active: signal([]),
      reconciliation: signal(null),
      availability: signal<'available'>('available'),
      stale: signal(false),
      error: signal(''),
      errorCode: signal(''),
      operationReference: signal(''),
      storageBlocked: signal(false),
      receiptMissing: signal(false),
      canAuthorizeClearing: false,
      canDepositChecks: true,
      amlPostingHeld: false,
      canResumeRequest: false,
      get ownsSession() {
        return true;
      },
      get canSearch() {
        return !current() && !pending();
      },
      hasPermission: () => true,
      canApply: jest.fn(
        (kind: SessionMutation['kind']) => !busy() && !pending() && (kind === 'check-deposit') === !current()
      ),
      canReconcile: () => false,
      refresh: jest.fn(async () => undefined),
      mutate:
        jest.fn<
          (mutation: SessionMutation) => Promise<DepositResult | MultiDepositSession | BaseTellerDepositReceipt | null>
        >(),
      search: jest.fn(() => of([])),
      position: jest.fn(() => of(position)),
      depositReceipt: jest.fn((receiptNumber: string) => of(receipt({ receiptNumber }))),
      sessionReceipt: jest.fn(() => of(null)),
      clearResult: jest.fn(),
      leaveCompleted: jest.fn(async () => undefined),
      resumeRequest: jest.fn(async () => null),
      reconcile: jest.fn(async () => undefined)
    };
  }

  /** Mirrors the service: busy and pending while the request is in flight. */
  function respond(result: () => DepositResult | BaseTellerDepositReceipt | null, state: OperationState) {
    workflow.mutate.mockImplementation(async (mutation) => {
      workflow.busy.set(true);
      workflow.pending.set({ mutation });
      // The page re-renders while the request is in flight, so the stepper sees its steps locked.
      fixture.detectChanges();
      await Promise.resolve();
      workflow.busy.set(false);
      const response = result();
      workflow.state.set(state);
      if (state !== 'uncertain') workflow.pending.set(null);
      if (response && 'receiptNumber' in response) workflow.lastReceipt.set(response);
      if (response && 'outcome' in response) {
        workflow.session.set(response.session);
        if (response.receipt) workflow.lastReceipt.set(response.receipt);
      }
      return response;
    });
  }

  async function create(initial: MultiDepositSession | null = null, disabled = false): Promise<void> {
    workflow = fakeWorkflow(initial);
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [
        SavingsAccountDepositComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: OrganizationService,
          useValue: {
            getOfficeProfile: (officeId: number) => of({ officeId, status: disabled ? 'DISABLED' : 'ACTIVE' })
          }
        },
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: { multiDeposit: true }, queryParamMap: convertToParamMap({}) } }
        },
        {
          provide: BaseTellerService,
          useValue: {
            getDenominationCatalog: jest.fn(() => of([])),
            getDepositSavingsAccount: jest.fn(() => of(accountDetails)),
            getSavingsDepositTemplate: jest.fn(() =>
              of({
                paymentTypeOptions: [
                  { id: 1, name: 'Cash Drawer', isCashPayment: true },
                  { id: 4, name: 'Bank Check', isCashPayment: false }
                ]
              })
            ),
            getCreditPaymentContext: jest.fn(() => of({ banks: [{ id: 1, code: 'BBVA', name: 'BBVA México' }] }))
          }
        },
        { provide: TellerAmlService, useValue: { hasPermission: () => false } },
        { provide: SavingsService, useValue: { getSavingsNotes: jest.fn(() => of([])) } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId: 9, officeId: 1, permissions: ['ALL_FUNCTIONS'] }) }
        },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 14), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '2026-12-14'), getDate: () => '2026-12-14' } },
        provideNativeDateAdapter(),
        provideNoopAnimations()
      ]
    })
      .overrideComponent(SavingsAccountDepositComponent, {
        set: { providers: [{ provide: BaseTellerMultiDepositService, useValue: workflow }] }
      })
      .compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faCheck);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(SavingsAccountDepositComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    component.lookupForm.controls.search.setValue({ clientId: 8, displayName: 'Alex Test' } as unknown as string, {
      emitEvent: false
    });
    component.loadClientAccounts(8, 77);
    fixture.detectChanges();
    expect(component.selectionReady).toBe(true);
  }

  function checkList(): DepositCheckListComponent {
    return fixture.debugElement.query(By.directive(DepositCheckListComponent)).componentInstance;
  }

  function captureChecks(amount: string, checks: ReturnType<typeof sbc>[]): DepositCheckListComponent {
    component.depositForm.controls.depositType.setValue('CHECK');
    // The cash payment type no longer applies; the teller picks the check payment type.
    if (component.depositForm.controls.paymentTypeId.value === '')
      component.depositForm.controls.paymentTypeId.setValue(4);
    component.depositForm.controls.transactionAmount.setValue(amount);
    fixture.detectChanges();
    const list = checkList();
    for (const check of checks) {
      list.entry.setValue({ ...check, accountNumber: '', routingCode: '' });
      if (check.clearingStatus === 'CLEARED') list.clearingAcknowledged.setValue(true);
      list.saveCheck();
    }
    fixture.detectChanges();
    return list;
  }

  const stepper = () => fixture.debugElement.query(By.directive(MatStepper)).componentInstance as MatStepper;
  const testId = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

  async function review(): Promise<void> {
    await component.openReview(stepper());
    fixture.detectChanges();
  }

  beforeEach(() => jest.clearAllMocks());

  it('reviews a check-only deposit outside a cash session and submits it exactly once', async () => {
    await create();
    expect(component.depositForm.controls.paymentTypeId.value).toBe(1);
    const list = captureChecks('1500.50', [
      sbc('0001', '1000.00'),
      sbc('0002', '500.50')
    ]);
    expect(component.depositForm.controls.paymentTypeId.value).toBe(4);
    expect(fixture.nativeElement.querySelector('.cash-count')).toBeNull();
    expect(testId('check-balance-note')?.textContent).toContain('depositChecks.balanceNote');
    expect(fixture.nativeElement.textContent).not.toContain('depositDetails.estimatedBalance');
    expect(component.canReviewSessionDeposit).toBe(true);

    await review();
    expect(workflow.refresh).toHaveBeenCalledTimes(2);
    expect(stepper().selectedIndex).toBe(2);
    expect(testId('review-impact')?.textContent).toContain('depositReview.impact.pending');
    expect(testId('review-cashier')?.textContent).toContain('depositReview.cashierChecks');
    expect(testId('review-checks')?.textContent).toContain('BBVA México · BBVA');
    expect(testId('confirm-deposit')?.hasAttribute('disabled')).toBe(true);

    respond(() => receipt(), 'pending');
    component.reviewConfirmed.setValue(true);
    fixture.detectChanges();
    expect(testId('confirm-deposit')?.hasAttribute('disabled')).toBe(false);
    await Promise.all([
      component.confirmReview(),
      component.confirmReview()
    ]);
    fixture.detectChanges();

    expect(workflow.mutate).toHaveBeenCalledTimes(1);
    expect(workflow.mutate).toHaveBeenCalledWith({
      kind: 'check-deposit',
      body: {
        clientId: 8,
        savingsAccountId: 77,
        locale: 'en',
        dateFormat: 'yyyy-MM-dd',
        funding: {
          type: 'CHECK',
          amount: '1500.50',
          currencyCode: 'MXN',
          paymentTypeId: 4,
          denominations: [],
          checks: [
            sbc('0001', '1000.00'),
            sbc('0002', '500.50')
          ]
        }
      }
    });
    expect(list.value().checks).toEqual([]);
    expect(component.depositForm.controls.transactionAmount.value).toBeNull();
    expect(component.review).toBeNull();
    expect(stepper().selectedIndex).toBe(1);
    expect(testId('deposit-receipts')).not.toBeNull();
    expect(testId('receipt-pending')?.textContent).toContain('depositChecks.collectionNotice');
  });

  it('keeps the checks and the declared amount after a server rejection and never retries', async () => {
    await create();
    const list = captureChecks('1500.50', [sbc('0001', '1500.50')]);
    await review();
    respond(() => {
      workflow.error.set('Not authorized');
      return null;
    }, 'failed');
    component.reviewConfirmed.setValue(true);
    await component.confirmReview();
    fixture.detectChanges();

    expect(workflow.mutate).toHaveBeenCalledTimes(1);
    expect(list.value().checks).toEqual([sbc('0001', '1500.50')]);
    expect(component.depositForm.controls.transactionAmount.value).toBe('1500.50');
    expect(component.review).toBeNull();
    expect(stepper().selectedIndex).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Not authorized');
  });

  it('keeps the reviewed checks on screen while the outcome is uncertain and settles them from a later read', async () => {
    await create();
    captureChecks('1500.50', [sbc('0001', '1500.50')]);
    await review();
    respond(() => null, 'uncertain');
    component.reviewConfirmed.setValue(true);
    await component.confirmReview();
    fixture.detectChanges();

    expect(component.showSessionWizard).toBe(true);
    expect(component.review).not.toBeNull();
    expect(component.workflowLocked).toBe(true);
    expect(component.canConfirmReview).toBe(false);
    expect(checkList().locked()).toBe(true);
    expect(checkList().entry.disabled).toBe(true);
    expect(checkList().value().checks.length).toBe(1);
    expect(testId('deposit-review')).not.toBeNull();

    // The read finds the stored receipt; it never resubmits.
    workflow.refresh.mockImplementationOnce(async () => {
      workflow.pending.set(null);
      workflow.state.set('pending');
      workflow.lastReceipt.set(receipt());
    });
    await component.refreshMultiDeposit();
    fixture.detectChanges();
    expect(workflow.mutate).toHaveBeenCalledTimes(1);
    expect(component.review).toBeNull();
    expect(checkList().value().checks).toEqual([]);
    expect(testId('receipt-pending')).not.toBeNull();
  });

  it('keeps the checks when a later read finds the deposit failed', async () => {
    await create();
    captureChecks('1500.50', [sbc('0001', '1500.50')]);
    await review();
    respond(() => null, 'uncertain');
    component.reviewConfirmed.setValue(true);
    await component.confirmReview();
    workflow.refresh.mockImplementationOnce(async () => {
      workflow.pending.set(null);
      workflow.state.set('failed');
      workflow.lastReceipt.set(receipt({ status: 'FAILED', failureMessage: 'Account blocked' }));
    });
    await component.refreshMultiDeposit();
    fixture.detectChanges();

    expect(component.review).toBeNull();
    expect(checkList().value().checks).toEqual([sbc('0001', '1500.50')]);
    expect(component.depositForm.controls.transactionAmount.value).toBe('1500.50');
    expect(stepper().selectedIndex).toBe(1);
    expect(checkList().entry.disabled).toBe(false);
  });

  it('posts checks inside a cash session without drawing on its cash', async () => {
    await create(session());
    component.depositForm.controls.transactionAmount.setValue('1500.50');
    expect(component.hasShortfall).toBe(true);
    const list = captureChecks('1500.50', [sbc('0001', '1500.50')]);
    expect(component.canReviewSessionDeposit).toBe(true);
    await review();
    expect(testId('review-checks')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="review-remaining"]')).toBeNull();

    respond(
      () => ({
        outcome: 'PENDING_COLLECTION',
        deposit: null,
        receipt: receipt({ receiptNumber: 'BTD-MDS-6-D1' }),
        shortfall: null,
        failureMessage: null,
        session: session({ version: 2 })
      }),
      'pending'
    );
    component.reviewConfirmed.setValue(true);
    await component.confirmReview();
    expect(workflow.mutate).toHaveBeenCalledWith({
      kind: 'deposits',
      body: {
        savingsAccountId: 77,
        fundingType: 'CHECK',
        amount: '1500.50',
        transactionDate: '2026-12-14',
        paymentTypeId: 4,
        checks: [sbc('0001', '1500.50')]
      }
    });
    expect(list.value().checks).toEqual([]);
    expect(workflow.session()?.balance.cashReceived).toBe('0.00');
  });

  it('returns to the deposit details without flagging the emptied fields after a posting', async () => {
    await create(session());
    stepper().selectedIndex = 1;
    component.depositForm.controls.transactionAmount.markAsTouched();
    captureChecks('1500.50', [sbc('0001', '1500.50')]);
    await review();
    expect(stepper().steps.get(1)!.interacted).toBe(true);
    respond(
      () => ({
        outcome: 'PENDING_COLLECTION',
        deposit: null,
        receipt: receipt({ receiptNumber: 'BTD-MDS-6-D1' }),
        shortfall: null,
        failureMessage: null,
        session: session({ version: 2 })
      }),
      'pending'
    );
    component.reviewConfirmed.setValue(true);
    await component.confirmReview();
    fixture.detectChanges();

    expect(stepper().selectedIndex).toBe(1);
    expect(component.depositForm.controls.transactionAmount.value).toBeNull();
    // Material flags the invalid fields of a step the teller has left; a fresh draft starts without errors.
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.mat-form-field-invalid')).toHaveLength(0);
  });

  it('requires a second confirmation before posting cleared checks', async () => {
    await create();
    workflow.canAuthorizeClearing = true;
    fixture.detectChanges();
    captureChecks('100.00', [sbc('0001', '100.00', 'CLEARED')]);
    await review();
    expect(testId('review-cleared-warning')).not.toBeNull();
    expect(testId('review-impact')?.textContent).toContain('depositReview.impact.cleared');
    component.reviewConfirmed.setValue(true);
    expect(component.canConfirmReview).toBe(false);
    component.clearedConfirmed.setValue(true);
    expect(component.canConfirmReview).toBe(true);
  });

  it('reviews a session cash deposit with the projected remaining cash before posting', async () => {
    await create(
      session({
        balance: {
          cashReceived: '5000.00',
          allocated: '0.00',
          reserved: '0.00',
          changeDelivered: '0.00',
          available: '5000.00',
          remaining: '5000.00'
        },
        availableActions: [
          'MAKE_ANOTHER_DEPOSIT',
          'ADD_CASH',
          'FINISH_AND_DELIVER_CHANGE'
        ]
      })
    );
    component.depositForm.controls.transactionAmount.setValue('3250.00');
    fixture.detectChanges();
    await review();
    expect(testId('review-cashier')?.textContent).toContain('depositReview.cashierCash');
    expect(testId('review-remaining')?.textContent).toContain('1,750.00');
    expect(testId('review-impact')?.textContent).toContain('depositReview.impact.cash');

    respond(() => null, 'posted');
    component.reviewConfirmed.setValue(true);
    await component.confirmReview();
    expect(workflow.mutate).toHaveBeenCalledWith({
      kind: 'deposits',
      body: { savingsAccountId: 77, fundingType: 'CASH', amount: '3250.00', transactionDate: '2026-12-14' }
    });
  });

  it('adding a check never marks the surrounding deposit form as submitted', async () => {
    await create();
    captureChecks('100.00', []);
    checkList().entry.setValue({ ...sbc('0001', '100.00'), accountNumber: '', routingCode: '' });
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector('form[data-testid="check-entry"]')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(checkList().value().checks).toEqual([sbc('0001', '100.00')]);
    const depositForm = fixture.debugElement.query(By.css('form.details-card')).injector.get(FormGroupDirective);
    expect(depositForm.submitted).toBe(false);
  });

  it('discards the review when the teller goes back to edit', async () => {
    await create();
    stepper().selectedIndex = 1;
    captureChecks('100.00', [sbc('0001', '100.00')]);
    await review();
    expect(component.review).not.toBeNull();
    stepper().selectedIndex = 1;
    fixture.detectChanges();
    expect(component.review).toBeNull();
    expect(workflow.mutate).not.toHaveBeenCalled();
    // The empty entry for the next check is not an error just because the teller left the step, also once the list
    // renders again (the teller's next keystroke or click in it).
    expect(stepper().steps.get(1)!.interacted).toBe(true);
    fixture.debugElement.query(By.directive(DepositCheckListComponent)).injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.mat-form-field-invalid')).toHaveLength(0);
  });

  it('opens stored receipts from the session without posting', async () => {
    await create(
      session({
        deposits: [
          {
            id: 1,
            sequence: 1,
            operationId: 'MDS-6-D1',
            fundingType: 'CHECK',
            savingsAccountId: 77,
            savingsAccountNo: '000077',
            productName: 'Voluntary Savings',
            amount: '1500.50',
            status: 'PENDING_COLLECTION',
            receiptNumber: 'BTD-MDS-6-D1',
            failureMessage: null
          }
        ]
      })
    );
    fixture.nativeElement.querySelector('button[aria-label="depositReceipts.view"]').click();
    testId('session-receipt')!.click();
    fixture.detectChanges();
    expect(workflow.depositReceipt).toHaveBeenCalledWith('BTD-MDS-6-D1');
    expect(workflow.sessionReceipt).toHaveBeenCalledWith(6);
    expect(fixture.nativeElement.querySelectorAll('mifosx-deposit-receipt-panel').length).toBe(2);
    expect(workflow.mutate).not.toHaveBeenCalled();
  });
  it.each([
    false,
    true
  ])('blocks recording cash on a disabled branch (existing session: %s)', async (existing) => {
    await create(existing ? session() : null, true);
    jest.spyOn(component, 'canEditSessionDeposit', 'get').mockReturnValue(true);
    jest.spyOn(component, 'sessionCountMatches', 'get').mockReturnValue(true);
    jest.spyOn(component, 'sessionDepositUnits', 'get').mockReturnValue(100n);
    jest.spyOn(component, 'expectedCashUnits', 'get').mockReturnValue(100n);
    jest.spyOn(component, 'shortfallUnits', 'get').mockReturnValue(100n);
    component.depositForm.controls.paymentTypeId.setValue(1);
    expect(component.canRecordTender).toBe(false);
    await component.recordTender();
    expect(workflow.mutate).not.toHaveBeenCalled();
    component.changeMode = true;
    component.changeConfirmed.setValue(true);
    await component.deliverChange();
    await component.completeSession();
    expect(workflow.mutate.mock.calls.map(([mutation]) => mutation.kind)).toEqual(
      existing ? [
            'change-delivery',
            'complete'
          ] : []
    );
  });
});
