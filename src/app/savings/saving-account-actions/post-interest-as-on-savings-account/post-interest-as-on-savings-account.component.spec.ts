/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';

import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { PostInterestAsOnSavingsAccountComponent } from './post-interest-as-on-savings-account.component';

describe('PostInterestAsOnSavingsAccountComponent', () => {
  it('sends the post-interest-as-on flag under the name Fineract accepts', async () => {
    const executeSavingsAccountTransactionsCommand = jest.fn(() => of({}));

    await TestBed.configureTestingModule({
      imports: [PostInterestAsOnSavingsAccountComponent],
      providers: [
        { provide: SavingsService, useValue: { executeSavingsAccountTransactionsCommand } },
        { provide: Dates, useValue: { formatDate: () => '12 October 2026' } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 9, 12), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { savingAccountId: '7' } } } },
        { provide: Router, useValue: { navigate: jest.fn() } }
      ]
    })
      .overrideComponent(PostInterestAsOnSavingsAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    const component = TestBed.createComponent(PostInterestAsOnSavingsAccountComponent).componentInstance;
    component.ngOnInit();
    component.postInterestSavingsAccountForm.patchValue({ transactionDate: new Date(2026, 9, 12) });

    component.submit();

    expect(executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith('7', 'postInterestAsOn', {
      transactionDate: '12 October 2026',
      isPostInterestAsOn: true,
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
  });

  it('prevents duplicate submissions while a request is in flight and allows retry after error', async () => {
    const inFlight = new Subject<any>();
    const executeSavingsAccountTransactionsCommand = jest
      .fn()
      .mockReturnValueOnce(inFlight)
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));
    const navigate = jest.fn();

    await TestBed.configureTestingModule({
      imports: [PostInterestAsOnSavingsAccountComponent],
      providers: [
        { provide: SavingsService, useValue: { executeSavingsAccountTransactionsCommand } },
        { provide: Dates, useValue: { formatDate: () => '12 October 2026' } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 9, 12), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { savingAccountId: '7' } } } },
        { provide: Router, useValue: { navigate } }
      ]
    })
      .overrideComponent(PostInterestAsOnSavingsAccountComponent, { set: { template: '', imports: [] } })
      .compileComponents();

    const component = TestBed.createComponent(PostInterestAsOnSavingsAccountComponent).componentInstance;
    component.ngOnInit();

    // Invalid form does not submit
    component.submit();
    expect(executeSavingsAccountTransactionsCommand).not.toHaveBeenCalled();

    component.postInterestSavingsAccountForm.patchValue({ transactionDate: new Date(2026, 9, 12) });

    // Duplicate while in flight sends only one request
    component.submit();
    component.submit();
    expect(executeSavingsAccountTransactionsCommand).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    inFlight.next({});
    expect(navigate).toHaveBeenCalledTimes(1);
    inFlight.complete();
    expect(component.isSubmitting).toBe(true);

    // Resetting for the error/retry case (simulating a fresh submission state)
    component.isSubmitting = false;

    // Error resets isSubmitting so retry succeeds
    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(navigate).toHaveBeenCalledTimes(1);

    component.submit();
    expect(executeSavingsAccountTransactionsCommand).toHaveBeenCalledTimes(3);
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});
