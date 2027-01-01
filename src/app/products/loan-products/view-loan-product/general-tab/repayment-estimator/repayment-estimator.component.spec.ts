/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it } from '@jest/globals';

import { SettingsService } from 'app/settings/settings.service';
import { RepaymentEstimatorComponent } from './repayment-estimator.component';
import { positionOf, sliderScale, valueAt } from './term-range';

const PRODUCT = {
  currency: { code: 'USD', decimalPlaces: 2 },
  principal: 10000,
  minPrincipal: 1000,
  maxPrincipal: 50000,
  numberOfRepayments: 12,
  minNumberOfRepayments: 3,
  maxNumberOfRepayments: 36,
  repaymentEvery: 1,
  repaymentFrequencyType: { id: 2, value: 'Months' },
  interestRatePerPeriod: 1,
  annualInterestRate: 12,
  interestRateFrequencyType: { id: 2, value: 'Per month' },
  amortizationType: { id: 1 },
  interestType: { id: 0 },
  interestCalculationPeriodType: { id: 1 },
  daysInYearType: { id: 365 },
  daysInMonthType: { id: 30 },
  charges: [] as any[]
};

describe('RepaymentEstimatorComponent', () => {
  function create(product = {}): ComponentFixture<RepaymentEstimatorComponent> {
    TestBed.configureTestingModule({
      imports: [
        RepaymentEstimatorComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2027, 0, 1), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        }
      ]
    });
    const fixture = TestBed.createComponent(RepaymentEstimatorComponent);
    fixture.componentRef.setInput('product', { ...PRODUCT, ...product });
    fixture.detectChanges();
    return fixture;
  }

  function type(fixture: ComponentFixture<RepaymentEstimatorComponent>, name: string, value: string): void {
    const input = fixture.nativeElement.querySelector(`input[formcontrolname=${name}]`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('starts with the defaults of the product', () => {
    const fixture = create();
    expect(fixture.componentInstance.request()).toEqual({ principal: 10000, repayments: 12, rate: 1 });
    expect(fixture.nativeElement.querySelector('.figures .main').textContent).toContain('$888.49');
    expect(fixture.componentInstance.isChanged()).toBe(false);
  });

  it('follows what is typed and goes back to the defaults', () => {
    const fixture = create();
    type(fixture, 'principal', '20000');
    expect(fixture.componentInstance.estimate().principal).toBe(20000);
    expect(fixture.componentInstance.isChanged()).toBe(true);

    fixture.nativeElement.querySelector('.reset').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.estimate().principal).toBe(10000);
  });

  it.each([
    [
      'principal',
      '999'
    ],
    [
      'principal',
      ''
    ],
    [
      'repayments',
      '37'
    ],
    [
      'repayments',
      '4.5'
    ],
    [
      'rate',
      '-1'
    ]
  ])('keeps the last result when %s is "%s"', (name, value) => {
    const fixture = create();
    type(fixture, name, value);
    expect(fixture.componentInstance.form.valid).toBe(false);
    expect(fixture.componentInstance.request()).toEqual({ principal: 10000, repayments: 12, rate: 1 });
  });

  it('shows at once why the result does not follow', () => {
    const fixture = create();
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
    type(fixture, 'principal', '999');
    expect(fixture.nativeElement.querySelector('mat-error').textContent).toContain('productEstimate.outsideLimits');
  });

  it('asks for at least the smallest amount of the currency', () => {
    const currency = { code: 'XAF', decimalPlaces: 0, inMultiplesOf: 50 };
    const fixture = create({ currency, minPrincipal: undefined });
    type(fixture, 'principal', '49');
    expect(fixture.componentInstance.form.valid).toBe(false);
    type(fixture, 'principal', '50');
    expect(fixture.componentInstance.estimate().total).toBeGreaterThanOrEqual(50);
  });

  it('only has a slider for terms with both limits', () => {
    const fixture = create({ maxPrincipal: undefined });
    expect(fixture.nativeElement.querySelectorAll('mat-slider')).toHaveLength(1);
    const hints = fixture.nativeElement.querySelector('.terms').textContent;
    expect(hints).toContain('productEstimate.from');
    expect(hints).toContain('productEstimate.noLimits');
  });

  it('moves the value with the slider', () => {
    const fixture = create();
    fixture.componentInstance.slide('repayments', 33);
    fixture.detectChanges();
    expect(fixture.componentInstance.request().repayments).toBe(36);
  });

  it('shows the yearly rate only when the product states another one', () => {
    expect(create().nativeElement.textContent).toContain('productEstimate.perYear');
    TestBed.resetTestingModule();
    const yearly = create({ interestRatePerPeriod: 12, interestRateFrequencyType: { id: 3, value: 'Per year' } });
    expect(yearly.nativeElement.textContent).not.toContain('productEstimate.perYear');
  });

  it('still estimates a product whose default is outside its limits', () => {
    const fixture = create({ principal: 500 });
    expect(fixture.componentInstance.estimate().principal).toBe(500);
    expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();
  });

  it('asks for a rate instead of assuming none when the product follows a floating rate', () => {
    const fixture = create({
      isLinkedToFloatingInterestRates: true,
      interestRatePerPeriod: undefined,
      annualInterestRate: undefined,
      interestRateFrequencyType: { id: 5, value: 'Invalid' }
    });
    const text = () => fixture.nativeElement.textContent;
    expect(fixture.componentInstance.estimate()).toBeNull();
    expect(text()).toContain('productEstimate.enterRate');
    expect(text()).not.toContain('Invalid');
    expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();

    type(fixture, 'rate', '12');
    expect(fixture.nativeElement.querySelector('.figures .main').textContent).toContain('$888.49');
    expect(text()).not.toContain('productEstimate.enterRate');

    fixture.nativeElement.querySelector('.reset').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.estimate()).toBeNull();
  });

  it('says what the estimate leaves out', () => {
    const fixture = create({
      multiDisburseLoan: true,
      useBorrowerCycle: true,
      charges: [{ amount: 5, chargeTimeType: { id: 2 }, chargeCalculationType: { id: 1 } }]
    });
    expect(fixture.componentInstance.notes()).toEqual([
      'productEstimate.noteDatedFees',
      'productEstimate.noteTranches',
      'productEstimate.noteLoanCycle'
    ]);
  });

  it('opens the whole schedule on request', () => {
    const fixture = create();
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    fixture.nativeElement.querySelector('.toggle').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).toHaveLength(12);
  });
});

describe('slider scale', () => {
  const range = { min: 1000, max: 50000 };

  it('reaches both limits', () => {
    const scale = sliderScale(range, 1);
    expect(valueAt(0, range, scale)).toBe(1000);
    expect(valueAt(scale.last, range, scale)).toBe(50000);
    expect(positionOf(50000, range, scale)).toBe(scale.last);
    expect(valueAt(positionOf(10000, range, scale), range, scale)).toBe(10000);
  });

  it('is left out without a range', () => {
    expect(sliderScale({ min: 5, max: null }, 1)).toBeNull();
    expect(sliderScale({ min: 5, max: 5 }, 1)).toBeNull();
  });
});
