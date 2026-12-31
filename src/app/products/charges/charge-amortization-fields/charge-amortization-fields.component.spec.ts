/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { DestroyRef } from '@angular/core';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { addChargeAmortization, ChargeAmortizationFormGroup } from '../models/charge-amortization';
import { ChargeAmortizationDetailsComponent } from '../charge-amortization-details/charge-amortization-details.component';
import { ChargeAmortizationFieldsComponent } from './charge-amortization-fields.component';

const option = (id: string) => ({ id, code: id, value: id });
const template = {
  amortizationPeriodTypeOptions: [
    option('NONE'),
    option('FULL_LOAN_TERM'),
    option('NUMBER_OF_DAYS')
  ],
  amortizationCalculationTypeOptions: [
    option('FLAT'),
    option('EFFECTIVE_RATE')
  ],
  amortizationIncomeTypeOptions: [
    option('FEE'),
    option('INTEREST')
  ]
};

describe('charge amortization components', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        ChargeAmortizationFieldsComponent,
        ChargeAmortizationDetailsComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ]
    });
  });

  function renderFields(periodType: string) {
    const chargeForm = new UntypedFormGroup({
      chargeAppliesTo: new UntypedFormControl(1),
      chargeTimeType: new UntypedFormControl(1),
      penalty: new UntypedFormControl(false)
    });
    addChargeAmortization(chargeForm, template, TestBed.inject(DestroyRef));
    const form = chargeForm.get('amortization') as ChargeAmortizationFormGroup;
    form.controls.periodType.setValue(periodType);
    const fixture = TestBed.createComponent(ChargeAmortizationFieldsComponent);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('template', template);
    fixture.detectChanges();
    const controls = Array.from(fixture.nativeElement.querySelectorAll('[formcontrolname]')).map((element) =>
      (element as Element).getAttribute('formcontrolname')
    );
    return { controls, calculationTypes: fixture.componentInstance.calculationTypeOptions.map(({ id }) => id) };
  }

  it('shows only the period until one is chosen', () => {
    expect(renderFields('NONE').controls).toEqual(['periodType']);
  });

  it('offers the effective rate over the full loan term', () => {
    const { controls, calculationTypes } = renderFields('FULL_LOAN_TERM');

    expect(controls).toEqual([
      'periodType',
      'calculationType',
      'incomeType'
    ]);
    expect(calculationTypes).toEqual([
      'FLAT',
      'EFFECTIVE_RATE'
    ]);
  });

  it('asks for the days and offers only the flat calculation for a number of days', () => {
    const { controls, calculationTypes } = renderFields('NUMBER_OF_DAYS');

    expect(controls).toEqual([
      'periodType',
      'days',
      'calculationType',
      'incomeType'
    ]);
    expect(calculationTypes).toEqual(['FLAT']);
  });

  function renderDetails(charge: object): string {
    const fixture = TestBed.createComponent(ChargeAmortizationDetailsComponent);
    fixture.componentRef.setInput('charge', charge);
    fixture.detectChanges();
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ').trim();
  }

  it('lists the settings of an amortized charge', () => {
    const text = renderDetails({
      amortizationPeriodType: option('NUMBER_OF_DAYS'),
      amortizationDays: 45,
      amortizationCalculationType: option('FLAT'),
      amortizationIncomeType: option('INTEREST')
    });

    expect(text).toContain('NUMBER_OF_DAYS');
    expect(text).toContain('45');
    expect(text).toContain('FLAT');
    expect(text).toContain('INTEREST');
  });

  it('shows nothing for a charge without amortization or from an older server', () => {
    expect(renderDetails({ amortizationPeriodType: option('NONE') })).toBe('');
    expect(renderDetails({})).toBe('');
  });
});
