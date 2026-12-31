/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CreditFileIndexSummary,
  CreditFileRetention,
  booleanOrNull,
  countOrNull,
  isCount,
  isPositiveId,
  isRecord,
  normalizeFileIndexSummary,
  normalizeFileRetention,
  normalizeLocalDate,
  normalizeTimestamp
} from 'app/loans/models/credit-origination-board.model';
import { FacetCount, PanelSource, readCounts, readSources, text } from '../operations-dashboard/operations-task.model';

/**
 * Typed view of the regulatory endpoints of the financial panel (`/v2/financial-panel/regulatory/*`, WEB-1841).
 * The backend leaves out what no source reported. The readers keep it as null, which the views never show as zero.
 */

/** The filters of the list that take one code, with the codes the backend accepts. */
export const FILE_FILTERS = {
  creditStatus: [
    'IN_ORIGINATION',
    'WON',
    'ACTIVE',
    'SETTLED',
    'OVERPAID',
    'WRITTEN_OFF',
    'RESCHEDULED',
    'NOT_GRANTED'
  ],
  completeness: [
    'COMPLETE',
    'MISSING_ITEMS',
    'UNKNOWN'
  ],
  certification: [
    'CERTIFIED',
    'MISSING',
    'NOT_APPLICABLE',
    'UNKNOWN'
  ],
  retentionStatus: [
    'NOT_STARTED',
    'ACTIVE',
    'PERIOD_ENDED',
    'UNKNOWN'
  ],
  legalHold: [
    'YES',
    'NO',
    'UNKNOWN'
  ],
  c0441: [
    'APPLICABLE',
    'COMPLETE',
    'INCOMPLETE',
    'NOT_APPLICABLE',
    'UNKNOWN'
  ]
} as const;
export type FileFilter = keyof typeof FILE_FILTERS;
export const FILE_FILTER_NAMES = Object.keys(FILE_FILTERS) as FileFilter[];

export type FileOrder = 'applicationId' | 'customerName' | 'terminatedOn' | 'retainUntil';

/** The backend refuses a larger offset, so the list pages that far and asks for a narrower filter. */
export const MAX_FILES_OFFSET = 10_000;

export type RegulatoryFilters = Record<FileFilter, string> & { q: string; officeId: number | null; quarter: string };

export interface RegulatoryFilesQuery extends RegulatoryFilters {
  orderBy: FileOrder;
  sortOrder: 'ASC' | 'DESC';
  offset: number;
  limit: number;
}

export interface CertificationCounts {
  certified: number | null;
  missing: number | null;
  notApplicable: number | null;
  unknown: number | null;
}

export interface RegulatoryFile {
  fileKey: string;
  applicationId: string | null;
  applicationType: string | null;
  loanId: number | null;
  clientId: number | null;
  loanAccountNo: string | null;
  customerName: string | null;
  customerProfile: string | null;
  maskedIdHash: string | null;
  officeName: string | null;
  productName: string | null;
  opportunityStatus: string | null;
  opportunityStatusOn: string | null;
  creditStatus: string;
  loanStatus: string | null;
  fileIndex: CreditFileIndexSummary;
  certification: CertificationCounts & { status: string };
  retention: CreditFileRetention;
  creditEvent: { type: string | null; occurredOn: string | null; status: string } | null;
  crmStatus: string | null;
}

export interface RegulatoryFilesPage {
  businessDate: string | null;
  populationComplete: boolean;
  total: number;
  facets: Record<FileFilter, FacetCount[]>;
  items: RegulatoryFile[];
}

export interface RegulatoryDeadline {
  code: string;
  description: string | null;
  obligation: string | null;
  responsibleRole: string | null;
  dueOn: string | null;
  fulfilledOn: string | null;
  status: string;
  reason: string | null;
  evidenceAvailable: boolean;
}

export interface C0441Report {
  quarter: string;
  effectiveFrom: string | null;
  applicable: number;
  complete: number | null;
  incomplete: number | null;
  dataUnknown: number;
  applicabilityUnknown: number;
  eventDateUnknown: number;
  submission: {
    status: string;
    dueOn: string | null;
    recipients: { recipient: string; submittedOn: string | null }[];
  };
  submissions: {
    dueQuarters: number | null;
    onTime: number | null;
    nextQuarter: string | null;
    nextDueOn: string | null;
  };
}

