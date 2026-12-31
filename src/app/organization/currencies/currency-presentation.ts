/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A currency as `/currencies` returns it. */
export interface OrganizationCurrency {
  code: string;
  name: string;
  decimalPlaces: number;
  displaySymbol?: string;
  nameCode?: string;
  displayLabel?: string;
}

/** The kinds of product, and charges, that carry a currency of their own. */
export type UsageKind =
  'LOAN' | 'WORKING_CAPITAL' | 'SAVINGS' | 'FIXED_DEPOSIT' | 'RECURRING_DEPOSIT' | 'SHARE' | 'CHARGE';

/** The order in which the kinds are listed and drawn in the usage bar. */
export const USAGE_KINDS: UsageKind[] = [
  'LOAN',
  'WORKING_CAPITAL',
  'SAVINGS',
  'FIXED_DEPOSIT',
  'RECURRING_DEPOSIT',
  'SHARE',
  'CHARGE'
];

export const USAGE_KIND_LABELS: Record<UsageKind, string> = {
  LOAN: 'labels.heading.Loan Products',
  WORKING_CAPITAL: 'labels.heading.Working Capital Product',
  SAVINGS: 'labels.heading.Savings Products',
  FIXED_DEPOSIT: 'labels.heading.Fixed Deposit Products',
  RECURRING_DEPOSIT: 'labels.heading.Recurring Deposit Products',
  SHARE: 'labels.heading.Share Products',
  CHARGE: 'labels.heading.Charges'
};

export const USAGE_KIND_ICONS: Record<UsageKind, string> = {
  LOAN: 'money-bill-alt',
  WORKING_CAPITAL: 'briefcase',
  SAVINGS: 'piggy-bank',
  FIXED_DEPOSIT: 'lock',
  RECURRING_DEPOSIT: 'sync',
  SHARE: 'chart-pie',
  CHARGE: 'receipt'
};

/** Where the page of each kind lives, below `/products`. */
const USAGE_KIND_PATHS: Record<UsageKind, string> = {
  LOAN: 'loan-products',
  WORKING_CAPITAL: 'loan-products',
  SAVINGS: 'saving-products',
  FIXED_DEPOSIT: 'fixed-deposit-products',
  RECURRING_DEPOSIT: 'recurring-deposit-products',
  SHARE: 'share-products',
  CHARGE: 'charges'
};

/** A product or charge that is set up in a currency. */
export interface UsageItem {
  kind: UsageKind;
  id: number;
  name: string;
  shortName?: string;
  /** False only when the record says it is inactive; records without a status count as active. */
  active: boolean;
  link: (string | number)[];
  queryParams?: Record<string, string>;
}

/** Everything that is set up in one currency, by kind. */
export interface CurrencyUsage {
  code: string;
  total: number;
  byKind: Record<UsageKind, UsageItem[]>;
}

/** One part of the usage bar. */
export interface UsageSegment {
  kind: UsageKind;
  count: number;
  /** Share of the bar, from 0 to 100. */
  percent: number;
}

/** The records of one kind that were loaded, or null when they could not be. */
export interface UsageSource {
  kind: UsageKind;
  records: unknown[] | null;
}

export type UsageIndex = Map<string, CurrencyUsage>;

export type UsageFilter = 'ALL' | 'IN_USE' | 'NOT_USED';

export const USAGE_FILTERS: UsageFilter[] = [
  'ALL',
  'IN_USE',
  'NOT_USED'
];

export const USAGE_FILTER_LABELS: Record<UsageFilter, string> = {
  ALL: 'labels.inputs.All',
  IN_USE: 'labels.text.In use',
  NOT_USED: 'labels.text.Not used'
};

export type CurrencySort = 'USAGE' | 'NAME' | 'CODE';

export const CURRENCY_SORTS: CurrencySort[] = [
  'USAGE',
  'NAME',
  'CODE'
];

export const CURRENCY_SORT_LABELS: Record<CurrencySort, string> = {
  USAGE: 'labels.inputs.Usage',
  NAME: 'labels.inputs.Name',
  CODE: 'labels.inputs.Code'
};

/** Amounts shown to preview how a currency is written. */
export const SAMPLE_AMOUNTS = [
  1,
  1234.5,
  1000000
];

/** An amount written the way the organization writes it in a currency. */
export interface FormattedAmount {
  symbol: string;
  number: string;
}

function emptyByKind(): Record<UsageKind, UsageItem[]> {
  return USAGE_KINDS.reduce(
    (byKind, kind) => {
      byKind[kind] = [];
      return byKind;
    },
    {} as Record<UsageKind, UsageItem[]>
  );
}

