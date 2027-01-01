/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { AllocateCashComponent } from './allocate-cash.component';

describe('AllocateCashComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  function createComponent(allocateCash: jest.Mock = jest.fn().mockReturnValue(of({}))) {
    const router = { navigate: jest.fn() };
    const cdr = { markForCheck: jest.fn() };
    const route = {
      data: of({
        cashierTemplate: {
          tellerId: 1,
          cashierId: 2,
          officeName: 'Head Office',
          tellerName: 'Teller 1',
          cashierName: 'Cashier 1',
          startDate: [
            2026,
            1,
            1
          ],
          endDate: [
            2027,
            12,
            31
          ],
          currencyOptions: []
        }
      })
    };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: OrganizationService, useValue: { allocateCash } },
        {
          provide: SettingsService,
          useValue: {
            businessDate,
            maxFutureDate: new Date(2100, 0, 1),
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy'
          }
        },
        { provide: Dates, useValue: { formatDate: (): string => '15 October 2026' } },
        { provide: ChangeDetectorRef, useValue: cdr }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new AllocateCashComponent());
    component.ngOnInit();
    return { component, allocateCash, router, route, cdr };
  }

  function fillForm(component: AllocateCashComponent, txnAmount: number) {
    component.allocateCashForm.patchValue({ currencyCode: 'USD', txnAmount, txnNote: 'Test' });
  }

  it('starts on the business date and does not accept a later date', () => {
    const { component } = createComponent();

    expect(component.allocateCashForm.value.txnDate).toBe(businessDate);
    expect(component.maxDate).toBe(businessDate);
  });

  it.each([
    0,
    -50
  ])('does not send an amount of %d', (amount) => {
    const { component, allocateCash } = createComponent();
    fillForm(component, amount);

    component.submit();

    expect(component.allocateCashForm.controls.txnAmount.hasError('positiveAmount')).toBe(true);
    expect(allocateCash).not.toHaveBeenCalled();
  });

  it('sends a decimal amount and goes back to the cashier', () => {
    const { component, allocateCash, router, route } = createComponent();
    fillForm(component, 0.5);

    component.submit();

    expect(allocateCash).toHaveBeenCalledWith(1, 2, {
      txnDate: '15 October 2026',
      currencyCode: 'USD',
      txnAmount: 0.5,
      txnNote: 'Test',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    expect(router.navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });

  it('sends the request once when submitted again before it finishes', () => {
    const { component, allocateCash } = createComponent(jest.fn().mockReturnValue(new Subject()));
    fillForm(component, 100);

    component.submit();
    component.submit();

    expect(component.isSubmitting).toBe(true);
    expect(allocateCash).toHaveBeenCalledTimes(1);
  });

  it('can be submitted again after the request fails', () => {
    const { component, allocateCash, cdr } = createComponent(
      jest.fn().mockReturnValue(throwError(() => new Error('Request failed')))
    );
    fillForm(component, 100);

    component.submit();

    expect(component.isSubmitting).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalled();

    component.submit();

    expect(allocateCash).toHaveBeenCalledTimes(2);
  });

  it('says so when the cash waits for approval', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    const { component, router, route } = createComponent(jest.fn().mockReturnValue(of(held)));
    const handle = jest.spyOn(TestBed.inject(PendingApprovalService), 'handle').mockReturnValue(true);
    fillForm(component, 100);

    component.submit();

    expect(handle).toHaveBeenCalledWith(held);
    expect(router.navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });
});
