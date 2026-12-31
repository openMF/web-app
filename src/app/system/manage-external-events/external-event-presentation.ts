/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';

/** An event Fineract can publish, as `GET /externalevents/configuration` returns it. */
export interface ExternalEvent {
  type: string;
  enabled: boolean;
}

/** Response of `GET /externalevents/configuration`. */
export interface ExternalEventConfiguration {
  externalEventConfiguration: ExternalEvent[];
}

/** Value of the category and status filters that shows every event. */
export const ALL = 'ALL';

/** What an event is about. */
export type ExternalEventCategory =
  | 'loans'
  | 'loanTransactions'
  | 'workingCapital'
  | 'savings'
  | 'shares'
  | 'clients'
  | 'groups'
  | 'centers'
  | 'documents'
  | 'other';

/** Which events are shown, by their saved status, or only those with an unsaved change. */
export type ExternalEventStatusFilter = 'ALL' | 'ENABLED' | 'DISABLED' | 'CHANGED';

/** Categories, in the order they are shown. */
export const EXTERNAL_EVENT_CATEGORIES: ExternalEventCategory[] = [
  'loans',
  'loanTransactions',
  'workingCapital',
  'savings',
  'shares',
  'clients',
  'groups',
  'centers',
  'documents',
  'other'
];

export const EXTERNAL_EVENT_CATEGORY_LABELS: Record<ExternalEventCategory, string> = {
  loans: 'labels.text.Loans',
  loanTransactions: 'labels.text.Loan Transactions',
  workingCapital: 'labels.catalogs.Working Capital',
  savings: 'labels.text.Savings',
  shares: 'labels.text.Shares',
  clients: 'labels.text.Clients',
  groups: 'labels.text.Groups',
  centers: 'labels.text.Centers',
  documents: 'labels.text.Documents',
  other: 'labels.catalogs.other'
};

export const EXTERNAL_EVENT_CATEGORY_ICONS: Record<ExternalEventCategory, IconProp> = {
  loans: 'hand-holding-usd',
  loanTransactions: 'exchange-alt',
  workingCapital: 'briefcase',
  savings: 'piggy-bank',
  shares: 'chart-pie',
  clients: 'user',
  groups: 'users',
  centers: 'building',
  documents: 'file-alt',
  other: 'folder'
};

export const EXTERNAL_EVENT_STATUS_LABELS: Record<ExternalEventStatusFilter, string> = {
  ALL: 'labels.text.All',
  ENABLED: 'labels.inputs.Enabled',
  DISABLED: 'labels.inputs.Disabled',
  CHANGED: 'labels.inputs.Changed'
};

/** How the event types of each category start. */
const CATEGORY_PREFIXES: Partial<Record<ExternalEventCategory, string[]>> = {
  workingCapital: ['WorkingCapital'],
  loans: ['Loan'],
  savings: [
    'Savings',
    'FixedDeposit',
    'RecurringDeposit'
  ],
  shares: ['Share'],
  clients: ['Client'],
  groups: ['Group'],
  centers: ['Center'],
  documents: ['Document']
};

/**
 * Category of an event. Fineract doesn't return one, so it comes from the event type.
 * @param type The event type, such as "LoanApprovedBusinessEvent".
 */
export function externalEventCategory(type: string): ExternalEventCategory {
  const category = EXTERNAL_EVENT_CATEGORIES.find((candidate) =>
    CATEGORY_PREFIXES[candidate]?.some((prefix) => type.startsWith(prefix))
  );
  if (category === 'loans' && type.includes('Transaction')) {
    return 'loanTransactions';
  }
  return category ?? 'other';
}

/**
 * Readable name of an event. Newer events have no translation and some translations are
 * one long word, so those are split into words.
 * @param type The event type, such as "LoanApprovedBusinessEvent".
 * @param translation The translated name, when there is one.
 */
export function externalEventName(type: string, translation?: string | null): string {
  const name = (translation || type).trim();
  const words = /\s/.test(name) ? name : splitWords(name);
  // Every event here is a business event, so the ending only makes the names harder to tell apart.
  return words.replace(/\s+Business Event$/, '') || words;
}

/**
 * Splits a name such as "LoanChargeOffPost" into words.
 * @param name The name.
 */
function splitWords(name: string): string {
  return name.replace(/([\p{Ll}\p{Lo}\p{N}])(\p{Lu})/gu, '$1 $2');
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