/** Usage with nothing in it, for a currency that no product or charge uses. */
export function emptyUsage(code: string): CurrencyUsage {
  return { code, total: 0, byKind: emptyByKind() };
}

/** The records of a list response, which is either an array or a page with `pageItems`. */
export function recordsOf(response: unknown): unknown[] {
  if (Array.isArray(response)) {
    return response;
  }
  const pageItems = (response as { pageItems?: unknown })?.pageItems;
  return Array.isArray(pageItems) ? pageItems : [];
}

function isActive(kind: UsageKind, record: Record<string, any>): boolean {
  if (kind === 'CHARGE') {
    return record.active !== false;
  }
  if (typeof record.status === 'string') {
    return !/inactive/i.test(record.status);
  }
  return true;
}

/**
 * The product or charge a record describes, and the code of its currency.
 * Returns null for a record without an id or a currency.
 */
export function toUsageItem(kind: UsageKind, value: unknown): { code: string; item: UsageItem } | null {
  const record = value as Record<string, any>;
  const code = record?.currency?.code ?? record?.currencyCode;
  if (record?.id == null || typeof code !== 'string' || !code) {
    return null;
  }
  const item: UsageItem = {
    kind,
    id: record.id,
    name: record.name ?? String(record.id),
    active: isActive(kind, record),
    link: [
      '/products',
      USAGE_KIND_PATHS[kind],
      record.id
    ]
  };
  if (record.shortName) {
    item.shortName = record.shortName;
  }
  if (kind === 'WORKING_CAPITAL') {
    item.queryParams = { productType: 'working-capital' };
  }
  return { code: code.toUpperCase(), item };
}

/**
 * Indexes what uses each currency. The loan list from `/loanproducts/basic-details` holds the working capital
 * products too, so its records go to whichever kind their `productType` names.
 */
export function buildUsageIndex(sources: UsageSource[]): UsageIndex {
  const index: UsageIndex = new Map();
  for (const source of sources) {
    for (const record of source.records ?? []) {
      const kind =
        source.kind === 'LOAN' && (record as { productType?: string })?.productType === 'working-capital'
          ? 'WORKING_CAPITAL'
          : source.kind;
      const entry = toUsageItem(kind, record);
      if (!entry) {
        continue;
      }
      let usage = index.get(entry.code);
      if (!usage) {
        usage = emptyUsage(entry.code);
        index.set(entry.code, usage);
      }
      usage.byKind[kind].push(entry.item);
      usage.total += 1;
    }
  }
  for (const usage of index.values()) {
    for (const kind of USAGE_KINDS) {
      usage.byKind[kind].sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  return index;
}

/** What uses a currency; empty when nothing does. */
export function usageOf(index: UsageIndex | null | undefined, code: string): CurrencyUsage {
  return index?.get(code) ?? emptyUsage(code);
}

/** The parts of the usage bar, largest kinds first, that together fill it. */
export function usageSegments(usage: CurrencyUsage): UsageSegment[] {
  if (!usage.total) {
    return [];
  }
  return USAGE_KINDS.map((kind) => ({
    kind,
    count: usage.byKind[kind].length,
    percent: (usage.byKind[kind].length / usage.total) * 100
  })).filter((segment) => segment.count > 0);
}

/** The kinds that use a currency, with how many of each, in the listing order. */
export function usedKinds(usage: CurrencyUsage): { kind: UsageKind; count: number }[] {
  return USAGE_KINDS.map((kind) => ({ kind, count: usage.byKind[kind].length })).filter((entry) => entry.count > 0);
}

/** How many of the products and charges that use a currency are inactive. */
export function inactiveCount(usage: CurrencyUsage): number {
  return USAGE_KINDS.reduce((count, kind) => count + usage.byKind[kind].filter((item) => !item.active).length, 0);
}

/** Whether a currency passes the usage filter. */
export function matchesUsageFilter(filter: UsageFilter, usage: CurrencyUsage): boolean {
  switch (filter) {
    case 'IN_USE':
      return usage.total > 0;
    case 'NOT_USED':
      return usage.total === 0;
    default:
      return true;
  }
}

/** The symbol a currency is written with: the organization's own, else the usual one for the locale, else none. */
export function currencySymbol(currency: OrganizationCurrency, locale: string): string {
  if (currency.displaySymbol) {
    return currency.displaySymbol;
  }
  try {
    const symbol = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.code,
      currencyDisplay: 'narrowSymbol'
    })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value;
    return symbol && symbol !== currency.code ? symbol : '';
  } catch {
    return '';
  }
}

