/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';

import { FixedDepositProductCurrencyStepComponent } from './fixed-deposit-products/fixed-deposit-product-stepper/fixed-deposit-product-currency-step/fixed-deposit-product-currency-step.component';
import { RecurringDepositProductCurrencyStepComponent } from './recurring-deposit-products/recurring-deposit-product-stepper/recurring-deposit-product-currency-step/recurring-deposit-product-currency-step.component';

function createFixedDepositStep(template: any) {
  const component = TestBed.runInInjectionContext(() => new FixedDepositProductCurrencyStepComponent());
  component.fixedDepositProductsTemplate = template;
  component.ngOnInit();
  return { form: component.fixedDepositProductCurrencyForm, value: () => component.fixedDepositProductCurrency };
}

function createRecurringDepositStep(template: any) {
  const component = TestBed.runInInjectionContext(() => new RecurringDepositProductCurrencyStepComponent());
  component.recurringDepositProductsTemplate = template;
  component.ngOnInit();
  return {
    form: component.recurringDepositProductCurrencyForm,
    value: () => component.recurringDepositProductCurrency
  };
}

describe.each([
  { name: 'fixed', createStep: createFixedDepositStep },
  { name: 'recurring', createStep: createRecurringDepositStep }
])('Currency step of a $name deposit product', ({ createStep }) => {
  const currencyOptions = [{ code: 'USD' }];
  const savedProduct = {
    id: 5,
    currency: { code: 'USD', decimalPlaces: 0, inMultiplesOf: 100 },
    currencyOptions
  };

  it('sends the multiples value of a saved product when the checkbox is ticked', () => {
    expect(createStep(savedProduct).value().inMultiplesOf).toBe(100);
  });

  it('sends null when the multiples checkbox of a saved product is unticked', () => {
    const { form, value } = createStep(savedProduct);

    form.get('setMultiples').setValue(false);

    expect(value()).toEqual({ currencyCode: 'USD', digitsAfterDecimal: 0, inMultiplesOf: null });
  });

  it('does not send the multiples of a new product when the checkbox is not ticked', () => {
    expect(createStep({ currencyOptions }).value()).not.toHaveProperty('inMultiplesOf');
  });
});
