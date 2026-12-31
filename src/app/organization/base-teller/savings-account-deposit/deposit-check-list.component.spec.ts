/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import { of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { BaseTellerService, CreditPaymentContext } from '../base-teller.service';
import { DepositCheckListComponent } from './deposit-check-list.component';
import { CheckClearingStatus } from './deposit-checks.models';

describe('DepositCheckListComponent', () => {
  let fixture: ComponentFixture<DepositCheckListComponent>;
  let component: DepositCheckListComponent;
  let permissions: string[];
  let context: jest.Mock<
    (options?: { localErrors?: boolean }) => ReturnType<BaseTellerService['getCreditPaymentContext']>
  >;
  const banks = [
    { id: 1, code: 'BBVA', name: 'BBVA México' },
    { id: 2, code: 'BNMX', name: 'Banamex' }
  ];

  async function create(declaredAmount: string | null = '1500.50', canAuthorizeClearing = false): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [
        DepositCheckListComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: BaseTellerService, useValue: { getCreditPaymentContext: context } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 9, permissions }) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(DepositCheckListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('currency', 'MXN');
    fixture.componentRef.setInput('precision', 2);
    fixture.componentRef.setInput('declaredAmount', declaredAmount);
    fixture.componentRef.setInput('canAuthorizeClearing', canAuthorizeClearing);
    fixture.detectChanges();
  }

  function enter(check: {
    checkNumber: string;
    amount: string;
    bank?: string;
    checkType?: string;
    clearingStatus?: CheckClearingStatus;
    accountNumber?: string;
  }): void {
    component.entry.setValue({
      checkType: check.checkType ?? 'Personal',
      bank: check.bank ?? 'BBVA',
      checkNumber: check.checkNumber,
      amount: check.amount,
      clearingStatus: check.clearingStatus ?? 'SUBJECT_TO_COLLECTION',
      accountNumber: check.accountNumber ?? '',
      routingCode: ''
    });
  }

  function add(check: Parameters<typeof enter>[0]): void {
    enter(check);
    if (check.clearingStatus === 'CLEARED') component.clearingAcknowledged.setValue(true);
    component.saveCheck();
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(() => {
    TestBed.resetTestingModule();
    permissions = ['ALL_FUNCTIONS'];
    context = jest.fn(() => of({ banks } as unknown as CreditPaymentContext));
  });

  it('defaults to subject to collection and explains that the funds are not yet available', async () => {
    await create();
    expect(context).toHaveBeenCalledWith({ localErrors: true });
    expect(component.entry.controls.clearingStatus.value).toBe('SUBJECT_TO_COLLECTION');
    expect(fixture.nativeElement.querySelector('[data-testid="collection-notice"]').textContent).toContain(
      'depositChecks.collectionNotice'
    );
    expect(component.value()).toEqual(
      expect.objectContaining({ checks: [], ready: false, issue: 'depositChecks.issues.empty' })
    );
  });

  it('keeps the cleared choice locked without the clearing authorization', async () => {
    await create();
    const cleared: HTMLInputElement = fixture.nativeElement.querySelector('mat-radio-button[value="CLEARED"] input');
    expect(cleared.disabled).toBe(true);
    expect(text()).toContain('depositChecks.clearedLocked');

    enter({ checkNumber: '0001', amount: '1500.50', clearingStatus: 'CLEARED' });
    component.clearingAcknowledged.setValue(true);
    expect(component.entry.controls.clearingStatus.errors).toEqual({ clearingNotAuthorized: true });
    component.saveCheck();
    expect(component.value().checks).toEqual([]);
  });

  it('requires an explicit acknowledgement before an authorized teller adds a cleared check', async () => {
    await create('1500.50', true);
    enter({ checkNumber: '0001', amount: '1500.50', clearingStatus: 'CLEARED' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="clearing-warning"]')).not.toBeNull();
    expect(component.canSaveEntry).toBe(false);
    component.saveCheck();
    expect(component.value().checks).toEqual([]);

    component.clearingAcknowledged.setValue(true);
    component.saveCheck();
    expect(component.value()).toEqual(
      expect.objectContaining({
        clearingStatus: 'CLEARED',
        ready: true,
        checks: [expect.objectContaining({ checkNumber: '0001', clearingStatus: 'CLEARED' })]
      })
    );
    // Changing the choice again withdraws the acknowledgement.
    component.entry.controls.clearingStatus.setValue('SUBJECT_TO_COLLECTION');
    component.entry.controls.clearingStatus.setValue('CLEARED');
    expect(component.clearingAcknowledged.value).toBe(false);
  });

  type Field = keyof DepositCheckListComponent['entry']['controls'];
  it.each<[
      Partial<Parameters<typeof enter>[0]>,
      Field,
      string
    ]>([
    [
      { checkType: '' },
      'checkType',
      'required'
    ],
    [
      { bank: '' },
      'bank',
      'required'
    ],
    [
      { bank: 'HSBC' },
      'bank',
      'unknownBank'
    ],
    [
      { checkNumber: '12 34' },
      'checkNumber',
      'identifier'
    ],
    [
      { amount: '' },
      'amount',
      'required'
    ],
    [
      { amount: '0.00' },
      'amount',
      'positive'
    ],
    [
      { amount: '-5' },
      'amount',
      'money'
    ],
    [
      { amount: '1,000' },
      'amount',
      'money'
    ],
    [
      { amount: '10.005' },
      'amount',
      'precision'
    ],
    [
      { accountNumber: '12/34' },
      'accountNumber',
      'identifier'
    ]
  ])('rejects %j before adding it', async (change, field, error) => {
    await create();
    enter({ checkNumber: '0001', amount: '100.00', ...change });
    expect(component.entry.controls[field].hasError(error)).toBe(true);
    component.saveCheck();
    expect(component.value().checks).toEqual([]);
  });

  it('adds, edits, removes and clears checks locally and keeps an exact total', async () => {
    await create('0.30');
    add({ checkNumber: '0001', amount: '0.10' });
    add({ checkNumber: '0002', amount: '0.20', bank: 'BNMX' });
    expect(component.value()).toEqual(
      expect.objectContaining({ totalUnits: 30n, declaredUnits: 30n, ready: true, issue: null })
    );
    const totals = fixture.nativeElement.querySelector('[data-testid="check-totals"]').textContent;
    expect(totals).toContain('2');
    expect(totals).toContain('0.30');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="check-table"] tr.mat-mdc-row').length).toBe(2);

    component.editCheck(1);
    expect(component.value().issue).toBe('depositChecks.issues.editing');
    component.entry.controls.amount.setValue('0.25');
    component.saveCheck();
    expect(component.value()).toEqual(
      expect.objectContaining({ totalUnits: 35n, ready: false, issue: 'depositChecks.issues.mismatch' })
    );
    expect(component.differenceUnits).toBe(-5n);

    component.removeCheck(1);
    expect(component.value().checks.map((check) => check.checkNumber)).toEqual(['0001']);
    component.clearList();
    expect(component.value().checks).toEqual([]);
    expect(context).toHaveBeenCalledTimes(1);
  });

  it('submits a check from the form and leaves the emptied entry free of errors', async () => {
    await create('100.00');
    enter({ checkNumber: '0001', amount: '100.00' });
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector('form[data-testid="check-entry"]')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();

    expect(component.value().checks).toEqual([
      {
        checkType: 'Personal',
        bank: 'BBVA',
        checkNumber: '0001',
        amount: '100.00',
        clearingStatus: 'SUBJECT_TO_COLLECTION'
      }
    ]);
    expect(component.entry.getRawValue().clearingStatus).toBe('SUBJECT_TO_COLLECTION');
    expect(fixture.nativeElement.querySelectorAll('.check-entry .mat-form-field-invalid').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.check-entry mat-error').length).toBe(0);
  });

  it('rejects a duplicate check and a second clearing status in one deposit', async () => {
    await create('200.00', true);
    add({ checkNumber: '0001', amount: '100.00', accountNumber: 'AC-1' });
    enter({ checkNumber: ' 0001 ', amount: '100.00', accountNumber: 'ac-1' });
    expect(component.entryDuplicate).toBe(true);
    component.saveCheck();
    expect(component.value().checks.length).toBe(1);

    enter({ checkNumber: '0002', amount: '100.00', clearingStatus: 'CLEARED' });
    component.clearingAcknowledged.setValue(true);
    fixture.detectChanges();
    expect(component.entryMixed).toBe(true);
    expect(text()).toContain('depositChecks.issues.mixed');
    component.saveCheck();
    expect(component.value().checks.length).toBe(1);
  });

  it('does not accept checks until the declared deposit amount equals their total', async () => {
    await create(null);
    add({ checkNumber: '0001', amount: '100.00' });
    expect(component.value().issue).toBe('depositChecks.issues.declared');
    fixture.componentRef.setInput('declaredAmount', '99.99');
    expect(component.value().issue).toBe('depositChecks.issues.mismatch');
    fixture.componentRef.setInput('declaredAmount', '100.00');
    expect(component.value().ready).toBe(true);
  });

  it('revalidates existing rows when the currency precision changes', async () => {
    await create('10.25');
    add({ checkNumber: '0001', amount: '10.25' });
    expect(component.value().ready).toBe(true);
    fixture.componentRef.setInput('precision', 0);
    fixture.detectChanges();
    expect(component.value()).toEqual(expect.objectContaining({ ready: false, totalUnits: null }));
  });

  it('locks capture while the parent submits and resets only when asked', async () => {
    await create('100.00');
    add({ checkNumber: '0001', amount: '100.00' });
    fixture.componentRef.setInput('locked', true);
    fixture.detectChanges();
    expect(component.entry.disabled).toBe(true);
    component.removeCheck(0);
    component.clearList();
    expect(component.value().checks.length).toBe(1);

    fixture.componentRef.setInput('locked', false);
    fixture.detectChanges();
    component.reset();
    expect(component.value().checks).toEqual([]);
  });

  it.each<[
      string,
      () => ReturnType<BaseTellerService['getCreditPaymentContext']>
    ]>([
    [
      'denied',
      () => throwError(() => new HttpErrorResponse({ status: 403 }))
    ],
    [
      'error',
      () => throwError(() => new HttpErrorResponse({ status: 500 }))
    ],
    [
      'empty',
      () => of({ banks: [{ id: 3, code: '', name: 'Blank' }] } as unknown as CreditPaymentContext)
    ]
  ])('reports a %s bank catalog and blocks capture', async (state, response) => {
    context.mockImplementation(response);
    await create();
    expect(component.bankState()).toBe(state);
    expect(text()).toContain('depositChecks.banks.' + state);
    expect(component.value().issue).toBe('depositChecks.issues.catalog');
    enter({ checkNumber: '0001', amount: '1500.50' });
    component.saveCheck();
    expect(component.value().checks).toEqual([]);
  });

  it('never requests the catalog without the bank catalog permission', async () => {
    permissions = [
      'CREATE_BASE_TELLER_DEPOSIT',
      'READ_BASE_TELLER_DEPOSIT'
    ];
    await create();
    expect(context).not.toHaveBeenCalled();
    expect(component.bankState()).toBe('denied');
  });

  it('shows the loading state until the catalog arrives and retries after a failure', async () => {
    const pending = new Subject<CreditPaymentContext>();
    context.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    context.mockReturnValueOnce(pending);
    await create();
    expect(component.bankState()).toBe('error');
    component.loadBanks();
    expect(component.bankState()).toBe('loading');
    pending.next({ banks } as unknown as CreditPaymentContext);
    pending.complete();
    expect(component.bankState()).toBe('ready');
    expect(component.bankName('BNMX')).toBe('Banamex · BNMX');
  });
});
