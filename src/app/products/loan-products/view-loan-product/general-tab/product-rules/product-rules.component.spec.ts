/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, expect, it } from '@jest/globals';

import { ProductRulesComponent } from './product-rules.component';

const FLAT = {
  id: 1,
  name: 'Opening fee',
  amount: 25,
  currency: { code: 'USD' },
  chargeTimeType: { id: 1 },
  chargeCalculationType: { id: 1, value: 'Flat' }
};

describe('ProductRulesComponent', () => {
  function create(product: any): ComponentFixture<ProductRulesComponent> {
    TestBed.configureTestingModule({
      imports: [
        ProductRulesComponent,
        TranslateModule.forRoot()
      ]
    });
    const fixture = TestBed.createComponent(ProductRulesComponent);
    fixture.componentRef.setInput('product', { currency: { code: 'USD' }, charges: [], ...product });
    fixture.detectChanges();
    return fixture;
  }

  const cards = (fixture: ComponentFixture<unknown>) =>
    [...fixture.nativeElement.querySelectorAll('.card')].map((card: HTMLElement) => card.textContent);

  it('says so when there are no fees, and always when a loan is in arrears', () => {
    const [
      fees,
      late
    ] = cards(create({}));
    expect(fees).toContain('productEstimate.noFees');
    expect(late).toContain('productEstimate.arrears');
  });

  it('shows late fees with the late payment, not with the other fees', () => {
    const [
      fees,
      late
    ] = cards(
      create({ charges: [
          FLAT,
          { ...FLAT, id: 2, name: 'Late fee', penalty: true }
        ] })
    );
    expect(fees).toContain('Opening fee');
    expect(fees).toContain('$25.00');
    expect(fees).not.toContain('Late fee');
    expect(late).toContain('Late fee');
  });

  it('shows amounts with the decimals of their currency', () => {
    const currency = { code: 'BHD', decimalPlaces: 3 };
    const fixture = create({ currency, inArrearsTolerance: 0.004, charges: [{ ...FLAT, amount: 0.004, currency }] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { productEstimate: { tolerance: 'Up to {{amount}}' } });
    translate.use('en');
    fixture.detectChanges();
    const [
      fees,
      late
    ] = cards(fixture);
    expect(fees).toContain('0.004');
    expect(late).toMatch(/Up to \D*0\.004/);
  });

  it('lists the steps of an overdue loan', () => {
    const fixture = create({ graceOnArrearsAgeing: 5, overdueDaysForNPA: 90, inArrearsTolerance: 50 });
    expect(fixture.nativeElement.querySelectorAll('.steps li')).toHaveLength(3);
    expect(cards(fixture)[1]).toContain('productEstimate.tolerance');
  });
});
