/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PositiveNumberDirective } from './positive-number.directive';

@Component({
  standalone: true,
  imports: [PositiveNumberDirective],
  template: `<input type="number" mifosxPositiveNumber />`
})
class TestHostComponent {}

@Component({
  standalone: true,
  imports: [PositiveNumberDirective],
  template: `<input type="number" [mifosxPositiveNumber]="isPositiveOnly" />`
})
class ToggleTestHostComponent {
  isPositiveOnly = false;
}

describe('PositiveNumberDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let inputEl: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        TestHostComponent,
        ToggleTestHostComponent
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();
    inputEl = fixture.debugElement.query(By.css('input')).nativeElement;
  });

  it('should create an instance on the host input', () => {
    expect(inputEl).toBeTruthy();
  });

  it('should prevent ArrowDown when current value is 0 or empty', () => {
    inputEl.value = '';
    const emptyEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    inputEl.dispatchEvent(emptyEvent);
    expect(emptyEvent.defaultPrevented).toBe(true);

    inputEl.value = '0';
    const zeroEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    inputEl.dispatchEvent(zeroEvent);
    expect(zeroEvent.defaultPrevented).toBe(true);
  });

  it('should allow ArrowDown when current value is greater than 0', () => {
    inputEl.value = '5.5';
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    inputEl.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it.each([
    '-',
    '+',
    'e',
    'E'
  ])('should prevent "%s" key input', (blockedKey) => {
    const event = new KeyboardEvent('keydown', { key: blockedKey, cancelable: true });
    inputEl.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it.each([
    '5',
    '.',
    'ArrowUp',
    'Backspace',
    'Tab'
  ])('should allow "%s" key input', (allowedKey) => {
    const event = new KeyboardEvent('keydown', { key: allowedKey, cancelable: true });
    inputEl.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('should sanitize pasted negative decimal numbers and dispatch input event', () => {
    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-123.45' }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('123.45');
    expect(inputSpy).toHaveBeenCalled();
  });

  it('should strip trailing decimal point from pasted numbers on empty number input', () => {
    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-123.' }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('123');
    expect(inputSpy).toHaveBeenCalled();
  });

  it('should preserve decimal separator when inserting at start of text input', () => {
    inputEl.type = 'text';
    inputEl.value = '23';
    inputEl.setSelectionRange(0, 0);

    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-1.' }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('1.23');
    expect(inputSpy).toHaveBeenCalled();
  });

  it('should set cleaned pasted value when selection is unsupported and input already has a value', () => {
    inputEl.value = '12';
    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-5' }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('5');
    expect(inputSpy).toHaveBeenCalled();
  });

  it.each([
    '1e3',
    '-abc'
  ])('should reject pasted text "%s" containing letters and keep existing value', (letterPaste) => {
    inputEl.value = '10';
    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => letterPaste }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('10');
    expect(inputSpy).not.toHaveBeenCalled();
  });

  it('should ignore punctuation-only pasted text such as "-." without dispatching input', () => {
    inputEl.value = '10';
    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-.' }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('10');
    expect(inputSpy).not.toHaveBeenCalled();
  });

  it('should reject pasted decimal when combined text input would contain multiple decimal points', () => {
    inputEl.type = 'text';
    inputEl.value = '12.3';
    inputEl.setSelectionRange(4, 4);

    const inputSpy = jest.fn();
    inputEl.addEventListener('input', inputSpy);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-4.5' }
    });

    inputEl.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(inputEl.value).toBe('12.3');
    expect(inputSpy).not.toHaveBeenCalled();
  });

  it('should allow negative keys and negative paste when mifosxPositiveNumber is false', () => {
    const toggleFixture = TestBed.createComponent(ToggleTestHostComponent);
    toggleFixture.detectChanges();
    const toggleInputEl: HTMLInputElement = toggleFixture.debugElement.query(By.css('input')).nativeElement;

    const minusEvent = new KeyboardEvent('keydown', { key: '-', cancelable: true });
    toggleInputEl.dispatchEvent(minusEvent);
    expect(minusEvent.defaultPrevented).toBe(false);

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '-50' }
    });
    toggleInputEl.dispatchEvent(pasteEvent);
    expect(pasteEvent.defaultPrevented).toBe(false);
  });

  it('should prevent ArrowDown when current value is negative', () => {
    inputEl.value = '-5';
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    inputEl.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('should allow ArrowUp when current value is 0 or negative', () => {
    inputEl.value = '0';
    const zeroEvent = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true });
    inputEl.dispatchEvent(zeroEvent);
    expect(zeroEvent.defaultPrevented).toBe(false);

    inputEl.value = '-5';
    const negEvent = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true });
    inputEl.dispatchEvent(negEvent);
    expect(negEvent.defaultPrevented).toBe(false);
  });

  it('should allow ArrowDown at 0 when mifosxPositiveNumber is false', () => {
    const toggleFixture = TestBed.createComponent(ToggleTestHostComponent);
    toggleFixture.detectChanges();
    const toggleInputEl: HTMLInputElement = toggleFixture.debugElement.query(By.css('input')).nativeElement;

    toggleInputEl.value = '0';
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    toggleInputEl.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
