/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Custom Models */
import { GlobalConfiguration } from './configuration.model';

/** Areas the configurations are grouped into. */
export type ConfigurationCategory =
  'LOANS' | 'SAVINGS' | 'ACCOUNTING' | 'GROUPS' | 'DATES' | 'SECURITY' | 'INTEGRATIONS' | 'GENERAL';

/** Category filter: one category, or every category. */
export type ConfigurationCategoryFilter = 'ALL' | ConfigurationCategory;

/** Status filter of the configurations. */
export type ConfigurationStatusFilter = 'ALL' | 'ENABLED' | 'DISABLED';

/** Categories in the order they are offered. */
export const CONFIGURATION_CATEGORIES: ConfigurationCategory[] = [
  'LOANS',
  'SAVINGS',
  'ACCOUNTING',
  'GROUPS',
  'DATES',
  'SECURITY',
  'INTEGRATIONS',
  'GENERAL'
];

/** Translation keys of the categories. */
export const CONFIGURATION_CATEGORY_LABELS: Record<ConfigurationCategoryFilter, string> = {
  ALL: 'labels.text.All',
  LOANS: 'labels.catalogs.Loans',
  SAVINGS: 'labels.catalogs.Savings',
  ACCOUNTING: 'labels.catalogs.Accounting',
  GROUPS: 'labels.text.Groups',
  DATES: 'labels.catalogs.Dates and holidays',
  SECURITY: 'labels.catalogs.Security',
  INTEGRATIONS: 'labels.catalogs.Events and integrations',
  GENERAL: 'labels.text.General'
};

/** Icons of the categories. */
export const CONFIGURATION_CATEGORY_ICONS: Record<ConfigurationCategoryFilter, string> = {
  ALL: 'list',
  LOANS: 'hand-holding-usd',
  SAVINGS: 'piggy-bank',
  ACCOUNTING: 'calculator',
  GROUPS: 'users',
  DATES: 'calendar-alt',
  SECURITY: 'shield-alt',
  INTEGRATIONS: 'exchange-alt',
  GENERAL: 'cog'
};

/** Status filters in the order they are offered. */
export const CONFIGURATION_STATUS_FILTERS: ConfigurationStatusFilter[] = [
  'ALL',
  'ENABLED',
  'DISABLED'
];

/** Translation keys of the status filters. */
export const CONFIGURATION_STATUS_FILTER_LABELS: Record<ConfigurationStatusFilter, string> = {
  ALL: 'labels.text.All',
  ENABLED: 'labels.catalogs.Enabled',
  DISABLED: 'labels.catalogs.Disabled'
};

/**
 * Words that place a configuration in a category, checked in order: the first rule with a
 * matching word wins. A word matches the start of any word of the name, so `penalt`
 * matches `penalty-wait-period`, and a word with a hyphen matches those words in a row.
 * Loans are checked twice so that names with "loan" stay with loans, while other
 * repayment settings that are about holidays go to dates.
 */
const CATEGORY_RULES: { category: ConfigurationCategory; words: string[] }[] = [
  { category: 'SECURITY', words: [
      'maker-checker',
      'password',
      'login',
      'two-factor'
    ] },
  { category: 'GROUPS', words: [
      'group',
      'jlg',
      'meeting'
    ] },
  {
    category: 'SAVINGS',
    words: [
      'savings',
      'deposit',
      'withdrawal',
      'interest-posting'
    ]
  },
  {
    category: 'ACCOUNTING',
    words: [
      'gl-account',
      'financial-year',
      'accrual',
      'account-mapping',
      'retained',
      'opening-balances',
      'rounding',
      'provisioning'
    ]
  },
  {
    category: 'INTEGRATIONS',
    words: [
      'event',
      'purge',
      's3',
      'payment-hub',
      'idempotency'
    ]
  },
  { category: 'LOANS', words: [
      'loan',
      'asset-transfer',
      'asset-externalization'
    ] },
  {
    category: 'DATES',
    words: [
      'holiday',
      'workingday',
      'business-date',
      'cob',
      'organisation-start-date',
      'backdated'
    ]
  },
  {
    category: 'LOANS',
    words: [
      'repayment',
      'emi',
      'penalt',
      'delinquency',
      'arrears',
      'payoff',
      'disburs',
      'next-payment'
    ]
  }
];

/** Words shown in capitals in the readable names. */
const ACRONYMS = new Set([
  'cob',
  'emi',
  'gl',
  'id',
  'jlg',
  'pl',
  's3',
  'tpt',
  'wcl'
]);

/**
 * The category a configuration belongs to, from its name.
 * @param name Name of the configuration, such as `penalty-wait-period`.
 */
export function configurationCategory(name: string): ConfigurationCategory {
  const words = `-${(name || '').toLowerCase()}`;
  const rule = CATEGORY_RULES.find((candidate) => candidate.words.some((word) => words.includes(`-${word}`)));
  return rule ? rule.category : 'GENERAL';
}

/**
 * A readable name for a configuration, such as "Penalty wait period" for `penalty-wait-period`.
 * @param name Name of the configuration.
 */
export function readableConfigurationName(name: string): string {
  const words = (name || '').split(/[-_]+/).filter(Boolean);
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) {
        return lower.toUpperCase();
      }
      return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(' ');
}

/** Kind of value a configuration holds. */
export type ConfigurationValueKind = 'string' | 'date' | 'number';

/**
 * The value a configuration uses: its text value, else its date value, else its number value.
 * @param configuration The configuration.
 */
export function configurationValueKind(configuration: GlobalConfiguration): ConfigurationValueKind {
  if (hasValue(configuration.stringValue)) {
    return 'string';
  }
  if (hasValue(configuration.dateValue)) {
    return 'date';
  }
  return 'number';
}

/**
 * Whether a configuration value is set.
 * @param value The value.
 */
export function hasValue(value: unknown): boolean {
  if (value == null) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return String(value).trim() !== '';
}

/**
 * A date value as `yyyy-MM-dd` text, so it can be searched and sorts in date order.
 * Fineract sends dates as `[year, month, day]`.
 * @param value The date value.
 */
export function dateValueText(value: unknown): string {
  if (!hasValue(value)) {
    return '';
  }
  if (!Array.isArray(value)) {
    return String(value);
  }
  const [
    year,
    month,
    day
  ] = value;
  return [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0')
  ].join('-');
}

/**
 * Whether a configuration matches a status filter.
 * @param configuration The configuration.
 * @param status The status filter.
 */
export function matchesStatus(configuration: GlobalConfiguration, status: ConfigurationStatusFilter): boolean {
  switch (status) {
    case 'ENABLED':
      return configuration.enabled === true;
    case 'DISABLED':
      return configuration.enabled !== true;
    default:
      return true;
  }
}

/**
 * Whether a configuration matches a category filter.
 * @param configuration The configuration.
 * @param category The category filter.
 */
export function matchesCategory(configuration: GlobalConfiguration, category: ConfigurationCategoryFilter): boolean {
  return category === 'ALL' || configurationCategory(configuration.name) === category;
}

/**
 * Whether a configuration matches the search text, by its name, readable name, description, or its text,
 * number or date value.
 * @param configuration The configuration.
 * @param search The search text.
 */
export function matchesSearch(configuration: GlobalConfiguration, search: string): boolean {
  const text = (search || '').trim().toLowerCase();
  if (!text) {
    return true;
  }
  return [
    configuration.name,
    readableConfigurationName(configuration.name),
    configuration.description,
    configuration.stringValue,
    configuration.value,
    dateValueText(configuration.dateValue)
  ].some((field) => field != null && String(field).toLowerCase().includes(text));
}
