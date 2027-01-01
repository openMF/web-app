/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { SettingsService } from 'app/settings/settings.service';
import { RepaymentChartComponent, axisTicks } from './repayment-chart.component';

function estimate(count: number, fees = 0): any {
  return {
    installments: Array.from({ length: count }, (_, index) => ({
      number: index + 1,
      dueDate: new Date(2027, index + 1, 1),
      principal: 80,
      interest: 20 - fees,
      fees,
      total: 100,
      balance: (count - index - 1) * 80
    }))
  };
}

describe('RepaymentChartComponent', () => {
  let fixture: ComponentFixture<RepaymentChartComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        RepaymentChartComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    fixture = TestBed.createComponent(RepaymentChartComponent);
    fixture.componentRef.setInput('currencyCode', 'USD');
    show(estimate(12));
  });

  function show(value: any): void {
    fixture.componentRef.setInput('estimate', value);
    fixture.detectChanges();
  }

  function press(key: string): void {
    fixture.nativeElement.querySelector('.plot').dispatchEvent(new KeyboardEvent('keydown', { key }));
    fixture.detectChanges();
  }

  it('uses round axis values that reach the highest payment', () => {
    expect(axisTicks(943)).toEqual([
      0,
      250,
      500,
      750,
      1000
    ]);
    expect(axisTicks(100)).toEqual([
      0,
      25,
      50,
      75,
      100
    ]);
    expect(axisTicks(0)).toEqual([
      0,
      0.25,
      0.5,
      0.75,
      1
    ]);
  });

  it('draws one column per installment and only the parts there are', () => {
    const columns = fixture.componentInstance.columns();
    expect(columns[0].path.match(/M/g)).toHaveLength(12);
    expect(columns[2].path).toBe('');
    expect(fixture.nativeElement.querySelector('.key.fees')).toBeNull();

    show(estimate(12, 5));
    expect(fixture.componentInstance.columns()[2].path.match(/M/g)).toHaveLength(12);
    expect(fixture.nativeElement.querySelector('.key.fees')).not.toBeNull();
  });

  it('moves between installments with the keyboard and stays inside', () => {
    press('ArrowLeft');
    expect(fixture.componentInstance.pickedIndex()).toBe(0);
    press('ArrowRight');
    expect(fixture.componentInstance.picked().number).toBe(2);
    press('End');
    press('ArrowRight');
    expect(fixture.componentInstance.picked().number).toBe(12);
  });

  it('picks the installment under the pointer', () => {
    const plot = { getBoundingClientRect: () => ({ left: 100, width: 1200 }) };
    fixture.componentInstance.point({ currentTarget: plot, clientX: 750 } as any);
    expect(fixture.componentInstance.picked().number).toBe(7);
  });

  it('keeps a picked installment that still exists, else the last one', () => {
    press('End');
    show(estimate(24));
    expect(fixture.componentInstance.picked().number).toBe(12);
    show(estimate(6));
    expect(fixture.componentInstance.picked().number).toBe(6);
  });

  it('lets the columns of a long loan touch', () => {
    show(estimate(360));
    expect(fixture.componentInstance.isSeparate()).toBe(false);
  });
});
