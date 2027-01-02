/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ALIAS_TYPES,
  aliasTypeLabel,
  aliasValueProblem,
  isValidIban,
  normalizeAliasValue
} from './account-alias.model';

const LANGUAGES = [
  'az-AZ',
  'cs-CS',
  'de-DE',
  'en-US',
  'es-CL',
  'es-MX',
  'fr-FR',
  'it-IT',
  'ko-KO',
  'lt-LT',
  'lv-LV',
  'ne-NE',
  'pt-PT',
  'sw-SW'
];

describe('account alias rules', () => {
  it.each([
    [
      'MSISDN',
      ' +506 8887-1187 ',
      '+50688871187'
    ],
    [
      'MSISDN',
      '(0688) 871.187',
      '0688871187'
    ],
    [
      'MSISDN',
      '\u202a+506 8887\u20111187\u202c',
      '+50688871187'
    ],
    [
      'EMAIL',
      ' Mariela.Quesada+Bank@Example.COM ',
      'mariela.quesada+bank@example.com'
    ],
    [
      'IBAN',
      'cr05 0152 0200 1026 2840 66',
      'CR05015202001026284066'
    ],
    [
      'BBAN',
      '0152-0200 1026',
      '015202001026'
    ],
    [
      'ALIAS',
      '  Tienda Centro ',
      'Tienda Centro'
    ],
    [
      'ALIAS',
      null,
      ''
    ]
  ])('writes a %s the same way every time', (type, typed, expected) => {
    expect(normalizeAliasValue(type, typed)).toBe(expected);
  });

  it('checks the structure and the check digits of an IBAN', () => {
    expect(isValidIban('CR05015202001026284066')).toBe(true);
    expect(isValidIban('GB82WEST12345698765432')).toBe(true);
    expect(isValidIban('CR05015202001026284067')).toBe(false);
    expect(isValidIban('0505015202001026284066')).toBe(false);
    expect(isValidIban('CR05')).toBe(false);
  });

  it.each([
    [
      'MSISDN',
      '',
      'required'
    ],
    [
      'MSISDN',
      '+50688871187',
      null
    ],
    [
      'MSISDN',
      '0688871187',
      null
    ],
    [
      'MSISDN',
      '506+88871187',
      'phone'
    ],
    [
      'MSISDN',
      '1234',
      'phone'
    ],
    [
      'MSISDN',
      '+1234567890123456',
      'phone'
    ],
    [
      'MSISDN',
      '8887x187',
      'phone'
    ],
    [
      'EMAIL',
      'mariela@example.com',
      null
    ],
    [
      'EMAIL',
      'mariela@example',
      'email'
    ],
    [
      'EMAIL',
      'mariela quesada@example.com',
      'email'
    ],
    [
      'EMAIL',
      'mariela@example..com',
      'email'
    ],
    [
      'IBAN',
      'CR05015202001026284067',
      'iban'
    ],
    [
      'BBAN',
      '0152020010262840',
      null
    ],
    [
      'BBAN',
      '0152_02',
      'bban'
    ],
    [
      'ALIAS',
      'Tienda Centro',
      null
    ],
    [
      'ALIAS',
      'x'.repeat(128),
      null
    ],
    [
      'ALIAS',
      'x'.repeat(129),
      'length'
    ],
    [
      'ALIAS',
      'a/b',
      'characters'
    ],
    [
      'ALIAS',
      'a\\b',
      'characters'
    ],
    [
      'ALIAS',
      'a;b',
      'characters'
    ],
    [
      'ALIAS',
      '100%',
      'characters'
    ],
    [
      'ALIAS',
      '..',
      'characters'
    ],
    [
      'ALIAS',
      'a\tb',
      'characters'
    ]
  ])('checks the %s "%s"', (type, value, problem) => {
    expect(aliasValueProblem(type, value)).toBe(problem);
  });

  it('names the known types only', () => {
    expect(aliasTypeLabel('EMAIL')).toBe('savingsAliases.types.EMAIL');
    expect(aliasTypeLabel('NEW_TYPE')).toBeNull();
  });

  it.each(LANGUAGES)('has every text in %s', (language) => {
    const paths = (texts: object, prefix = ''): string[] =>
      Object.entries(texts).flatMap(
        ([
          key,
          value
        ]) => (typeof value === 'string' ? [prefix + key] : paths(value, `${prefix}${key}.`))
      );
    const texts = (code: string) => jest.requireActual(`../../../assets/translations/${code}.json`).savingsAliases;

    expect(paths(texts(language))).toEqual(paths(texts('en-US')));
    expect(Object.keys(texts(language).types)).toEqual([...ALIAS_TYPES]);
    expect(texts(language).invalid.length).toContain('{{max}}');
    expect(texts(language).failure.linkedElsewhere).toContain('{{account}}');
  });
});
