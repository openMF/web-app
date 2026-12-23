/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';

/** A code, as `GET /codes` returns it. */
export interface Code {
  id: number;
  name: string;
  systemDefined: boolean;
}

/** A value of a code, as `GET /codes/{id}/codevalues` returns it. */
export interface CodeValue {
  id: number;
  name: string;
  description?: string;
  position: number;
  active: boolean;
  mandatory?: boolean;
}

/** Value of the category and type filters that shows every code. */
export const ALL = 'ALL';

/** What a code is used for. */
export type CodeCategory =
  'clients' | 'address' | 'groups' | 'loans' | 'workingCapital' | 'savings' | 'accounting' | 'other';

/** Which codes are shown, by who created them. */
export type CodeTypeFilter = 'ALL' | 'SYSTEM' | 'CUSTOM';

/** Categories, in the order they are shown. */
export const CODE_CATEGORIES: CodeCategory[] = [
  'clients',
  'address',
  'groups',
  'loans',
  'workingCapital',
  'savings',
  'accounting',
  'other'
];

export const CODE_CATEGORY_LABELS: Record<CodeCategory, string> = {
  clients: 'labels.text.Clients',
  address: 'labels.text.Address',
  groups: 'labels.text.Groups',
  loans: 'labels.text.Loans',
  workingCapital: 'labels.catalogs.Working Capital',
  savings: 'labels.text.Savings',
  accounting: 'labels.text.Accounting',
  other: 'labels.text.Others'
};

export const CODE_CATEGORY_ICONS: Record<CodeCategory, IconProp> = {
  clients: 'user',
  address: 'location-arrow',
  groups: 'users',
  loans: 'hand-holding-usd',
  workingCapital: 'briefcase',
  savings: 'piggy-bank',
  accounting: 'book',
  other: 'folder'
};

export const CODE_TYPE_LABELS: Record<CodeTypeFilter, string> = {
  ALL: 'labels.text.All',
  SYSTEM: 'labels.inputs.System Defined',
  CUSTOM: 'labels.inputs.Custom'
};

/** Codes that come with Fineract, by what they are used for. */
const CATEGORY_CODES: Partial<Record<CodeCategory, string[]>> = {
  clients: [
    'ClientClassification',
    'ClientClosureReason',
    'ClientRejectReason',
    'ClientSubStatus',
    'ClientType',
    'ClientWithdrawReason',
    'Constitution',
    'Customer Documents',
    'Customer Identifier',
    'Gender',
    'Main Business Line',
    'MARITAL STATUS',
    'PROFESSION',
    'RELATIONSHIP'
  ],
  address: [
    'ADDRESS_TYPE',
    'COUNTRY',
    'STATE'
  ],
  groups: [
    'CenterClosureReason',
    'GroupClosureReason',
    'GROUPROLE'
  ],
  loans: [
    'buydown_fee_transaction_classification',
    'capitalized_income_transaction_classification',
    'ChargeOffReasons',
    'GuarantorRelationship',
    'LoanCollateral',
    'LoanOriginationChannelType',
    'LoanOriginatorType',
    'LoanPurpose',
    'LoanRescheduleReason',
    'ReAgeReasons',
    'ReAmortizationReasons',
    'WriteOffReasons'
  ],
  workingCapital: [
    'working_capital_loan_credit_balance_refund_classification',
    'working_capital_loan_disbursement_classification',
    'working_capital_loan_discount_fee_classification',
    'working_capital_loan_repayment_classification'
  ],
  savings: [
    'CreditTransactionFreezeReasons',
    'DebitTransactionFreezeReasons',
    'SavingsAccountBlockReasons',
    'SavingsTransactionFreezeReasons'
  ],
  accounting: [
    'AssetAccountTags',
    'EquityAccountTags',
    'ExpenseAccountTags',
    'IncomeAccountTags',
    'LiabilityAccountTags'
  ]
};

/** Names that can't be split into words by their letters. */
const KNOWN_NAMES: Record<string, string> = {
  GROUPROLE: 'Group Role',
  ReAgeReasons: 'Re-age Reasons',
  ReAmortizationReasons: 'Re-amortization Reasons',
  YesNo: 'Yes / No'
};

/**
 * Category of a code. Fineract doesn't return one, so it comes from the name of the codes it ships with.
 * A code someone created can be used for anything, so it has no category of its own.
 * @param code The code.
 */
export function codeCategory(code: Code): CodeCategory {
  if (!code.systemDefined) {
    return 'other';
  }
  return CODE_CATEGORIES.find((category) => CATEGORY_CODES[category]?.includes(code.name)) ?? 'other';
}

/**
 * Readable name of a code, such as "Loan Purpose" for "LoanPurpose".
 * A code someone created keeps the name they gave it.
 * @param code The code.
 */
export function codeName(code: Code): string {
  if (!code.systemDefined) {
    return code.name;
  }
  return KNOWN_NAMES[code.name] ?? splitWords(code.name);
}

/**
 * Splits a name such as "ClientType", "ADDRESS_TYPE" or "loan_repayment" into capitalized words.
 * A name that already has spaces and lower case letters was written to be read, so it stays.
 * @param name The name.
 */
function splitWords(name: string): string {
  if (/\s/.test(name) && /\p{Ll}/u.test(name)) {
    return name;
  }
  return name
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .split(/[\s_]+/)
    .filter((word) => !!word)
    .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Whether every word of the search is in the text.
 * @param text The text to look in.
 * @param search The search, as typed.
 */
export function matchesSearch(text: string, search: string): boolean {
  const lowerCaseText = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lowerCaseText.includes(word));
}
