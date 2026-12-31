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
import { DepositGrowth } from '../deposit-growth';
import { GrowthChartComponent } from './growth-chart.component';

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

describe('GrowthChartComponent', () => {
  let fixture: ComponentFixture<GrowthChartComponent>;
  let chart: GrowthChartComponent;
  let picked: Date[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        GrowthChartComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(GrowthChartComponent);
    chart = fixture.componentInstance;
    fixture.componentRef.setInput('growth', GROWTH);
    fixture.componentRef.setInput('currencyCode', 'USD');
    picked = [];
    chart.picked.subscribe((date) => picked.push(date));
    fixture.detectChanges();
  });

  function press(key: string): void {
    fixture.nativeElement.querySelector('.plot').dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    fixture.detectChanges();
  }

  it('draws the known balance as steps and the rest as a curve that starts where it ends', () => {
    expect(chart.actualLine()).toMatch(/^M0,100H/);
    expect(chart.expectedLine().split('L')[0]).toBe(`M${chart.leftOf(162)},${chart.topOf(5119.73)}`);
    expect(chart.todayLeft()).toBeCloseTo((162 / 365) * 100, 5);
  });

  it('moves by day and by month with the keyboard, within the term', () => {
    press('ArrowRight');
    expect(chart.described()).toMatchObject({ day: 163, isExpected: true });
    press('PageUp');
    expect(chart.active()).toBe(193);
    press('End');
    press('ArrowRight');
    expect(chart.active()).toBe(365);
    press('Home');
    press('ArrowLeft');
    expect(chart.active()).toBe(0);
  });

  it('describes the day to screen readers', () => {
    press('Home');
    const text = fixture.nativeElement.querySelector('.plot').getAttribute('aria-valuetext');

    expect(text).toContain('22 July 2026');
    expect(text).toContain('$5,000.00');
  });

  it('picks a day only when picking is allowed', () => {
    press('Enter');
    expect(picked).toEqual([]);

    fixture.componentRef.setInput('canPick', true);
    press('ArrowRight');
    press('Enter');
    expect(picked).toEqual([new Date(2027, 0, 1)]);
  });

  it('picks the tapped day although touch screens leave the chart before the click', () => {
    fixture.componentRef.setInput('canPick', true);
    const plot: HTMLElement = fixture.nativeElement.querySelector('.plot');
    plot.getBoundingClientRect = () => ({ left: 0, width: 365 }) as DOMRect;
    [
      'pointerdown',
      'pointerup',
      'pointerleave'
    ].forEach((type) => plot.dispatchEvent(new MouseEvent(type, { clientX: 200 })));
    plot.dispatchEvent(new FocusEvent('focus'));
    plot.dispatchEvent(new MouseEvent('click', { clientX: 200, detail: 1 }));

    expect(picked).toEqual([new Date(2027, 1, 7)]);
  });

  it('keeps the described day for a click without a position', () => {
    fixture.componentRef.setInput('canPick', true);
    press('ArrowRight');
    fixture.nativeElement.querySelector('.plot').click();

    expect(picked).toEqual([new Date(2027, 0, 1)]);
  });

  it('forgets the chosen day when the growth changes to a shorter term', () => {
    press('End');
    fixture.componentRef.setInput('growth', {
      ...GROWTH,
      lastDay: 90,
      actual: [{ day: 0, balance: 5000 }],
      knownUntil: 30,
      expected: { from: { day: 30, balance: 5000 }, to: { day: 90, balance: 5060 } }
    });
    fixture.detectChanges();

    expect(chart.active()).toBeNull();
    expect(fixture.nativeElement.querySelector('.plot').getAttribute('aria-valuenow')).toBe('30');
  });

  it('marks the day of an early closure on the line', () => {
    expect(fixture.nativeElement.querySelector('.dot.close')).toBeNull();
    fixture.componentRef.setInput('closeDate', new Date(2026, 11, 31));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.dot.close')).not.toBeNull();
    expect(chart.closeMark()).toEqual({ left: chart.leftOf(162), top: chart.topOf(5119.73) });
  });

  it('shortens large amounts but keeps neighbouring labels apart', () => {
    fixture.componentRef.setInput('growth', {
      ...GROWTH,
      actual: [{ day: 0, balance: 1000000 }],
      expected: { from: { day: 162, balance: 1000000 }, to: { day: 365, balance: 1600000 } }
    });
    expect(chart.tickLabel(1200000)).toBe('1.2M');

    fixture.componentRef.setInput('growth', {
      ...GROWTH,
      actual: [
        { day: 0, balance: 4000000 },
        { day: 7, balance: 4000767.19 }
      ],
      expected: null
    });
    expect(new Set(chart.ticks().map((tick) => chart.tickLabel(tick))).size).toBe(chart.ticks().length);
  });
});