export interface RegulatorySummary {
  businessDate: string;
  generatedAt: string | null;
  populationComplete: boolean;
  files: number;
  completeness: {
    complete: number | null;
    incomplete: number | null;
    missingItems: number | null;
    unknown: number;
  };
  retention: {
    active: number;
    periodEnded: number | null;
    notStarted: number;
    unknown: number;
    legalHold: number | null;
    extended: number | null;
    legalHoldUnknown: number;
  };
  certification: CertificationCounts & { filesWithoutIndex: number };
  cnbv: {
    authorized: boolean;
    available: boolean;
    recorded: number | null;
    fulfilled: number | null;
    fulfilledOnTime: number | null;
    pending: number | null;
    overdue: number | null;
    withoutDeadline: number | null;
    loggedConsultations: number | null;
  };
  deadlines: RegulatoryDeadline[];
  c0441: C0441Report;
  sources: PanelSource[];
}

function readCertification(value: Record<string, unknown>): CertificationCounts {
  return {
    certified: countOrNull(value.certified),
    missing: countOrNull(value.missing),
    notApplicable: countOrNull(value.notApplicable),
    unknown: countOrNull(value.unknown)
  };
}

const idOrNull = (value: unknown): number | null => (isPositiveId(value) ? value : null);

/** `GET /v2/financial-panel/regulatory/files/{fileKey}`, and each row of the list. */
export function readRegulatoryFile(value: unknown): RegulatoryFile | null {
  if (!isRecord(value) || !text(value.fileKey) || !text(value.creditStatus)) return null;
  const fileIndex = normalizeFileIndexSummary(value.fileIndex);
  const retention = normalizeFileRetention(value.retention);
  const certification = isRecord(value.certification) ? value.certification : {};
  const event = isRecord(value.creditEvent) ? value.creditEvent : null;
  const loanId = idOrNull(value.loanId);
  const applicationId = text(value.applicationId);
  // The key opens the audited index, so it has to name the credit of the row.
  if (value.fileKey !== (loanId ? `LOAN-${loanId}` : `CRM-${applicationId}`)) return null;
  if (!fileIndex || !retention || !text(certification.status)) return null;
  return {
    fileKey: value.fileKey as string,
    applicationId,
    applicationType: text(value.applicationType),
    loanId,
    clientId: idOrNull(value.clientId),
    loanAccountNo: text(value.loanAccountNo),
    customerName: text(value.customerName),
    customerProfile: text(value.customerProfile),
    maskedIdHash: text(value.maskedIdHash),
    officeName: text(value.officeName),
    productName: text(value.productName),
    opportunityStatus: text(value.opportunityStatus),
    opportunityStatusOn: normalizeTimestamp(value.opportunityStatusOn),
    creditStatus: text(value.creditStatus)!,
    loanStatus: text(value.loanStatus),
    fileIndex,
    certification: { status: text(certification.status)!, ...readCertification(certification) },
    retention,
    creditEvent:
      event && text(event.status)
        ? { type: text(event.type), occurredOn: normalizeLocalDate(event.occurredOn), status: text(event.status)! }
        : null,
    crmStatus: text(value.crmStatus)
  };
}

