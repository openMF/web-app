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

/** Directive under test */
import { PositiveIntegerDirective } from './positive-integer.directive';

@Component({
  standalone: true,
  imports: [PositiveIntegerDirective],
  template: `<input data-testid="input" mifosxPositiveInteger type="text" />`
})
class PositiveIntegerHostComponent {}

function createPasteEvent(text: string): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: jest.fn(() => text)
    }
  });
  return event;
}

describe('PositiveIntegerDirective', () => {
  let fixture: ComponentFixture<PositiveIntegerHostComponent>;
  let input: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PositiveIntegerHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(PositiveIntegerHostComponent);
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('[data-testid="input"]');
  });

  it('allows digit keys 0-9', () => {
    for (const digit of [
      '0',
      '1',
      '5',
      '9'
    ]) {
      const event = new KeyboardEvent('keydown', { key: digit, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
  });

  it('blocks decimal separators, sign characters, and exponent characters', () => {
    for (const key of [
      '.',
      ',',
      '-',
      '+',
      'e',
      'E'
    ]) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it('blocks non-digit characters', () => {
    for (const key of [
      'a',
      'z',
      '@',
      '#',
      ' '
    ]) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it('allows navigation keys and Ctrl/Meta modifier shortcuts', () => {
    for (const key of [
      'Backspace',
      'Delete',
      'Tab',
      'Escape',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'Home',
      'End'
    ]) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }

    const ctrlEvent = new KeyboardEvent('keydown', {
      key: 'a',
      ctrlKey: true,
      bubbles: true,
      cancelable: true
    });
    input.dispatchEvent(ctrlEvent);
    expect(ctrlEvent.defaultPrevented).toBe(false);

    const metaEvent = new KeyboardEvent('keydown', {
      key: 'v',
      metaKey: true,
      bubbles: true,
      cancelable: true
    });
    input.dispatchEvent(metaEvent);
    expect(metaEvent.defaultPrevented).toBe(false);
  });

  it('prevents ArrowDown when value is 0 or less, and allows it when positive', () => {
    input.value = '0';
    const zeroEvent = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true
    });
    input.dispatchEvent(zeroEvent);
    expect(zeroEvent.defaultPrevented).toBe(true);

    input.value = '-3';
    const negativeEvent = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true
    });
    input.dispatchEvent(negativeEvent);
    expect(negativeEvent.defaultPrevented).toBe(true);

    input.value = '5';
    const positiveEvent = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true
    });
    input.dispatchEvent(positiveEvent);
    expect(positiveEvent.defaultPrevented).toBe(false);
  });

  it('strips non-digits on paste and dispatches an input event', () => {
    const inputListener = jest.fn();
    input.addEventListener('input', inputListener);

    input.value = '1299';
    input.setSelectionRange(1, 3);

    const pasteEvent = createPasteEvent('-45.67abc');
    input.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(input.value).toBe('145679');
    expect(inputListener).toHaveBeenCalledTimes(1);
  });

  it('leaves a paste of digits only to the browser, which replaces the selected text', () => {
    const inputListener = jest.fn();
    input.addEventListener('input', inputListener);

    for (const type of [
      'text',
      'number'
    ]) {
      input.type = type;
      input.value = '12';
      const pasteEvent = createPasteEvent('24');
      input.dispatchEvent(pasteEvent);

      expect(pasteEvent.defaultPrevented).toBe(false);
      expect(input.value).toBe('12');
    }
    expect(inputListener).not.toHaveBeenCalled();
  });

  describe('when the browser supports the insertText command', () => {
    const execCommand = jest.fn();

    beforeEach(() => {
      execCommand.mockReset().mockReturnValue(true);
      Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    });

    afterEach(() => {
      delete (document as Partial<Document>).execCommand;
    });

    it('inserts the cleaned digits at the selection and does not set the value itself', () => {
      const inputListener = jest.fn();
      input.addEventListener('input', inputListener);

      input.type = 'number';
      input.value = '12';

      for (const [
        pastedText,
        digits
      ] of [
        [
          '24 ',
          '24'
        ],
        [
          '1,024',
          '1024'
        ]
      ]) {
        const pasteEvent = createPasteEvent(pastedText);
        input.dispatchEvent(pasteEvent);

        expect(pasteEvent.defaultPrevented).toBe(true);
        expect(execCommand).toHaveBeenLastCalledWith('insertText', false, digits);
      }
      expect(execCommand).toHaveBeenCalledTimes(2);
      expect(input.value).toBe('12');
      expect(inputListener).not.toHaveBeenCalled();
    });

    it('sets the value itself when the command fails', () => {
      execCommand.mockReturnValue(false);
      input.type = 'number';
      input.value = '12';

      input.dispatchEvent(createPasteEvent('24 '));

      expect(input.value).toBe('24');
    });
  });

  it('replaces the value of a number input when the insertText command is not available', () => {
    const inputListener = jest.fn();
    input.addEventListener('input', inputListener);

    input.type = 'number';
    input.value = '12';
    expect(input.selectionStart).toBeNull();

    const pasteEvent = createPasteEvent('1,024 ');
    input.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(input.value).toBe('1024');
    expect(inputListener).toHaveBeenCalledTimes(1);
  });

  it('does not update value or dispatch input event when pasted text has no digits', () => {
    const inputListener = jest.fn();
    input.addEventListener('input', inputListener);

    input.value = '42';
    const pasteEvent = createPasteEvent('abc-!@#');
    input.dispatchEvent(pasteEvent);

    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(input.value).toBe('42');
    expect(inputListener).not.toHaveBeenCalled();
  });
});
