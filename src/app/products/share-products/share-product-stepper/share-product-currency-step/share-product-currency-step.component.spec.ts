/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ShareProductCurrencyStepComponent } from './share-product-currency-step.component';

describe('ShareProductCurrencyStepComponent', () => {
  function create(template: any): ShareProductCurrencyStepComponent {
    TestBed.configureTestingModule({});
    const component = TestBed.runInInjectionContext(() => new ShareProductCurrencyStepComponent());
    component.shareProductsTemplate = {
      currencyOptions: [
        { code: 'USD' },
        { code: 'EUR' }
      ],
      ...template
    };
    component.ngOnInit();
    return component;
  }

  it.each([
    undefined,
    null,
    0
  ])('sends all three currency fields of a saved product with multiples %s', (inMultiplesOf) => {
    const component = create({ id: 1, currency: { code: 'USD', decimalPlaces: 2, inMultiplesOf } });

    component.shareProductCurrencyForm.patchValue({ currencyCode: 'EUR', digitsAfterDecimal: 0 });

    expect(component.shareProductCurrency).toEqual({
      currencyCode: 'EUR',
      digitsAfterDecimal: 0,
      inMultiplesOf: null
    });
  });

  it('clears the multiples of a saved product when the checkbox is unticked', () => {
    const component = create({ id: 1, currency: { code: 'USD', decimalPlaces: 2, inMultiplesOf: 5 } });
    expect(component.shareProductCurrency.inMultiplesOf).toBe(5);

    component.shareProductCurrencyForm.patchValue({ setMultiples: false });

    expect(component.shareProductCurrency.inMultiplesOf).toBeNull();
  });

  it('leaves the multiples out of a new product that has none', () => {
    const component = create({ digitsAfterDecimal: 2 });

    expect(component.shareProductCurrency).toEqual({ currencyCode: 'USD', digitsAfterDecimal: 2 });
  });
});
