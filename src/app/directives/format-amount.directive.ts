/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Directive, HostListener, ElementRef, Input, OnInit, inject } from '@angular/core';
import { formatCurrency } from '@angular/common';
import { NgControl } from '@angular/forms';
import { LOCALE_ID } from '@angular/core';

@Directive({ selector: '[mifosxFormatAmount]' })
export class FormatAmountDirective implements OnInit {
  private locale = inject(LOCALE_ID);
  private el = inject(ElementRef);
  private control = inject(NgControl, { optional: true });

  format = 'N0';
  digitsInfo = '1.2-2';
  currencyCode: string | undefined;
  displaySymbol = '$';
  @Input() sufix = '';

  @Input('mifosxFormatAmount') set _(values: string | null | undefined) {
    if (typeof values !== 'string' || values.trim() === '') {
      this.currencyCode = undefined;
      this.displaySymbol = '$';
      this.digitsInfo = '1.2-2';
      return;
    }

    const parts: string[] = values.split(':');
    this.currencyCode = parts[0] || undefined;
    this.displaySymbol = parts.length > 1 ? parts[1] : '$';
    this.digitsInfo = parts.length > 2 ? parts[2] : '1.2-2';
  }

  @HostListener('blur', ['$event.target']) blur(target: any) {
    target.value = this.parse(target.value);
  }
  @HostListener('focus', ['$event.target']) focus(target: any) {
    if (!this.control) {
      return;
    }
    const controlValue = this.control.value;
    target.value = controlValue === undefined || controlValue === null ? '' : controlValue;
  }

  ngOnInit() {
    setTimeout(() => {
      this.el.nativeElement.value = this.parse(this.el.nativeElement.value);
    });
  }

  parse(value: any) {
    if (value === '' || value == null || (typeof value === 'string' && value.trim() === '')) {
      return '' + this.sufix;
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return String(value);
    }
    return formatCurrency(value, this.locale, this.displaySymbol, this.currencyCode, this.digitsInfo) + this.sufix;
  }
}
