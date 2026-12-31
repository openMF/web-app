/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

const rfcAlphabet = '0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ';
const curpAlphabet = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
const naturalRfc = /^[A-ZÑ&]{4}[0-9]{6}[A-Z0-9]{2}[0-9A]$/;
const legalRfc = /^[A-ZÑ&]{3}[0-9]{6}[A-Z0-9]{2}[0-9A]$/;
const curpPattern =
  /^[A-Z][AEIOUX][A-Z]{2}[0-9]{6}[HMX](?:AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[0-9A-J][0-9]$/;

export function normalizeMexicanTaxId(value: string) {
  return value.trim().normalize('NFC').toUpperCase();
}

function weightedSum(value: string, alphabet: string, weight: number) {
  return [...value].reduce((sum, char, index) => sum + alphabet.indexOf(char) * (weight - index), 0);
}

function validDate(date: string, century: number, today: string) {
  const iso = century + Number(date.slice(0, 2)) + '-' + date.slice(2, 4) + '-' + date.slice(4);
  const parsed = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso && iso <= today;
}

export function validMexicanRfc(rfc: string, natural: boolean, today: string) {
  if (!(natural ? naturalRfc : legalRfc).test(rfc) || [
      'XAXX010101000',
      'XEXX010101000'
    ].includes(rfc)) {
    return false;
  }
  const date = rfc.slice(natural ? 4 : 3, -3);
  const century = Math.floor(Number(today.slice(0, 4)) / 100) * 100;
  const padded = natural ? rfc : ' ' + rfc;
  const digit = (11 - (weightedSum(padded.slice(0, 12), rfcAlphabet, 13) % 11)) % 11;
  return (
    (validDate(date, century, today) || validDate(date, century - 100, today)) &&
    padded[12] === (digit === 10 ? 'A' : String(digit))
  );
}

export function validMexicanCurp(curp: string, rfc: string, today: string) {
  return (
    curpPattern.test(curp) &&
    curp.slice(0, 10) === rfc.slice(0, 10) &&
    validDate(curp.slice(4, 10), /[0-9]/.test(curp[16]) ? 1900 : 2000, today) &&
    curp[17] === String((10 - (weightedSum(curp.slice(0, 17), curpAlphabet, 18) % 10)) % 10)
  );
}