/** `GET /v2/financial-panel/regulatory/files`. The page must belong to the requested query and agree with its total. */
export function readRegulatoryFiles(value: unknown, query: RegulatoryFilesQuery): RegulatoryFilesPage | null {
  if (!isRecord(value) || !isCount(value.totalFilteredRecords) || !Array.isArray(value.pageItems)) return null;
  const applied = isRecord(value.filters) ? value.filters : {};
  if (applied.offset !== query.offset || (applied.officeId ?? null) !== query.officeId || ([
        ...FILE_FILTER_NAMES,
        'quarter'
      ] as const).some((name) => (applied[name] ?? '') !== query[name])) return null;
  const expected = Math.min(query.limit, Math.max(0, value.totalFilteredRecords - query.offset));
  const items = value.pageItems.map(readRegulatoryFile);
  if (items.length !== expected || items.some((item) => !item)) return null;
  if (new Set(items.map((item) => item!.fileKey)).size !== items.length) return null;
  const facets = isRecord(value.facets) ? value.facets : {};
  return {
    businessDate: normalizeLocalDate(value.businessDate),
    populationComplete: value.populationComplete === true,
    total: value.totalFilteredRecords,
    facets: Object.fromEntries(
      FILE_FILTER_NAMES.map((name) => [
        name,
        readCounts(facets[name])
      ])
    ) as Record<FileFilter, FacetCount[]>,
    items: items as RegulatoryFile[]
  };
}

function readDeadline(value: unknown): RegulatoryDeadline[] {
  return isRecord(value) && text(value.code) && text(value.status)
    ? [
        {
          code: text(value.code)!,
          description: text(value.description),
          obligation: text(value.obligation),
          responsibleRole: text(value.responsibleRole),
          dueOn: normalizeLocalDate(value.dueOn),
          fulfilledOn: normalizeLocalDate(value.fulfilledOn),
          status: text(value.status)!,
          reason: text(value.reason),
          evidenceAvailable: value.evidenceAvailable === true
        }
      ]
    : [];
}

function readC0441(value: unknown): C0441Report | null {
  if (!isRecord(value) || !text(value.quarter) || !isRecord(value.submission)) return null;
  const { applicable, dataUnknown, applicabilityUnknown, eventDateUnknown, submission } = value;
  if (![
      applicable,
      dataUnknown,
      applicabilityUnknown,
      eventDateUnknown
    ].every(isCount)) return null;
  if (!text(submission.status)) return null;
  const submissions = isRecord(value.submissions) ? value.submissions : {};
  return {
    quarter: text(value.quarter)!,
    effectiveFrom: normalizeLocalDate(value.effectiveFrom),
    applicable: applicable as number,
    complete: countOrNull(value.complete),
    incomplete: countOrNull(value.incomplete),
    dataUnknown: dataUnknown as number,
    applicabilityUnknown: applicabilityUnknown as number,
    eventDateUnknown: eventDateUnknown as number,
    submission: {
      status: text(submission.status)!,
      dueOn: normalizeLocalDate(submission.dueOn),
      recipients: Array.isArray(submission.recipients)
        ? submission.recipients.flatMap((item) =>
            isRecord(item) && text(item.recipient)
              ? [{ recipient: text(item.recipient)!, submittedOn: normalizeLocalDate(item.submittedOn) }]
              : []
          )
        : []
    },
    submissions: {
      dueQuarters: countOrNull(submissions.dueQuarters),
      onTime: countOrNull(submissions.onTime),
      nextQuarter: text(submissions.nextQuarter),
      nextDueOn: normalizeLocalDate(submissions.nextDueOn)
    }
  };
}

