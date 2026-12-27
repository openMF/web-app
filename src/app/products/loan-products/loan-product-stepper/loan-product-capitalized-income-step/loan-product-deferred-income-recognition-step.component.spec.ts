/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { DeferredIncomeRecognition } from '../loan-product-payment-strategy-step/payment-allocation-model';
import { LoanProductDeferredIncomeRecognitionStepComponent } from './loan-product-deferred-income-recognition-step.component';

describe('LoanProductDeferredIncomeRecognitionStepComponent - charge amortization', () => {
  function setup(chargeAmortization?: DeferredIncomeRecognition['chargeAmortization']) {
    TestBed.configureTestingModule({ providers: [UntypedFormBuilder] });
    const component = TestBed.runInInjectionContext(() => new LoanProductDeferredIncomeRecognitionStepComponent());
    const emitted: any[] = [];
    component.setViewChildForm.subscribe((form: UntypedFormGroup) => emitted.push(form.getRawValue()));
    component.deferredIncomeRecognition = {
      capitalizedIncome: { enableIncomeCapitalization: false },
      buyDownFee: { enableBuyDownFee: false },
      chargeAmortization
    };
    component.ngOnInit();
    return { form: component.loanDeferredIncomeRecognitionForm, emitted };
  }

  it('starts from the saved flag and reports each change', () => {
    const { form, emitted } = setup({ enableChargeAmortization: true });
    expect(emitted.at(-1).enableChargeAmortization).toBe(true);

    form.get('enableChargeAmortization').setValue(false);
    expect(emitted.at(-1).enableChargeAmortization).toBe(false);
  });

  it('has no switch when the server does not support charge amortization', () => {
    const { form, emitted } = setup();

    expect(form.contains('enableChargeAmortization')).toBe(false);
    expect(emitted.at(-1)).toEqual({ enableIncomeCapitalization: false, enableBuyDownFee: false });
  });
});
