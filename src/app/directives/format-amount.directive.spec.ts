/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

/** Directive under test */
import { FormatAmountDirective } from './format-amount.directive';

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

@Component({
  standalone: true,
  imports: [
    FormatAmountDirective,
    ReactiveFormsModule
  ],
  template: `
    <input
      data-testid="amount-input"
      [formControl]="amountControl"
      [mifosxFormatAmount]="formatConfig"
      [sufix]="sufix"
    />
  `
})
class FormatAmountHostComponent {
  amountControl = new FormControl<string | number | null>(null);
  formatConfig: string | null | undefined = 'USD:$:1.2-2';
  sufix = '';
}

@Component({
  standalone: true,
  imports: [FormatAmountDirective],
  template: ` <input data-testid="no-control-input" [mifosxFormatAmount]="formatConfig" /> `
})
class FormatAmountNoControlHostComponent {
  formatConfig = 'USD:$:1.2-2';
}

describe('FormatAmountDirective', () => {
  let fixture: ComponentFixture<FormatAmountHostComponent>;
  let component: FormatAmountHostComponent;
  let input: HTMLInputElement;

  beforeEach(async () => {
    jest.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [FormatAmountHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(FormatAmountHostComponent);
    component = fixture.componentInstance;
    input = fixture.nativeElement.querySelector('[data-testid="amount-input"]');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('handles empty, null, and undefined directive inputs without throwing', () => {
    component.formatConfig = undefined;
    expect(() => {
      fixture.detectChanges();
      jest.runAllTimers();
    }).not.toThrow();

    component.formatConfig = null;
    expect(() => fixture.detectChanges()).not.toThrow();

    component.formatConfig = '';
    expect(() => fixture.detectChanges()).not.toThrow();

    component.amountControl.setValue(1234.5);
    input.value = '1234.5';
    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('$1,234.50');
  });

  it('keeps the input empty on focus when the form control value is null or undefined', () => {
    component.amountControl.setValue(null);
    fixture.detectChanges();
    jest.runAllTimers();

    input.value = '$100.00';
    input.dispatchEvent(new Event('focus'));
    expect(input.value).toBe('');

    component.amountControl.setValue(undefined as unknown as null);
    input.value = '$100.00';
    input.dispatchEvent(new Event('focus'));
    expect(input.value).toBe('');
  });

  it('restores the raw numeric control value on focus, including zero', () => {
    component.amountControl.setValue(0);
    fixture.detectChanges();
    jest.runAllTimers();

    expect(input.value).toBe('$0.00');
    input.dispatchEvent(new Event('focus'));
    expect(input.value).toBe('0');

    component.amountControl.setValue(2500.75);
    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('$2,500.75');

    input.dispatchEvent(new Event('focus'));
    expect(input.value).toBe('2500.75');
  });

  it('formats valid numeric values on blur and initialization with optional suffix', () => {
    component.sufix = ' USD';
    component.amountControl.setValue(1500);
    fixture.detectChanges();
    jest.runAllTimers();

    expect(input.value).toBe('$1,500.00 USD');

    input.value = '42.5';
    input.dispatchEvent(new Event('blur'));
    expect(input.value).toBe('$42.50 USD');
  });

  it('does not throw when blurring with non-numeric or whitespace input', () => {
    fixture.detectChanges();
    jest.runAllTimers();

    input.value = 'abc';
    expect(() => input.dispatchEvent(new Event('blur'))).not.toThrow();
    expect(input.value).toBe('abc');

    input.value = '12abc';
    expect(() => input.dispatchEvent(new Event('blur'))).not.toThrow();
    expect(input.value).toBe('12abc');

    input.value = '   ';
    expect(() => input.dispatchEvent(new Event('blur'))).not.toThrow();
    expect(input.value).toBe('');
  });

  it('preserves the amount on focus when NgControl is absent', () => {
    const noControlFixture = TestBed.createComponent(FormatAmountNoControlHostComponent);
    noControlFixture.detectChanges();
    jest.runAllTimers();

    const noControlInput: HTMLInputElement = noControlFixture.nativeElement.querySelector(
      '[data-testid="no-control-input"]'
    );
    noControlInput.value = '123';
    noControlInput.dispatchEvent(new Event('blur'));
    expect(noControlInput.value).toBe('$123.00');

    noControlInput.dispatchEvent(new Event('focus'));
    expect(noControlInput.value).toBe('$123.00');
  });
});
