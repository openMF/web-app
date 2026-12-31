/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { DatePipe } from '@angular/common';
import { DayBalance } from '../statement';
import { BalanceChartComponent } from './balance-chart.component';

const day = (month: number, balance: number, ...transactionIds: number[]): DayBalance => ({
  date: new Date(2026, month - 1, 15),
  balance,
  in: 0,
  out: 0,
  transactionIds
});

describe('BalanceChartComponent', () => {
  let fixture: ComponentFixture<BalanceChartComponent>;
  let component: BalanceChartComponent;
  let picked: number[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        BalanceChartComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        Dates,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    fixture = TestBed.createComponent(BalanceChartComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('days', [
      day(1, 100, 1),
      day(3, 300, 2, 3),
      day(6, 150, 4)
    ]);
    picked = [];
    component.picked.subscribe((id) => picked.push(id));
    fixture.detectChanges();
  });

  const plot = (): HTMLElement => fixture.nativeElement.querySelector('.plot');
  const press = (key: string) => {
    plot().dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    fixture.detectChanges();
  };

  it('draws the balance as steps that hold until the next day', () => {
    expect(component.line()).toMatch(/^M0,[\d.]+H[\d.]+V0H100V50$/);
  });

  it('marks the latest day until another one is selected', () => {
    expect(component.marked().day.balance).toBe(150);

    fixture.componentRef.setInput('selectedId', 2);

    expect(component.marked().day.balance).toBe(300);
  });

  it('moves with the arrow keys and picks the last transaction of the day', () => {
    press('ArrowLeft');
    expect(plot().getAttribute('aria-valuetext')).toContain('15 March 2026');
    expect(plot().getAttribute('aria-valuenow')).toBe('2');

    press('Enter');
    expect(picked).toEqual([3]);
  });

  it('stays on the chart at its ends', () => {
    press('ArrowRight');
    expect(component.marked().day.balance).toBe(150);
    press('Home');
    press('ArrowLeft');
    expect(component.marked().day.balance).toBe(100);
  });

  it('points at the nearest day', () => {
    jest.spyOn(plot(), 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100 } as DOMRect);

    component.point({ clientX: 45, currentTarget: plot() } as unknown as PointerEvent);

    expect(component.hint().day.balance).toBe(300);
  });

  it('picks the tapped day although the finger has left the chart before the click', () => {
    jest.spyOn(plot(), 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100 } as DOMRect);

    plot().dispatchEvent(new MouseEvent('pointerdown', { clientX: 45 }));
    plot().dispatchEvent(new MouseEvent('pointerleave'));
    plot().dispatchEvent(new FocusEvent('focus'));
    plot().dispatchEvent(new MouseEvent('click', { clientX: 45, detail: 1 }));

    expect(picked).toEqual([3]);
  });

  it('picks the marked day for a click without a position', () => {
    plot().click();

    expect(picked).toEqual([4]);
  });

  it('names at most six months below the chart', () => {
    expect(component.dates().map(({ date }) => date.getMonth() + 1)).toEqual([
      2,
      3,
      4,
      5,
      6
    ]);

    fixture.componentRef.setInput('days', [
      day(1, 1, 1),
      day(24, 2, 2)
    ]);

    expect(component.dates().length).toBeLessThanOrEqual(6);
  });

  it('names the first and last day of a short period', () => {
    fixture.componentRef.setInput('days', [
      { ...day(1, 1, 1), date: new Date(2026, 0, 3) },
      { ...day(1, 2, 2), date: new Date(2026, 0, 20) }
    ]);

    expect(component.dates().map(({ left }) => left)).toEqual([
      0,
      100
    ]);
  });

  it('shortens large amounts on the axis', () => {
    fixture.componentRef.setInput('days', [
      day(1, 80000, 1),
      day(3, 45000, 2)
    ]);

    expect(component.tickLabel(20000)).toBe('20K');
  });
});
