/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from '@jest/globals';
import { SavingProductSettingsStepComponent } from './saving-product-settings-step.component';

describe('SavingProductSettingsStepComponent', () => {
  /** A product saved with a lock-in of 3 months, as GET /savingsproducts/{id}?template=true returns it */
  const productWithLockin: any = {
    id: 6,
    lockinPeriodFrequency: 3,
    lockinPeriodFrequencyType: { id: 2, code: 'savings.lockin.savingsPeriodFrequencyType.months', value: 'Months' },
    lockinPeriodFrequencyTypeOptions: [
      { id: 0, value: 'Days' },
      { id: 1, value: 'Weeks' },
      { id: 2, value: 'Months' },
      { id: 3, value: 'Years' }
    ],
    taxGroupOptions: []
  };

  function createComponentWithTemplate(savingProductsTemplate: any): SavingProductSettingsStepComponent {
    TestBed.configureTestingModule({});

    const component = TestBed.runInInjectionContext(() => new SavingProductSettingsStepComponent());
    component.savingProductsTemplate = savingProductsTemplate;
    component.ngOnInit();

    return component;
  }

  it('keeps the saved lock-in while Enable Lock-in Period stays ticked', () => {
    const component = createComponentWithTemplate(productWithLockin);

    expect(component.savingProductSettingsForm.value.enableLockinPeriod).toBe(true);
    expect(component.savingProductSettings).toEqual(
      expect.objectContaining({ lockinPeriodFrequency: 3, lockinPeriodFrequencyType: 2 })
    );
    expect(component.savingProductSettings).not.toHaveProperty('enableLockinPeriod');
  });

  it('sends a null lock-in when Enable Lock-in Period is unticked, so Fineract removes the saved one', () => {
    const component = createComponentWithTemplate(productWithLockin);

    component.savingProductSettingsForm.get('enableLockinPeriod').setValue(false);

    expect(component.savingProductSettings).toEqual(expect.objectContaining({ lockinPeriodFrequency: null }));
    // Fineract clears the type with the frequency. A null type breaks the audit trail view of the request.
    expect(component.savingProductSettings).not.toHaveProperty('lockinPeriodFrequencyType');
    expect(component.savingProductSettings).not.toHaveProperty('enableLockinPeriod');
  });

  it('sends no lock-in fields when the product has no lock-in, so a save leaves the lock-in as it is', () => {
    // The create template and a product saved without a lock-in both come without lockinPeriodFrequency
    const component = createComponentWithTemplate({
      lockinPeriodFrequencyTypeOptions: productWithLockin.lockinPeriodFrequencyTypeOptions,
      taxGroupOptions: []
    });

    expect(component.savingProductSettingsForm.value.enableLockinPeriod).toBeFalsy();
    expect(component.savingProductSettings).not.toHaveProperty('lockinPeriodFrequency');
    expect(component.savingProductSettings).not.toHaveProperty('lockinPeriodFrequencyType');
  });
});
