/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Directive, ElementRef, HostListener, Input, inject } from '@angular/core';

@Directive({ selector: '[mifosxPositiveNumber]', standalone: true })
export class PositiveNumberDirective {
  private el = inject(ElementRef);

  @Input() mifosxPositiveNumber: boolean | '' = true;

  private get isEnabled(): boolean {
    return this.mifosxPositiveNumber !== false;
  }

  @HostListener('keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (!this.isEnabled) {
      return;
    }

    const inputElement = this.el.nativeElement as HTMLInputElement;

    if (event.ctrlKey || event.metaKey) {
      return;
    }

    if (event.key === '-' || event.key === '+' || event.key === 'e' || event.key === 'E') {
      event.preventDefault();
      return;
    }

    if (event.key === 'ArrowDown') {
      const currentValue = parseFloat(inputElement.value) || 0;
      if (currentValue <= 0) {
        event.preventDefault();
      }
    }
  }

  @HostListener('paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    if (!this.isEnabled) {
      return;
    }

    const pastedText = event.clipboardData?.getData('text') ?? '';
    if (!pastedText) {
      return;
    }

    const trimmed = pastedText.trim();
    const withoutCurrency = trimmed.replace(/[$€£¥₹₩₽₺₦₱฿]/g, '').trim();

    // 1) Allow valid 3-digit comma-grouped amounts (with optional dot decimal and/or currency)
    //    e.g., 1,234, $1,234, €12,500, 1,234 €, $1,234.56
    const groupedAmountRegex = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
    if (groupedAmountRegex.test(withoutCurrency)) {
      event.preventDefault();
      const inputElement = this.el.nativeElement as HTMLInputElement;
      const normalized = withoutCurrency.replace(/,/g, '');
      if (inputElement.selectionStart !== null && inputElement.selectionEnd !== null) {
        const start = inputElement.selectionStart;
        const end = inputElement.selectionEnd;
        const candidate = inputElement.value.slice(0, start) + normalized + inputElement.value.slice(end);
        if (candidate.split('.').length > 2) {
          return;
        }
        const finalValue = candidate.replace(/\.$/, '');
        if (!/\d/.test(finalValue)) {
          return;
        }
        inputElement.value = finalValue;
      } else {
        inputElement.value = normalized.replace(/\.$/, '');
      }
      inputElement.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    // 2) Reject comma-decimal, leading-comma (,25), European (1.234,56), signed/spaced, and currency+comma-decimal (€1,25, 1,25 €)
    const rejectCommaDecimal =
      /^[+-]?(?:\d{1,3}(?:[\s]\d{3})*|\d+)?,\d{1,2}$|^[+-]?\d{1,3}(?:[\s]\d{3})+,\d+$|^\d{1,3}(?:\.\d{3})+,\d+$/;
    if (rejectCommaDecimal.test(withoutCurrency)) {
      event.preventDefault();
      return;
    }

    if (/[a-zA-Z]/.test(pastedText)) {
      event.preventDefault();
      return;
    }

    const sanitized = pastedText.replace(/[^0-9.]/g, '');
    const parts = sanitized.split('.');
    const normalized = parts.length > 1 ? parts[0] + '.' + parts.slice(1).join('') : sanitized;

    if (normalized !== pastedText) {
      event.preventDefault();
      const inputElement = this.el.nativeElement as HTMLInputElement;
      if (!/\d/.test(normalized)) {
        return;
      }

      if (inputElement.selectionStart !== null && inputElement.selectionEnd !== null) {
        const start = inputElement.selectionStart;
        const end = inputElement.selectionEnd;
        const candidate = inputElement.value.slice(0, start) + normalized + inputElement.value.slice(end);
        if (candidate.split('.').length > 2) {
          return;
        }
        const finalValue = candidate.replace(/\.$/, '');
        if (!/\d/.test(finalValue)) {
          return;
        }
        inputElement.value = finalValue;
      } else {
        inputElement.value = normalized.replace(/\.$/, '');
      }

      inputElement.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
}
