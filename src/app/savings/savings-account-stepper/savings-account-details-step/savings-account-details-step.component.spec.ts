/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { Subject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsAccountDetailsStepComponent } from './savings-account-details-step.component';

describe('SavingsAccountDetailsStepComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  it('starts a new application on the business date, the latest date the form accepts', () => {
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: { businessDate } },
        { provide: Dates, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new SavingsAccountDetailsStepComponent());
    component.savingsAccountTemplate = { clientId: 2, productOptions: [] };
    jest.spyOn(component, 'buildDependencies').mockImplementation(() => undefined);

    component.ngOnInit();

    expect(component.savingsAccountDetailsForm.value.submittedOnDate).toBe(businessDate);
    expect(component.maxDate).toBe(businessDate);
    expect(component.savingsAccountDetailsForm.controls.submittedOnDate.valid).toBe(true);
  });

  describe('when the product changes', () => {
    let replies: Record<number, Subject<any>>;
    let loadedProducts: number[];
    let selectProduct: (productId: number) => void;

    beforeEach(() => {
      replies = { 1: new Subject(), 2: new Subject() };
      loadedProducts = [];
      TestBed.configureTestingModule({
        providers: [
          FormBuilder,
          {
            provide: SavingsService,
            useValue: { getSavingsAccountTemplate: (_entityId: string, productId: number) => replies[productId] }
          },
          { provide: SettingsService, useValue: { businessDate } },
          { provide: Dates, useValue: {} }
        ]
      });
      const component = TestBed.runInInjectionContext(() => new SavingsAccountDetailsStepComponent());
      component.savingsAccountTemplate = { clientId: 2, productOptions: [] };
      component.savingsAccountProductTemplate.subscribe((template: any) =>
        loadedProducts.push(template.savingsProductId)
      );
      component.ngOnInit();
      selectProduct = (productId) => component.savingsAccountDetailsForm.controls.productId.setValue(productId);
    });

    it('ignores the late reply of a product that is no longer selected', () => {
      selectProduct(2);
      selectProduct(1);
      replies[1].next({ savingsProductId: 1 });
      replies[2].next({ savingsProductId: 2 });

      expect(loadedProducts).toEqual([1]);
    });

    it('still loads the next product after one fails to load', () => {
      selectProduct(1);
      replies[1].error(new Error('Server error'));
      selectProduct(2);
      replies[2].next({ savingsProductId: 2 });

      expect(loadedProducts).toEqual([2]);
    });
  });
});
