/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { SettingsService } from 'app/settings/settings.service';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat, dateTime, matchesSearch } from './list-page-format';

describe('ListPageFormat', () => {
  let format: ListPageFormat;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        ...LIST_PAGE_FORMAT_PROVIDERS,
        DatePipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } }
      ]
    });
    format = TestBed.inject(ListPageFormat);
  });

  it('formats values', () => {
    expect(format.amount('1234.5', 'USD')).toBe('1,234.50 USD');
    expect(format.amount(0)).toBe('0.00');
    expect(format.percent(12.5)).toBe('12.5%');
    expect(format.percent(0)).toBe('0%');
    expect(
      format.date([
        2025,
        2,
        15
      ])
    ).toBe('15 February 2025');
    expect(format.yesNo(true)).toBe('labels.buttons.Yes');
    expect(format.yesNo(undefined)).toBe('labels.buttons.No');
  });

  it('gives no text for missing values', () => {
    expect(format.amount(null, 'USD')).toBe('');
    expect(format.percent('')).toBe('');
    expect(format.date(undefined)).toBe('');
  });
});

describe('dateTime', () => {
  it('puts missing and invalid dates first', () => {
    expect(
      dateTime([
        2025,
        2,
        15
      ])
    ).toBe(new Date(2025, 1, 15).getTime());
    expect(dateTime(null)).toBe(0);
    expect(dateTime('not a date')).toBe(0);
  });
});

describe('matchesSearch', () => {
  it('looks for every word, in any order and case', () => {
    expect(matchesSearch('VAT Payable', 'payable vat')).toBe(true);
    expect(matchesSearch('VAT Payable', 'vat excise')).toBe(false);
    expect(matchesSearch('VAT Payable', '  ')).toBe(true);
  });
});
