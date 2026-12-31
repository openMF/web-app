/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateService } from '@ngx-translate/core';
import { Loan, Money } from '../../models/anpa-accounting.model';
import { AnpaMoneyPipe } from './anpa-money.pipe';

interface TranslateServiceStub {
  currentLang: string;
  instant: jest.Mock<(key: string) => string>;
}

const UNAVAILABLE = 'Unavailable';

function createLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    loanId: 2,
    clientId: 2,
    groupId: null,
    productId: 2,
    officeId: 1,
    nativeStatus: 300,
    currentNpa: false,
    chargedOff: false,
    accountingRule: 4,
    currency: 'USD',
    currencyDigits: 2,
    submittedOn: '2026-01-01',
    disbursedOn: '2026-01-01',
    writtenOffOn: '2026-11-14',
    businessDate: '2026-11-15',
    currentOutstanding: {
      principal: 985,
      interest: 110,
      fees: 0,
      penalties: 0,
      total: 1095
    },
    ...overrides
  };
}

describe('AnpaMoneyPipe', () => {
  let pipe: AnpaMoneyPipe;
  let translateStub: TranslateServiceStub;

  beforeEach(() => {
    translateStub = {
      currentLang: '',
      instant: jest.fn((key: string) => (key === 'labels.inputs.Unavailable' ? UNAVAILABLE : key))
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: TranslateService, useValue: translateStub }
      ]
    });

    pipe = TestBed.runInInjectionContext(() => new AnpaMoneyPipe());
  });

  it.each<{ label: string; value: Money | undefined }>([
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'NaN', value: Number.NaN },
    { label: 'Infinity', value: Number.POSITIVE_INFINITY },
    { label: '-Infinity', value: Number.NEGATIVE_INFINITY }
  ])('returns translated fallback for non-finite or missing input ($label)', ({ value }) => {
    expect(pipe.transform(value, createLoan())).toBe(UNAVAILABLE);
    expect(translateStub.instant).toHaveBeenCalledWith('labels.inputs.Unavailable');
  });

  it.each<{ label: string; loan: Loan | null | undefined; expected: string }>([
    { label: 'omitted loan', loan: undefined, expected: '1,234.50' },
    { label: 'null loan', loan: null, expected: '1,234.50' },
    {
      label: 'loan with undefined currencyDigits',
      loan: { ...createLoan({ currency: 'USD' }), currencyDigits: undefined } as unknown as Loan,
      expected: '1,234.50 USD'
    }
  ])('defaults to 2 fraction digits when $label', ({ loan, expected }) => {
    expect(pipe.transform(1234.5, loan)).toBe(expected);
  });

  it.each<{ label: string; value: number; currencyDigits: number; expected: string }>([
    { label: '0 fraction digits (rounds to integer)', value: 1234.56, currencyDigits: 0, expected: '1,235 USD' },
    { label: '0 fraction digits for whole number', value: 1234, currencyDigits: 0, expected: '1,234 USD' },
    { label: '4 fraction digits (pads trailing zeros)', value: 12.5, currencyDigits: 4, expected: '12.5000 USD' },
    {
      label: '4 fraction digits (preserves 4 decimals)',
      value: 1234.5678,
      currencyDigits: 4,
      expected: '1,234.5678 USD'
    }
  ])('applies custom loan.currencyDigits ($label)', ({ value, currencyDigits, expected }) => {
    expect(pipe.transform(value, createLoan({ currencyDigits }))).toBe(expected);
  });

  it.each<{ label: string; lang: string; value: number; loan?: Loan | null; expected: string }>([
    { label: 'default en-US when currentLang is unset', lang: '', value: 1234567.89, expected: '1,234,567.89' },
    {
      label: 'de-DE grouping and comma decimal separator',
      lang: 'de-DE',
      value: 1234567.89,
      loan: createLoan({ currency: 'EUR', currencyDigits: 2 }),
      expected: '1.234.567,89 EUR'
    },
    {
      label: 'de-DE with 0 fraction digits',
      lang: 'de-DE',
      value: 1234,
      loan: createLoan({ currency: 'EUR', currencyDigits: 0 }),
      expected: '1.234 EUR'
    }
  ])('formats numbers using locale ($label)', ({ lang, value, loan, expected }) => {
    translateStub.currentLang = lang;
    expect(pipe.transform(value, loan)).toBe(expected);
  });

  it.each<{ label: string; loan: Loan | null | undefined; expected: string }>([
    { label: 'USD currency', loan: createLoan({ currency: 'USD' }), expected: '1,250.50 USD' },
    { label: 'MXN currency', loan: createLoan({ currency: 'MXN' }), expected: '1,250.50 MXN' },
    { label: 'null currency', loan: createLoan({ currency: null }), expected: '1,250.50' },
    { label: 'empty currency string', loan: createLoan({ currency: '' }), expected: '1,250.50' },
    { label: 'omitted loan', loan: undefined, expected: '1,250.50' }
  ])('handles optional loan.currency suffix ($label)', ({ loan, expected }) => {
    expect(pipe.transform(1250.5, loan)).toBe(expected);
  });

  it.each<{ label: string; value: number; lang: string; loan?: Loan; expected: string }>([
    { label: 'zero without loan', value: 0, lang: '', expected: '0.00' },
    { label: 'zero with currency', value: 0, lang: '', loan: createLoan({ currency: 'USD' }), expected: '0.00 USD' },
    { label: 'negative integer', value: -1234, lang: '', expected: '-1,234.00' },
    {
      label: 'negative decimal with currency',
      value: -1234.5,
      lang: '',
      loan: createLoan({ currency: 'USD' }),
      expected: '-1,234.50 USD'
    },
    {
      label: 'negative sub-unit amount in de-DE',
      value: -0.25,
      lang: 'de-DE',
      loan: createLoan({ currency: 'EUR' }),
      expected: '-0,25 EUR'
    }
  ])('formats zero and negative values ($label)', ({ value, lang, loan, expected }) => {
    translateStub.currentLang = lang;
    expect(pipe.transform(value, loan)).toBe(expected);
  });

  it('reflects locale changes dynamically across transform calls', () => {
    const loan = createLoan({ currency: 'EUR', currencyDigits: 2 });

    translateStub.currentLang = 'en-US';
    expect(pipe.transform(1234.56, loan)).toBe('1,234.56 EUR');

    translateStub.currentLang = 'de-DE';
    expect(pipe.transform(1234.56, loan)).toBe('1.234,56 EUR');
  });
});
