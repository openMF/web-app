/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { IconProp } from '@fortawesome/fontawesome-svg-core';

/** A parameter a report asks for when it is run. */
export interface ReportParameterLink {
  id?: number;
  parameterId?: number;
  parameterName?: string;
}

/** A report as `GET /reports` returns it. */
export interface Report {
  id: number;
  reportName: string;
  reportType?: string;
  reportSubType?: string;
  reportCategory?: string;
  description?: string;
  coreReport?: boolean;
  useReport?: boolean;
  reportParameters?: ReportParameterLink[];
}

/** Category of the reports that have none, or the literal "(NULL)" some databases hold. */
export const UNCATEGORIZED = '__UNCATEGORIZED__';

/** Value of the category and type filters that shows every report. */
export const ALL = 'ALL';

/** Whether to show core reports, custom reports or both. */
export type ReportOriginFilter = 'ALL' | 'CORE' | 'CUSTOM';

export const REPORT_ORIGIN_FILTERS: ReportOriginFilter[] = [
  'ALL',
  'CORE',
  'CUSTOM'
];

export const REPORT_ORIGIN_FILTER_LABELS: Record<ReportOriginFilter, string> = {
  ALL: 'labels.text.All',
  CORE: 'labels.catalogs.Core',
  CUSTOM: 'labels.catalogs.Custom'
};

const CATEGORY_ICONS: Record<string, IconProp> = {
  client: 'user',
  group: 'users',
  loan: 'hand-holding-usd',
  savings: 'piggy-bank',
  fund: 'sack-dollar',
  accounting: 'calculator',
  transaction: 'exchange-alt',
  other: 'folder'
};

const TYPE_ICONS: Record<string, IconProp> = {
  table: 'table',
  pentaho: 'file-pdf',
  chart: 'chart-bar',
  sms: 'comment-alt',
  email: 'envelope'
};

/**
 * The category a report is listed under.
 * @param category The report's category.
 */
export function reportCategoryKey(category: string | null | undefined): string {
  const trimmed = (category ?? '').trim();
  return !trimmed || trimmed.toUpperCase() === '(NULL)' ? UNCATEGORIZED : trimmed;
}

/**
 * Icon of a report category.
 * @param category The category, as `reportCategoryKey` returns it.
 */
export function reportCategoryIcon(category: string): IconProp {
  if (category === UNCATEGORIZED) {
    return 'folder-open';
  }
  return CATEGORY_ICONS[category.toLowerCase()] ?? 'tag';
}

/**
 * Icon of a report type.
 * @param type The report type, such as "Table".
 */
export function reportTypeIcon(type: string | null | undefined): IconProp {
  return TYPE_ICONS[(type ?? '').toLowerCase()] ?? 'file-alt';
}

/**
 * The first paragraph of a description, on one line, for the table.
 * @param description The report description.
 */
export function descriptionSummary(description: string | null | undefined): string {
  const paragraph = (description ?? '')
    .split(/\r?\n\s*\r?\n/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .find((part) => part.length > 0);
  return paragraph ?? '';
}

/**
 * Distinct values of a field, most frequent first, then by name.
 * Values listed in `last` keep that order after the others.
 * @param values The values.
 * @param last Values to put at the end.
 */
export function byFrequency(values: string[], last: string[] = []): string[] {
  const counts = new Map<string, number>();
  values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  const rest = [...counts.keys()].filter((value) => !last.includes(value));
  rest.sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
  return [
    ...rest,
    ...last.filter((value) => counts.has(value))
  ];
}

/**
 * Whether a report matches the search text.
 * Looks in the name, description, category, type and parameter names.
 * @param report The report.
 * @param search The search text.
 * @param extra Other text to look in, such as translated labels.
 */
export function matchesSearch(report: Report, search: string, extra: string[] = []): boolean {
  const terms = (search ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) {
    return true;
  }
  const haystack = [
    report.reportName,
    report.description,
    report.reportCategory,
    report.reportType,
    report.reportSubType,
    ...(report.reportParameters ?? []).map((parameter) => parameter.parameterName),
    ...extra
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

/**
 * Whether a report matches the core or custom filter.
 * @param report The report.
 * @param origin The filter.
 */
export function matchesOrigin(report: Report, origin: ReportOriginFilter): boolean {
  switch (origin) {
    case 'CORE':
      return !!report.coreReport;
    case 'CUSTOM':
      return !report.coreReport;
    default:
      return true;
  }
}

/**
 * Whether a report is in the selected category.
 * @param report The report.
 * @param category The category, or `ALL`.
 */
export function matchesCategory(report: Report, category: string): boolean {
  return category === ALL || reportCategoryKey(report.reportCategory) === category;
}

/**
 * Whether a report has the selected type.
 * @param report The report.
 * @param type The type, or `ALL`.
 */
export function matchesType(report: Report, type: string): boolean {
  return type === ALL || (report.reportType ?? '') === type;
}
