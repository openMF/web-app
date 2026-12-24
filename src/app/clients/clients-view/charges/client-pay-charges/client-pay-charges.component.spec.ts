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
import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ClientPayChargesComponent } from './client-pay-charges.component';

describe('ClientPayChargesComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 20);

  function createComponent(overrides?: {
    transactionData?: object;
    clientsService?: Partial<ClientsService>;
    router?: Partial<Router>;
    cdr?: { markForCheck: jest.Mock };
  }) {
    const clientsService = {
      payClientCharge: jest.fn().mockReturnValue(of({})),
      ...overrides?.clientsService
    };
    const router = {
      navigate: jest.fn(),
      ...overrides?.router
    };
    const route = {
      data: of({
        transactionData: overrides?.transactionData ?? { clientId: 2, id: 1, amount: 5, amountOutstanding: 5 }
      })
    };
    const cdr = overrides?.cdr ?? { markForCheck: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ClientsService, useValue: clientsService },
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: Dates, useValue: { formatDate: jest.fn().mockReturnValue('20 October 2026') } },
        { provide: SettingsService, useValue: { businessDate, language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: ChangeDetectorRef, useValue: cdr }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ClientPayChargesComponent());
    component.ngOnInit();
    return { component, clientsService, router, route, cdr };
  }

  it('starts the payment on the business date, the latest date Fineract accepts', () => {
    const { component } = createComponent();

    expect(component.transactionForm.value.transactionDate).toBe(businessDate);
    expect(component.maxDate).toBe(businessDate);
  });

  it('suggests what is still owed after a partial payment, not the whole fee', () => {
    const { component } = createComponent({
      transactionData: { clientId: 2, id: 1, amount: 100, amountPaid: 40, amountOutstanding: 60 }
    });

    expect(component.transactionForm.value.amount).toBe(60);
  });

  it('marks the form invalid when amount is 0 or negative and allows small positive decimals', () => {
    const { component } = createComponent();

    component.transactionForm.controls['amount'].setValue(0);
    expect(component.transactionForm.invalid).toBe(true);
    expect(component.transactionForm.controls['amount'].hasError('positiveAmount')).toBe(true);

    component.transactionForm.controls['amount'].setValue(-10);
    expect(component.transactionForm.invalid).toBe(true);
    expect(component.transactionForm.controls['amount'].hasError('positiveAmount')).toBe(true);

    component.transactionForm.controls['amount'].setValue(0.005);
    expect(component.transactionForm.valid).toBe(true);
  });

  it('prevents duplicate calls while isSubmitting is true', () => {
    const pending$ = new Subject<any>();
    const payClientCharge = jest.fn().mockReturnValue(pending$);
    const { component } = createComponent({ clientsService: { payClientCharge } });

    component.submit();
    expect(component.isSubmitting).toBe(true);
    component.submit();

    expect(payClientCharge).toHaveBeenCalledTimes(1);
  });

  it('resets isSubmitting and marks for check on API error', () => {
    const payClientCharge = jest
      .fn()
      .mockReturnValue(throwError(() => ({ error: { defaultUserMessage: 'Payment rejected' } })));
    const { component, cdr } = createComponent({ clientsService: { payClientCharge } });

    component.submit();

    expect(component.isSubmitting).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it('navigates back to general on successful submit', () => {
    const { component, router, route } = createComponent();

    component.submit();

    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../../..',
        'general'
      ],
      { relativeTo: route }
    );
  });
});
