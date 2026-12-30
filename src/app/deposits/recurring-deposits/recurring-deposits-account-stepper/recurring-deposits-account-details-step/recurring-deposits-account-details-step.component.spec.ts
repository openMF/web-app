/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { Subject } from 'rxjs';
import { RecurringDepositsService } from '../../recurring-deposits.service';
import { RecurringDepositsAccountDetailsStepComponent } from './recurring-deposits-account-details-step.component';

describe('RecurringDepositsAccountDetailsStepComponent', () => {
  /** One pending reply for each product, so a test can pick the order they arrive in. */
  let replies: Record<number, Subject<any>>;
  let loadedProducts: number[];
  let component: RecurringDepositsAccountDetailsStepComponent;

  beforeEach(() => {
    replies = { 1: new Subject(), 2: new Subject() };
    loadedProducts = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RecurringDepositsService,
          useValue: { getRecurringDepositsAccountTemplate: (_: any, id: number) => replies[id] }
        },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 24) } },
        { provide: Dates, useValue: {} }
      ]
    });
    component = TestBed.runInInjectionContext(() => new RecurringDepositsAccountDetailsStepComponent());
    component.recurringDepositsAccountTemplate = { clientId: 12 };
    component.recurringDepositsAccountProductTemplate.subscribe((template: any) =>
      loadedProducts.push(template.depositProductId)
    );
    component.ngOnInit();
  });

  function selectProduct(id: number) {
    component.recurringDepositAccountDetailsForm.get('productId')!.setValue(id);
  }

  it('ignores the late reply of a product that is no longer selected', () => {
    selectProduct(1);
    selectProduct(2);
    replies[2].next({ depositProductId: 2 });
    replies[1].next({ depositProductId: 1 });

    expect(loadedProducts).toEqual([2]);
  });

  it('still loads the next product after one fails to load', () => {
    selectProduct(1);
    replies[1].error(new Error('Server error'));
    selectProduct(2);
    replies[2].next({ depositProductId: 2 });

    expect(loadedProducts).toEqual([2]);
  });

  it.each([
    { owner: { clientId: 12 }, request: [
        12,
        1,
        false
      ] },
    { owner: { groupId: 13 }, request: [
        13,
        1,
        true
      ] }
  ])('loads the product for the owner of the account: $owner', ({ owner, request }) => {
    const getTemplate = jest.spyOn(TestBed.inject(RecurringDepositsService), 'getRecurringDepositsAccountTemplate');
    const ownerComponent = TestBed.runInInjectionContext(() => new RecurringDepositsAccountDetailsStepComponent());
    ownerComponent.recurringDepositsAccountTemplate = owner;
    ownerComponent.ngOnInit();

    ownerComponent.recurringDepositAccountDetailsForm.get('productId')!.setValue(1);

    expect(getTemplate).toHaveBeenCalledWith(...request);
  });
});
