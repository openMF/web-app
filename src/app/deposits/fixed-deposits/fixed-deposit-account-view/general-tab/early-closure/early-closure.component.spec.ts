/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { TranslateModule } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { DepositGrowth, balanceOn } from '../deposit-growth';
import { EarlyClosureComponent } from './early-closure.component';

const TODAY = new Date(2026, 11, 31);
const GROWTH: DepositGrowth = {
  start: new Date(2026, 6, 22),
  lastDay: 365,
  actual: [
    { day: 0, balance: 5000 },
    { day: 162, balance: 5119.73 }
  ],
  knownUntil: 162,
  expected: { from: { day: 162, balance: 5119.73 }, to: { day: 365, balance: 5256.32 } }
};

describe('EarlyClosureComponent', () => {
  let fixture: ComponentFixture<EarlyClosureComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        EarlyClosureComponent,
        TranslateModule.forRoot()
      ],
      providers: [provideNativeDateAdapter()]
    }).compileComponents();
    fixture = TestBed.createComponent(EarlyClosureComponent);
    const inputs = {
      growth: GROWTH,
      currencyCode: 'USD',
      maturityAmount: 5256.32,
      from: TODAY,
      until: new Date(2027, 6, 21),
      date: TODAY
    };
    Object.entries(inputs).forEach((entry) => fixture.componentRef.setInput(entry[0], entry[1]));
    fixture.detectChanges();
  });

  it('compares the balance of today with the maturity amount', () => {
    expect(fixture.nativeElement.textContent).toContain('$5,119.73');
    expect(fixture.nativeElement.textContent).toContain('$136.59');
  });

  it('uses the expected balance of a coming day', () => {
    fixture.componentInstance.pick(new Date(2027, 2, 15));

    expect(fixture.componentInstance.balance()).toBe(balanceOn(GROWTH, 236).balance);
    expect(fixture.componentInstance.lessThanMaturity()).toBeLessThan(136.59);
  });

  it('ignores cleared dates and days outside the range', () => {
    fixture.componentInstance.pick(null);
    fixture.componentInstance.pick(new Date(2026, 11, 30));
    fixture.componentInstance.pick(new Date(2027, 6, 22));

    expect(fixture.componentInstance.date()).toEqual(TODAY);
  });

  it('puts the last accepted day back in the field after a rejected edit', () => {
    const field: HTMLInputElement = fixture.nativeElement.querySelector('input');
    const type = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    type('3/15/2027');
    expect(fixture.componentInstance.date()).toEqual(new Date(2027, 2, 15));

    [
      '7/22/2027',
      'not a date',
      ''
    ].forEach((text) => {
      type(text);
      expect(field.value).toBe('3/15/2027');
      expect(fixture.componentInstance.date()).toEqual(new Date(2027, 2, 15));
    });
  });

  it('closes the account only on the day itself', () => {
    const close = jest.fn();
    fixture.componentInstance.closeAccount.subscribe(close);
    fixture.nativeElement.querySelector('.close').click();
    expect(close).toHaveBeenCalledTimes(1);

    fixture.componentInstance.pick(new Date(2027, 2, 15));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.close')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('depositGrowth.notYet');
  });
});
