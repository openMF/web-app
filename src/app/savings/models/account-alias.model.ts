/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Kinds of identifiers that the server can link to a savings account, in the order the page lists them. */
export const ALIAS_TYPES = [
  'MSISDN',
  'EMAIL',
  'IBAN',
  'BBAN',
  'PERSONAL_ID',
  'BUSINESS',
  'DEVICE',
  'ACCOUNT_ID',
  'ALIAS'
] as const;

export type AliasType = (typeof ALIAS_TYPES)[number];

/** Types that can name one person or branch inside an organization with a second identifier. */
export const ALIAS_TYPES_WITH_SUB_ID: readonly string[] = [
  'PERSONAL_ID',
  'BUSINESS'
];

/** The server stores at most this many characters of a value or a sub id. */
export const ALIAS_MAX_LENGTH = 128;

/** A phone number, email, IBAN or other identifier that finds a savings account in an interbank transfer. */
export interface AccountAlias {
  /** One of `ALIAS_TYPES`, unless the server knows a newer type. */
  idType: string;
  idValue: string;
  subIdOrType?: string | null;
}

/** Answer of `GET /interoperation/accounts/{externalId}/identifiers`. */
export interface AccountAliasesResponse {
  identifiers?: AccountAlias[] | null;
}

/** Answer of the lookup, the registration and the removal of an alias. */
export interface AliasAccountResponse {
  /** External id of the savings account. It is missing when the change waits for approval. */
  accountId?: string;
  resourceId?: number;
  commandId?: number;
  rollbackTransaction?: boolean;
}

/** Key of the name of a type, or null for a type this app does not know. */
export function aliasTypeLabel(idType: string): string | null {
  return (ALIAS_TYPES as readonly string[]).includes(idType) ? `savingsAliases.types.${idType}` : null;
}

/**
 * Writes a value the same way every time, since the server compares aliases character by character
 * and would accept "CR05 0152" and "cr050152" as two different ones.
 */
export function normalizeAliasValue(idType: string | null | undefined, value: string | null | undefined): string {
  // Values copied from a contact list or a document often carry invisible direction marks.
  const text = (value ?? '').replace(/\p{Cf}/gu, '').trim();
  switch (idType) {
    case 'MSISDN':
      // The plus sign and leading zeros are part of the number.
      return text.replace(/[\s().\-\u2010-\u2015]/g, '');
    case 'EMAIL':
      return text.toLowerCase();
    case 'IBAN':
    case 'BBAN':
      return text.replace(/[\s-]/g, '').toUpperCase();
    default:
      return text;
  }
}

/** Checks the structure and the two check digits of a normalized IBAN (ISO 13616). */
export function isValidIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) {
    return false;
  }
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of digits) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/** Why a normalized value can not be saved, as the last part of a `savingsAliases.invalid` key. */
export type AliasValueProblem = 'required' | 'length' | 'characters' | 'phone' | 'email' | 'iban' | 'bban';

export function aliasValueProblem(idType: string | null | undefined, value: string): AliasValueProblem | null {
  if (!value) {
    return 'required';
  }
  if (value.length > ALIAS_MAX_LENGTH) {
    return 'length';
  }
  // The value travels in the address of the request. The server refuses these characters there even
  // when they are encoded, and a browser drops a part of the address that is only dots.
  if (/[/\\;%\p{Cc}]/u.test(value) || value === '.' || value === '..') {
    return 'characters';
  }
  switch (idType) {
    case 'MSISDN':
      return /^\+?\d{5,15}$/.test(value) ? null : 'phone';
    case 'EMAIL':
      return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value) ? null : 'email';
    case 'IBAN':
      return isValidIban(value) ? null : 'iban';
    case 'BBAN':
      return /^[A-Z0-9]{1,30}$/.test(value) ? null : 'bban';
    default:
      return null;
  }
}