/** `GET /v2/financial-panel/regulatory/summary`, for the requested branch and quarter. */
export function readRegulatorySummary(
  value: unknown,
  query: { officeId: number | null; quarter: string }
): RegulatorySummary | null {
  if (!isRecord(value) || !isCount(value.files) || (value.officeId ?? null) !== query.officeId) return null;
  const businessDate = normalizeLocalDate(value.businessDate);
  const c0441 = readC0441(value.c0441);
  const { completeness, retention, certification, cnbv } = value;
  if (!businessDate || !c0441 || (query.quarter && c0441.quarter !== query.quarter)) return null;
  if (!isRecord(completeness) || !isRecord(retention) || !isRecord(certification) || !isRecord(cnbv)) return null;
  if (![
      completeness.unknown,
      retention.active,
      retention.notStarted,
      retention.unknown,
      retention.legalHoldUnknown,
      certification.filesWithoutIndex
    ].every(isCount)) return null;
  return {
    businessDate,
    generatedAt: normalizeTimestamp(value.generatedAt),
    populationComplete: value.populationComplete === true,
    files: value.files,
    completeness: {
      complete: countOrNull(completeness.complete),
      incomplete: countOrNull(completeness.incomplete),
      missingItems: countOrNull(completeness.missingItems),
      unknown: completeness.unknown as number
    },
    retention: {
      active: retention.active as number,
      periodEnded: countOrNull(retention.periodEnded),
      notStarted: retention.notStarted as number,
      unknown: retention.unknown as number,
      legalHold: countOrNull(retention.legalHold),
      extended: countOrNull(retention.extended),
      legalHoldUnknown: retention.legalHoldUnknown as number
    },
    certification: {
      ...readCertification(certification),
      filesWithoutIndex: certification.filesWithoutIndex as number
    },
    cnbv: {
      authorized: cnbv.authorized === true,
      available: cnbv.status === 'AVAILABLE',
      recorded: countOrNull(cnbv.recorded),
      fulfilled: countOrNull(cnbv.fulfilled),
      fulfilledOnTime: countOrNull(cnbv.fulfilledOnTime),
      pending: countOrNull(cnbv.pending),
      overdue: countOrNull(cnbv.overdue),
      withoutDeadline: countOrNull(cnbv.withoutDeadline),
      loggedConsultations: countOrNull(cnbv.loggedConsultations)
    },
    deadlines: Array.isArray(value.deadlines) ? value.deadlines.flatMap(readDeadline) : [],
    c0441,
    sources: readSources(value.sources)
  };
}

/** The key of a file in a link: a loan, or the Application ID of an Opportunity without one. */
export const validFileKey = (key: string): boolean =>
  /^(LOAN-[1-9]\d{0,17}|CRM-[A-Za-z0-9][A-Za-z0-9._-]{0,63})$/.test(key);

/** Whole percentage of a verified part, or null while either is unknown. A part never rounds up to 100. */
export function share(part: number | null, total: number | null): number | null {
  return part === null || !total ? null : Math.floor((part * 100) / total);
}

const quarterIndex = (date: string): number => Number(date.slice(0, 4)) * 4 + Math.floor((+date.slice(5, 7) - 1) / 3);

/** Every quarter from the first that counts, or the current one if that is earlier, to the latest of both. */
export function quarterOptions(businessDate: string, effectiveFrom: string | null, selected: string): string[] {
  const current = quarterIndex(businessDate);
  const first = effectiveFrom ? quarterIndex(effectiveFrom) : current;
  const options: string[] = [];
  for (let index = Math.max(current, first); index >= Math.min(current, first); index--) {
    options.push(`${Math.floor(index / 4)}-Q${(index % 4) + 1}`);
  }
  return options.includes(selected) || !selected ? options : [
        selected,
        ...options
      ];
}

type DateParts = [
  number,
  number,
  number
];
const parts = (date: string): DateParts => date.split('-').map(Number) as DateParts;
const lastDay = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();
const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** Calendar years, months and days between two dates, or null when the second is not later. */
export function periodBetween(from: string, to: string): { years: number; months: number; days: number } | null {
  if (to <= from) return null;
  const [
    fromYear,
    fromMonth,
    fromDay
  ] = parts(from);
  const [
    toYear,
    toMonth,
    toDay
  ] = parts(to);
  let months = (toYear - fromYear) * 12 + toMonth - fromMonth;
  // A month that is too short ends the period on its last day, as 29 February does ten years later.
  if (toDay < Math.min(fromDay, lastDay(toYear, toMonth))) months--;
  const year = fromYear + Math.floor((fromMonth - 1 + months) / 12);
  const month = ((fromMonth - 1 + months) % 12) + 1;
  const anchor = Date.UTC(year, month - 1, Math.min(fromDay, lastDay(year, month))) / 86_400_000;
  return { years: Math.floor(months / 12), months: months % 12, days: dayNumber(to) - anchor };
}

/** Where a date falls between two others, from 0 to 100. */
export function periodProgress(from: string, to: string, date: string): number {
  const length = dayNumber(to) - dayNumber(from);
  return length > 0 ? Math.min(100, Math.max(0, ((dayNumber(date) - dayNumber(from)) * 100) / length)) : 100;
}
