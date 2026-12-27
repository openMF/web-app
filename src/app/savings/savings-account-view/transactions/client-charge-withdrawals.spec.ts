/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { ClientChargeWithdrawals } from './client-charge-withdrawals';

describe('ClientChargeWithdrawals', () => {
  const withdrawal = (id: number, fields = {}): any => ({ id, transactionType: { withdrawal: true }, ...fields });
  const paidCharges = new Map([
    [
      3,
      40
    ]
  ]);
  let getChargesPaidFromSavings: jest.Mock;

  function create(charges$: Observable<Map<number, number>>, permissions: string[] = []): ClientChargeWithdrawals {
    getChargesPaidFromSavings = jest.fn(() => charges$);
    TestBed.configureTestingModule({
      providers: [
        { provide: ClientsService, useValue: { getChargesPaidFromSavings } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    const withdrawals = TestBed.runInInjectionContext(() => new ClientChargeWithdrawals());
    withdrawals.setClient(100);
    return withdrawals;
  }

  it('gives the charge of a withdrawal that paid one', () => {
    const withdrawals = create(of(paidCharges));

    withdrawals.check(withdrawal(3));

    expect(getChargesPaidFromSavings).toHaveBeenCalledWith(100);
    expect(withdrawals.chargeRoute(withdrawal(3))).toEqual([
      '/clients',
      100,
      'charges',
      40
    ]);
    expect(withdrawals.canChange(withdrawal(3))).toBe(false);
    expect(withdrawals.chargeRoute(withdrawal(4))).toBeNull();
    expect(withdrawals.canChange(withdrawal(4))).toBe(true);
  });

  it('gives no charge once the payment is undone', () => {
    const withdrawals = create(of(paidCharges));

    withdrawals.check(withdrawal(3));

    expect(withdrawals.chargeRoute(withdrawal(3, { reversed: true }))).toBeNull();
  });

  it('asks once for all withdrawals of the account', () => {
    const withdrawals = create(of(paidCharges));

    withdrawals.check(withdrawal(3));
    withdrawals.check(withdrawal(4));

    expect(getChargesPaidFromSavings).toHaveBeenCalledTimes(1);
  });

  it('does not ask for deposits, transfers, reversed withdrawals or a group account', () => {
    const withdrawals = create(of(paidCharges));

    withdrawals.check(withdrawal(3, { transactionType: { deposit: true } }));
    withdrawals.check(withdrawal(4, { transfer: { id: 1 } }));
    withdrawals.check(withdrawal(5, { reversed: true }));
    withdrawals.setClient(undefined);
    withdrawals.check(withdrawal(6));

    expect(getChargesPaidFromSavings).not.toHaveBeenCalled();
  });

  it('allows no change to a withdrawal while the charges load', () => {
    const charges$ = new Subject<Map<number, number>>();
    const withdrawals = create(charges$);

    withdrawals.check(withdrawal(4));
    expect(withdrawals.canChange(withdrawal(4))).toBe(false);
    expect(withdrawals.canChange(withdrawal(5, { transactionType: { deposit: true } }))).toBe(true);

    charges$.next(paidCharges);
    expect(withdrawals.canChange(withdrawal(4))).toBe(true);
  });

  it('allows changes after a failed request and asks again on the next check', () => {
    const withdrawals = create(throwError(() => ({ status: 500 })));

    withdrawals.check(withdrawal(3));
    expect(withdrawals.canChange(withdrawal(3))).toBe(true);
    expect(withdrawals.loadFailed()).toBe(true);

    getChargesPaidFromSavings.mockReturnValue(of(paidCharges));
    withdrawals.check(withdrawal(3));
    expect(withdrawals.canChange(withdrawal(3))).toBe(false);
    expect(withdrawals.loadFailed()).toBe(false);
  });

  it('asks again after a reset', () => {
    const withdrawals = create(of(new Map()));
    withdrawals.check(withdrawal(3));
    getChargesPaidFromSavings.mockReturnValue(of(paidCharges));

    withdrawals.reset();
    withdrawals.check(withdrawal(3));

    expect(withdrawals.canChange(withdrawal(3))).toBe(false);
  });

  it('drops the answer for the previous client', () => {
    const charges$ = new Subject<Map<number, number>>();
    const withdrawals = create(charges$);

    withdrawals.check(withdrawal(3));
    withdrawals.setClient(200);
    charges$.next(paidCharges);

    expect(withdrawals.chargeRoute(withdrawal(3))).toBeNull();
    expect(withdrawals.canChange(withdrawal(3))).toBe(true);
  });

  describe('with permissions enforced', () => {
    const rbacSetting = environment.productionModeEnableRBAC;

    beforeEach(() => {
      environment.productionModeEnableRBAC = true;
    });

    afterEach(() => {
      environment.productionModeEnableRBAC = rbacSetting;
    });

    it.each([
      [
        'READ_SAVINGSACCOUNT',
        0
      ],
      [
        'UNDOTRANSACTION_SAVINGSACCOUNT',
        1
      ],
      [
        'ADJUSTTRANSACTION_SAVINGSACCOUNT',
        1
      ]
    ])('for a user with %s makes %i requests', (permission, requests) => {
      create(of(paidCharges), [permission]).check(withdrawal(3));

      expect(getChargesPaidFromSavings).toHaveBeenCalledTimes(requests);
    });
  });
});
