/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Directive, ElementRef, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { formatPhone, phoneDigits } from './economic-activity-form';

/**
 * Shows a phone number as "000 000 0000" while the form control holds digits only.
 * The caret stays after the same digit while typing, deleting or pasting.
 */
@Directive({
  selector: 'input[mifosxGroupedPhone]',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => GroupedPhoneDirective), multi: true }
  ],
  host: {
    inputmode: 'numeric',
    autocomplete: 'tel-national',
    '(input)': 'onInput()',
    '(blur)': 'onTouched()'
  }
})
export class GroupedPhoneDirective implements ControlValueAccessor {
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private onChange: (value: string) => void = () => {};
  onTouched: () => void = () => {};

  writeValue(value: string | null | undefined): void {
    this.element.value = formatPhone(value);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.element.disabled = disabled;
  }

  onInput(): void {
    const text = this.element.value;
    const caret = this.element.selectionStart ?? text.length;
    const digitsBeforeCaret = phoneDigits(text.slice(0, caret)).length;
    const digits = phoneDigits(text);
    const formatted = formatPhone(digits);
    this.element.value = formatted;
    let position = 0;
    for (let seen = 0; position < formatted.length && seen < digitsBeforeCaret; position++) {
      if (/\d/.test(formatted[position])) seen++;
    }
    if (document.activeElement === this.element) this.element.setSelectionRange(position, position);
    this.onChange(digits);
  }
}
