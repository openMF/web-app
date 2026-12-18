/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, jest, beforeEach, afterEach } from '@jest/globals';
import { PositiveIntegerDirective } from './positive-integer.directive';

@Component({
  standalone: true,
  imports: [PositiveIntegerDirective],
  template: '<input mifosxPositiveInteger />'
})
class PositiveIntegerHostComponent {}

describe('PositiveIntegerDirective', () => {
  let fixture: ComponentFixture<PositiveIntegerHostComponent>;
  let input: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PositiveIntegerHostComponent] }).compileComponents();
    fixture = TestBed.createComponent(PositiveIntegerHostComponent);
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('input');
  });

  afterEach(() => fixture.destroy());

  const keyEvent = (key: string, modifiers: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
    input.dispatchEvent(event);
    return event;
  };

  it.each([
    '0',
    '9',
    'Backspace',
    'Delete',
    'Tab',
    'Home',
    'End',
    'ArrowLeft',
    'ArrowRight'
  ])('allows %s', (key) => {
    expect(keyEvent(key).defaultPrevented).toBe(false);
  });

  it.each([
    '.',
    ',',
    '-',
    '+',
    'e',
    'E',
    'a'
  ])('blocks %s', (key) => {
    expect(keyEvent(key).defaultPrevented).toBe(true);
  });

  it('allows keyboard shortcuts with Ctrl or Meta', () => {
    expect(keyEvent('v', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(keyEvent('a', { metaKey: true }).defaultPrevented).toBe(false);
  });

  it('prevents stepping down at zero and allows it above zero', () => {
    input.value = '0';
    expect(keyEvent('ArrowDown').defaultPrevented).toBe(true);
    input.value = '3';
    expect(keyEvent('ArrowDown').defaultPrevented).toBe(false);
  });

  const paste = (text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    input.dispatchEvent(event);
    return event;
  };

  it('inserts sanitized digits at the selection and emits input', () => {
    input.value = '1234';
    input.setSelectionRange(1, 3);
    const onInput = jest.fn();
    input.addEventListener('input', onInput);
    expect(paste('a5.6').defaultPrevented).toBe(true);
    expect(input.value).toBe('1564');
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('leaves the value unchanged and emits no input for a paste without digits', () => {
    input.value = '12';
    const onInput = jest.fn();
    input.addEventListener('input', onInput);
    paste('abc');
    expect(input.value).toBe('12');
    expect(onInput).not.toHaveBeenCalled();
  });
});
