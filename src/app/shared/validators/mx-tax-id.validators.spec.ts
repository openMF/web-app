/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import { normalizeMexicanTaxId, validMexicanCurp, validMexicanRfc } from './mx-tax-id.validators';

describe('mx-tax-id.validators', () => {
  const today = '2026-04-01';

  describe('normalizeMexicanTaxId', () => {
    it.each<[
        string,
        string,
        string
      ]>([
      [
        'trims whitespace and uppercases lowercase letters',
        '  gode561231gr8 \t\n',
        'GODE561231GR8'
      ],
      [
        'normalizes decomposed NFD characters to NFC and uppercases',
        ' ma\u006e\u0303l850520h30 ',
        'MAÑL850520H30'
      ],
      [
        'normalizes uppercase decomposed N+combining tilde to NFC Ñ',
        'MAN\u0303L850520H30',
        'MAÑL850520H30'
      ],
      [
        'keeps an already normalized tax ID unchanged',
        'LO&A240115A83',
        'LO&A240115A83'
      ],
      [
        'returns an empty string for whitespace-only input',
        '   \t  ',
        ''
      ]
    ])('%s', (_label: string, input: string, expected: string) => {
      expect(normalizeMexicanTaxId(input)).toBe(expected);
    });
  });

  describe('validMexicanRfc', () => {
    it.each<[
        string,
        string,
        boolean,
        string
      ]>([
      [
        'natural-person RFC with numeric check digit and 1900s rollover',
        'GODE561231GR8',
        true,
        today
      ],
      [
        'natural-person RFC with Ñ and check digit 0',
        'MAÑL850520H30',
        true,
        today
      ],
      [
        'natural-person RFC with & and 2000s date',
        'LO&A240115A83',
        true,
        today
      ],
      [
        'natural-person RFC with A check digit (digit === 10)',
        'GODE561231G5A',
        true,
        today
      ],
      [
        'natural-person RFC whose date equals today',
        'GODE260401A5A',
        true,
        today
      ],
      [
        'legal-entity RFC with numeric check digit',
        'ABC010203111',
        false,
        today
      ],
      [
        'legal-entity RFC with Ñ and 1900s rollover',
        'ÑAC850520H21',
        false,
        today
      ],
      [
        'legal-entity RFC with A check digit (digit === 10)',
        'ABC01020312A',
        false,
        today
      ],
      [
        'legal-entity RFC with & and A check digit',
        'M&A240115A1A',
        false,
        today
      ]
    ])('accepts a valid %s', (_label: string, rfc: string, natural: boolean, referenceDate: string) => {
      expect(validMexicanRfc(rfc, natural, referenceDate)).toBe(true);
    });

    it.each<[
        string,
        string
      ]>([
      [
        'generic domestic RFC',
        'XAXX010101000'
      ],
      [
        'generic foreign RFC',
        'XEXX010101000'
      ]
    ])('rejects %s', (_label: string, rfc: string) => {
      expect(validMexicanRfc(rfc, true, today)).toBe(false);
    });

    it.each<[
        string,
        string,
        boolean
      ]>([
      [
        'empty string',
        '',
        true
      ],
      [
        'legal-length RFC when natural is true',
        'ABC010203111',
        true
      ],
      [
        'natural-length RFC when natural is false',
        'GODE561231GR8',
        false
      ],
      [
        'lowercase characters',
        'gode561231gr8',
        true
      ],
      [
        'invalid check character outside 0-9 and A',
        'GODE561231GRB',
        true
      ],
      [
        'special character not in alphabet',
        'GOD$561231GR8',
        true
      ],
      [
        'too short legal RFC',
        'ABC01020311',
        false
      ]
    ])('rejects invalid format: %s', (_label: string, rfc: string, natural: boolean) => {
      expect(validMexicanRfc(rfc, natural, today)).toBe(false);
    });

    it.each<[
        string,
        string,
        boolean,
        string
      ]>([
      [
        'Feb 30 calendar date for natural RFC',
        'GODE850230AB8',
        true,
        today
      ],
      [
        'month 13 calendar date for natural RFC',
        'GODE851301AB6',
        true,
        today
      ],
      [
        'non-leap-year Feb 29 for natural RFC',
        'GODE010229AB4',
        true,
        today
      ],
      [
        'Feb 30 calendar date for legal RFC',
        'ABC850230122',
        false,
        today
      ],
      [
        'future leap-day date when previous century (1900) is not a leap year',
        'GODE000229A1A',
        true,
        '2000-02-28'
      ]
    ])('rejects invalid or future date: %s', (_label: string, rfc: string, natural: boolean, referenceDate: string) => {
      expect(validMexicanRfc(rfc, natural, referenceDate)).toBe(false);
    });

    it.each<[
        string,
        string,
        boolean
      ]>([
      [
        'natural RFC with wrong numeric check digit',
        'GODE561231GR7',
        true
      ],
      [
        'natural RFC expecting A check digit but given 0',
        'GODE561231G50',
        true
      ],
      [
        'legal RFC with wrong numeric check digit',
        'ABC010203112',
        false
      ],
      [
        'legal RFC expecting A check digit but given 9',
        'ABC010203129',
        false
      ]
    ])('rejects wrong check digit: %s', (_label: string, rfc: string, natural: boolean) => {
      expect(validMexicanRfc(rfc, natural, today)).toBe(false);
    });
  });

  describe('validMexicanCurp', () => {
    it.each<[
        string,
        string,
        string,
        string
      ]>([
      [
        '1900s CURP (digit 0-9 at index 16)',
        'GODE561231HDFRRL06',
        'GODE561231GR8',
        today
      ],
      [
        '2000s leap-day CURP (letter A-J at index 16)',
        'GODE040229MDFRRLA2',
        'GODE040229AB1',
        today
      ],
      [
        '2000s CURP with gender X, foreign state NE, letter J, and date equal to today',
        'GODE260401XNEBCDJ3',
        'GODE260401A5A',
        today
      ]
    ])('accepts a valid %s', (_label: string, curp: string, rfc: string, referenceDate: string) => {
      expect(validMexicanCurp(curp, rfc, referenceDate)).toBe(true);
    });

    it.each<[
        string,
        string,
        string
      ]>([
      [
        'too short',
        'GODE561231HDFRRL0',
        'GODE561231GR8'
      ],
      [
        'invalid second letter (not a vowel or X)',
        'GBDE561231HDFRRL04',
        'GBDE561231GR8'
      ],
      [
        'invalid gender code',
        'GODE561231ZDFRRL04',
        'GODE561231GR8'
      ],
      [
        'invalid state code',
        'GODE561231HXXRRL05',
        'GODE561231GR8'
      ],
      [
        'vowel in internal consonant position',
        'GODE561231HDFARL06',
        'GODE561231GR8'
      ],
      [
        'invalid century character outside 0-9 and A-J',
        'GODE040229MDFRRLK2',
        'GODE040229AB1'
      ],
      [
        'non-digit check character',
        'GODE561231HDFRRL0A',
        'GODE561231GR8'
      ]
    ])('rejects pattern mismatch: %s', (_label: string, curp: string, rfc: string) => {
      expect(validMexicanCurp(curp, rfc, today)).toBe(false);
    });

    it('rejects a CURP whose 10-character prefix does not match the RFC', () => {
      expect(validMexicanCurp('GODE561231HDFRRL06', 'GODE561230GR8', today)).toBe(false);
      expect(validMexicanCurp('GODE561231HDFRRL06', 'XODE561231GR8', today)).toBe(false);
    });

    it.each<[
        string,
        string,
        string,
        string
      ]>([
      [
        'Feb 30 calendar date',
        'GODE850230HDFRRL08',
        'GODE850230AB8',
        today
      ],
      [
        'month 13 calendar date',
        'GODE851301HDFRRL06',
        'GODE851301AB6',
        today
      ],
      [
        'future birth date in 2000s relative to today',
        'GODE260402HDFRRLA9',
        'GODE260402AB1',
        today
      ]
    ])(
      'rejects invalid or future birth date: %s',
      (_label: string, curp: string, rfc: string, referenceDate: string) => {
        expect(validMexicanCurp(curp, rfc, referenceDate)).toBe(false);
      }
    );

    it.each<[
        string,
        string,
        string
      ]>([
      [
        '1900s CURP with wrong check digit',
        'GODE561231HDFRRL07',
        'GODE561231GR8'
      ],
      [
        '2000s CURP with wrong check digit',
        'GODE040229MDFRRLA3',
        'GODE040229AB1'
      ]
    ])('rejects %s', (_label: string, curp: string, rfc: string) => {
      expect(validMexicanCurp(curp, rfc, today)).toBe(false);
    });
  });
});