/** A whole number of decimal places that `Intl` accepts. */
export function decimalPlacesOf(currency: OrganizationCurrency): number {
  const places = Number(currency.decimalPlaces);
  return Number.isFinite(places) ? Math.min(Math.max(Math.trunc(places), 0), 20) : 2;
}

/** An amount with the decimal places the organization set for a currency. */
export function formatAmount(amount: number, currency: OrganizationCurrency, locale: string): FormattedAmount {
  const places = decimalPlacesOf(currency);
  let number: string;
  try {
    number = new Intl.NumberFormat(locale, {
      minimumFractionDigits: places,
      maximumFractionDigits: places
    }).format(amount);
  } catch {
    number = amount.toFixed(places);
  }
  return { symbol: currencySymbol(currency, locale), number };
}

/** The name of a currency in the language of the page, falling back to the name the server gives. */
export function localizedCurrencyName(currency: OrganizationCurrency, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'currency' }).of(currency.code);
    if (name && name !== currency.code) {
      return name.charAt(0).toUpperCase() + name.slice(1);
    }
  } catch {
    // Older browsers, or an unknown code: use the server's name.
  }
  return currency.name || currency.code;
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Whether a search term matches the code, either name or the symbol of a currency. */
export function matchesCurrencySearch(
  currency: OrganizationCurrency,
  localizedName: string,
  symbol: string,
  term: string
): boolean {
  const query = normalize(term.trim());
  if (!query) {
    return true;
  }
  return [
    currency.code,
    currency.name,
    localizedName,
    symbol
  ].some((value) => !!value && normalize(value).includes(query));
}

/**
 * Sorts currencies without changing the list given: by usage puts the most used first and the unused
 * last, each by name; by name and by code are alphabetical.
 */
export function sortCurrencies(
  currencies: OrganizationCurrency[],
  sort: CurrencySort,
  nameOf: (currency: OrganizationCurrency) => string,
  usageCount: (code: string) => number
): OrganizationCurrency[] {
  const byName = (a: OrganizationCurrency, b: OrganizationCurrency) => nameOf(a).localeCompare(nameOf(b));
  return [...currencies].sort((a, b) => {
    if (sort === 'CODE') {
      return a.code.localeCompare(b.code);
    }
    if (sort === 'USAGE') {
      return usageCount(b.code) - usageCount(a.code) || byName(a, b);
    }
    return byName(a, b);
  });
}

/** A group of the catalog: the currencies whose key starts with one letter. */
export interface LetterGroup {
  letter: string;
  currencies: OrganizationCurrency[];
}

/** Groups sorted currencies by the first letter of a key, keeping their order. Keys without a letter go under '#'. */
export function groupByLetter(
  currencies: OrganizationCurrency[],
  keyOf: (currency: OrganizationCurrency) => string
): LetterGroup[] {
  const groups: LetterGroup[] = [];
  for (const currency of currencies) {
    const first = normalize(keyOf(currency)).charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '#';
    let group = groups.find((candidate) => candidate.letter === letter);
    if (!group) {
      group = { letter, currencies: [] };
      groups.push(group);
    }
    group.currencies.push(currency);
  }
  return groups.sort((a, b) => (a.letter === '#' ? 1 : b.letter === '#' ? -1 : a.letter.localeCompare(b.letter)));
}

/** The codes to send when a currency is added, or null when it is already in the list. */
export function codesWithAdded(selected: OrganizationCurrency[], code: string): string[] | null {
  const codes = selected.map((currency) => currency.code);
  return codes.includes(code) ? null : [
        ...codes,
        code
      ];
}

/** The codes to send when a currency is removed, or null when it is not in the list. */
export function codesWithRemoved(selected: OrganizationCurrency[], code: string): string[] | null {
  const codes = selected.map((currency) => currency.code);
  return codes.includes(code) ? codes.filter((candidate) => candidate !== code) : null;
}

/**
 * Makes a list hold the currencies of the codes given, in that order, keeping the same array: the list
 * comes from the route resolver, which the overview and the catalog share.
 */
export function applySelection(target: OrganizationCurrency[], codes: string[], catalog: OrganizationCurrency[]): void {
  const known = new Map<string, OrganizationCurrency>();
  for (const currency of catalog) {
    known.set(currency.code, currency);
  }
  for (const currency of target) {
    known.set(currency.code, currency);
  }
  const next = codes.map((code) => known.get(code)).filter((currency): currency is OrganizationCurrency => !!currency);
  target.splice(0, target.length, ...next);
}
