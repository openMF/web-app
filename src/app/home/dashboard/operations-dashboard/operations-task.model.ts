/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { sanitizeCsvValue } from 'app/core/utils/csv.utils';
import {
  isCount,
  isPositiveId,
  isRecord,
  normalizeLocalDate,
  normalizeTimestamp,
  stringOrNull
} from 'app/loans/models/credit-origination-board.model';

/**
 * Typed view of the WEB-1671 BE-01 financial panel contract (`/v2/financial-panel/*`).
 * Every response is untrusted JSON: the readers below return null instead of guessing when a shape is invalid.
 */

export const PANEL_SECTIONS = [
  'PROSPECTS',
  'CREDITS',
  'COLLECTIONS'
] as const;
export type PanelSection = (typeof PANEL_SECTIONS)[number];

export const SECTION_STAGES: Record<PanelSection, readonly string[]> = {
  PROSPECTS: [
    'NEW',
    'DOCUMENTATION_IN_PROGRESS',
    'KYC_VERIFICATION',
    'ACTION_REQUIRED',
    'HUMAN_REVIEW',
    'VERIFIED',
    'UNMAPPED'
  ],
  CREDITS: [
    'PARAMETRIC_SCORE',
    'FILE_INTEGRATION',
    'CREDIT_ANALYSIS',
    'APPROVAL',
    'LEGAL_INSTRUMENTATION',
    'DISBURSEMENT'
  ],
  COLLECTIONS: [
    'IN_ARREARS',
    'CURRENT'
  ]
};

/** Where each section's records come from, as the design labels them. */
export const SECTION_SOURCES: Record<PanelSection, string> = {
  PROSPECTS: 'TWENTY_CRM',
  CREDITS: 'TWENTY_CRM_MIFOS_X',
  COLLECTIONS: 'MIFOS_X'
};

export const TRAFFIC_LIGHTS = [
  'NONE',
  'YELLOW',
  'ORANGE',
  'RED',
  'UNKNOWN',
  'NOT_APPLICABLE'
] as const;
export type TrafficLight = (typeof TRAFFIC_LIGHTS)[number];
/** The aging filters offered by the design. Each maps to one server-side `aging` value. */
export const AGING_FILTERS = [
  'YELLOW',
  'ORANGE',
  'RED'
] as const;
export type AgingFilter = (typeof AGING_FILTERS)[number];

export interface AgingCounts {
  none: number;
  yellow: number;
  orange: number;
  red: number;
  unknown: number;
}

export interface PanelSource {
  source: string;
  scope: string | null;
  status: string;
  observedAt: string | null;
  maxAgeSeconds: number | null;
  staleCount: number | null;
}

export interface SectionSummary {
  section: PanelSection;
  /** False also when the section could not be read; `unavailable` tells the two apart. */
  authorized: boolean;
  /** The server answered for this section, but its figures were malformed. */
  unavailable: boolean;
  population: number | null;
  pending: number | null;
  aging: AgingCounts | null;
  overThreshold: number | null;
  coverage: string[];
}

export interface PanelSummary {
  businessDate: string | null;
  generatedAt: string | null;
  inactiveThresholdDays: number;
  sections: SectionSummary[];
  prospectTenDayTarget: { thresholdDays: number; target: number; actual: number | null; met: boolean | null };
  sources: PanelSource[];
}

export interface PanelTask {
  taskKey: string;
  section: PanelSection;
  applicationId: string | null;
  prospectId: number | null;
  prospectExternalRef: string | null;
  clientId: number | null;
  loanId: number | null;
  loanAccountNo: string | null;
  customerName: string | null;
  productName: string | null;
  productType: string | null;
  stageCode: string;
  stageName: string | null;
  crmStatus: string | null;
  officeName: string | null;
  responsibleName: string | null;
  responsibleDepartment: string | null;
  pendingTask: string | null;
  pendingRequirements: string[];
  lastAction: {
    description: string | null;
    occurredOn: string | null;
    precision: 'INSTANT' | 'DATE';
    responsible: string | null;
    responsibleType: string | null;
  } | null;
  days: number | null;
  trafficLight: TrafficLight;
  unknownReason: string | null;
  score: { finalScore: number | null; outcome: string | null } | null;
  collection: {
    status: string | null;
    classification: string | null;
    classifiedOn: string | null;
    overdueSince: string | null;
    overdueAmount: number | null;
    currencyCode: string | null;
    paused: boolean;
    disbursedOn: string | null;
  } | null;
  sync: { source: string; status: string; observedAt: string | null } | null;
}

export interface FacetCount {
  code: string;
  count: number;
}

export interface PanelTasksPage {
  businessDate: string | null;
  total: number;
  items: PanelTask[];
  stageCounts: FacetCount[];
  agingCounts: FacetCount[];
  sources: PanelSource[];
}

export interface PanelTransition {
  taskKey: string;
  applicationId: string | null;
  prospectId: number | null;
  loanId: number | null;
  loanAccountNo: string | null;
  section: string | null;
  stage: string | null;
  type: string;
  previousStatus: string | null;
  previousStatusEvidence: string | null;
  newStatus: string | null;
  actionDescription: string | null;
  responsible: string | null;
  responsibleType: string | null;
  occurredOn: string | null;
  timestampPrecision: string | null;
  source: string | null;
  sourceReference: string | null;
}

export interface Completeness {
  source: string;
  status: string;
}

export interface PanelHistory {
  taskKey: string;
  transitions: PanelTransition[];
  complete: boolean;
  completeness: Completeness[];
}

export interface ReportScope {
  fromDate: string | null;
  toDate: string | null;
  section: PanelSection | null;
}

export interface PanelReport {
  generatedAt: string | null;
  scope: { from: string | null; to: string | null; section: string | null; officeId: number | null };
  timeZone: string;
  totalTransitions: number;
  transitions: PanelTransition[];
  complete: boolean;
  completeness: Completeness[];
}

export interface TasksQuery {
  section: PanelSection;
  q: string;
  stage: string | null;
  aging: AgingFilter | null;
  responsibleStaffId: number | null;
  sortOrder: 'ASC' | 'DESC';
  offset: number;
  limit: number;
}

export const isSection = (value: unknown): value is PanelSection => PANEL_SECTIONS.includes(value as PanelSection);
const isTrafficLight = (value: unknown): value is TrafficLight => TRAFFIC_LIGHTS.includes(value as TrafficLight);
const idOrNull = (value: unknown): number | null => (isPositiveId(value) ? value : null);
const countOrNull = (value: unknown): number | null => (isCount(value) ? value : null);
export const text = (value: unknown): string | null => stringOrNull(value)?.trim() || null;

function readSource(value: unknown): PanelSource | null {
  if (!isRecord(value) || !text(value.source) || !text(value.status)) return null;
  return {
    source: text(value.source)!,
    scope: text(value.scope),
    status: text(value.status)!,
    observedAt: normalizeTimestamp(value.observedAt),
    maxAgeSeconds: countOrNull(value.maxAgeSeconds),
    staleCount: countOrNull(value.staleCount)
  };
}

export function readSources(value: unknown): PanelSource[] {
  return Array.isArray(value)
    ? value.flatMap((source): PanelSource[] => {
        const read = readSource(source);
        return read ? [read] : [];
      })
    : [];
}

function readAging(value: unknown): AgingCounts | null {
  if (!isRecord(value)) return null;
  const counts = [
    value.none,
    value.yellow,
    value.orange,
    value.red,
    value.unknown
  ];
  if (!counts.every(isCount)) return null;
  const [
    none,
    yellow,
    orange,
    red,
    unknown
  ] = counts as number[];
  return { none, yellow, orange, red, unknown };
}

function readSectionSummary(value: unknown): SectionSummary | null {
  if (!isRecord(value) || !isSection(value.section) || typeof value.authorized !== 'boolean') return null;
  const coverage = Array.isArray(value.coverage) ? value.coverage.filter((code) => typeof code === 'string') : [];
  if (!value.authorized) {
    return {
      section: value.section,
      authorized: false,
      unavailable: false,
      population: null,
      pending: null,
      aging: null,
      overThreshold: null,
      coverage
    };
  }
  const aging = readAging(value.aging);
  if (!isCount(value.pending) || !aging) return null;
  // The aging buckets count pending tasks only, so they can never exceed the pending total.
  if (aging.none + aging.yellow + aging.orange + aging.red + aging.unknown !== value.pending) return null;
  return {
    section: value.section,
    authorized: true,
    unavailable: false,
    population: countOrNull(value.population),
    pending: value.pending,
    aging,
    overThreshold: countOrNull(value.overThreshold),
    coverage
  };
}

/** `GET /v2/financial-panel/summary`. Each section is read independently so one invalid section stays unavailable. */
export function readSummary(value: unknown): PanelSummary | null {
  if (!isRecord(value) || !Array.isArray(value.sections) || !isCount(value.inactiveThresholdDays)) return null;
  const sections = value.sections.flatMap((entry): SectionSummary[] => {
    const read = readSectionSummary(entry);
    if (read) return [read];
    // A malformed section stays unavailable, without a grant, while the other cards keep their figures.
    // An entry that names no known section cannot be placed on a card and is left out.
    return isRecord(entry) && isSection(entry.section)
      ? [
          {
            section: entry.section,
            authorized: false,
            unavailable: true,
            population: null,
            pending: null,
            aging: null,
            overThreshold: null,
            coverage: []
          }
        ]
      : [];
  });
  if (new Set(sections.map((section) => section.section)).size !== sections.length) return null;
  const target = isRecord(value.prospectTenDayTarget) ? value.prospectTenDayTarget : {};
  return {
    businessDate: normalizeLocalDate(value.businessDate),
    generatedAt: normalizeTimestamp(value.generatedAt),
    inactiveThresholdDays: value.inactiveThresholdDays,
    sections,
    prospectTenDayTarget: {
      thresholdDays: countOrNull(target.thresholdDays) ?? value.inactiveThresholdDays,
      target: countOrNull(target.target) ?? 0,
      actual: countOrNull(target.actual),
      met: typeof target.met === 'boolean' ? target.met : null
    },
    sources: readSources(value.sources)
  };
}

function readTask(value: unknown): PanelTask | null {
  if (!isRecord(value) || !text(value.taskKey) || !isSection(value.section)) return null;
  const stage = isRecord(value.stage) ? value.stage : null;
  const aging = isRecord(value.aging) ? value.aging : null;
  if (!stage || !text(stage.code) || !aging || !isTrafficLight(aging.trafficLight)) return null;
  const references = isRecord(value.references) ? value.references : {};
  const product = isRecord(value.product) ? value.product : {};
  const responsible = isRecord(value.responsible) ? value.responsible : {};
  const action = isRecord(value.lastAction) ? value.lastAction : null;
  const days = countOrNull(aging.daysSinceLastAction);
  const occurredOn = action ? normalizeTimestamp(action.occurredOn) : null;
  // Aging is authoritative only when it rests on a recorded action, NOT_APPLICABLE included (its days are still
  // shown). Never derive it from other dates.
  const trafficLight: TrafficLight =
    aging.trafficLight === 'UNKNOWN' || days === null || !occurredOn ? 'UNKNOWN' : aging.trafficLight;
  const score = isRecord(value.score) ? value.score : null;
  const finalScore = countOrNull(score?.finalScore);
  const collection = isRecord(value.collection) ? value.collection : null;
  const sync = isRecord(value.sync) && text(value.sync.source) && text(value.sync.status) ? value.sync : null;
  const productType = text(product.productType);
  return {
    taskKey: text(value.taskKey)!,
    section: value.section,
    applicationId: text(value.applicationId),
    prospectId: idOrNull(references.prospectId),
    prospectExternalRef: text(references.prospectExternalRef),
    clientId: idOrNull(references.clientId),
    loanId: idOrNull(references.loanId),
    loanAccountNo: text(references.loanAccountNo),
    customerName: text(value.customerName),
    productName: text(product.productName),
    productType,
    stageCode: text(stage.code)!,
    stageName: text(stage.displayName),
    crmStatus: text(stage.crmStatus),
    officeName: text(value.officeName),
    responsibleName: text(responsible.name),
    responsibleDepartment: text(responsible.department),
    pendingTask: isRecord(value.pendingTask) ? text(value.pendingTask.description) : null,
    pendingRequirements: Array.isArray(value.pendingRequirements)
      ? value.pendingRequirements.flatMap((item): string[] => {
          const description = isRecord(item) ? text(item.description) : null;
          return description ? [description] : [];
        })
      : [],
    lastAction: action
      ? {
          description: text(action.description),
          occurredOn,
          precision: action.timestampPrecision === 'DATE' ? 'DATE' : 'INSTANT',
          responsible: text(action.responsible),
          responsibleType: text(action.responsibleType)
        }
      : null,
    days: trafficLight === 'UNKNOWN' ? null : days,
    trafficLight,
    unknownReason: trafficLight === 'UNKNOWN' ? (text(aging.unknownReason) ?? 'NO_RECORDED_ACTION') : null,
    // Only credit tasks carry the WEB-1669/1670 parametric score; deposit and investment prospects never show one.
    score:
      productType === 'CREDIT' && score && finalScore !== null && finalScore <= 100
        ? { finalScore, outcome: text(score.outcome) }
        : null,
    collection:
      value.section === 'COLLECTIONS' && collection
        ? {
            status: text(collection.status),
            classification: text(collection.delinquencyClassification),
            classifiedOn: normalizeLocalDate(collection.classifiedOn),
            overdueSince: normalizeLocalDate(collection.overdueSince),
            overdueAmount:
              typeof collection.overdueAmount === 'number' && Number.isFinite(collection.overdueAmount)
                ? collection.overdueAmount
                : null,
            currencyCode: text(collection.currencyCode),
            paused: collection.delinquencyPaused === true,
            disbursedOn: normalizeLocalDate(collection.disbursedOn)
          }
        : null,
    sync: sync
      ? { source: text(sync.source)!, status: text(sync.status)!, observedAt: normalizeTimestamp(sync.observedAt) }
      : null
  };
}

export function readCounts(value: unknown, section?: PanelSection): FacetCount[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    isRecord(item) && text(item.code) && isCount(item.count) && (!section || item.section === section)
      ? [{ code: text(item.code)!, count: item.count }]
      : []
  );
}

/** `GET /v2/financial-panel/tasks`. The page must belong to the requested query and agree with its total. */
export function readTasksPage(
  value: unknown,
  query: Pick<TasksQuery, 'offset' | 'limit'> & { section?: PanelSection | null }
): PanelTasksPage | null {
  if (!isRecord(value) || !isCount(value.totalFilteredRecords) || !Array.isArray(value.pageItems)) return null;
  const filters = isRecord(value.filters) ? value.filters : {};
  if ((filters.section ?? null) !== (query.section ?? null) || (filters.offset ?? query.offset) !== query.offset)
    return null;
  const expected = Math.min(query.limit, Math.max(0, value.totalFilteredRecords - query.offset));
  if (value.pageItems.length !== expected) return null;
  const items = value.pageItems.map(readTask);
  if (items.some((item) => !item) || new Set(items.map((item) => item!.taskKey)).size !== items.length) return null;
  if (query.section && items.some((item) => item!.section !== query.section)) return null;
  const facets = isRecord(value.facets) ? value.facets : {};
  return {
    businessDate: normalizeLocalDate(value.businessDate),
    total: value.totalFilteredRecords,
    items: items as PanelTask[],
    stageCounts: readCounts(facets.stages, query.section ?? undefined),
    agingCounts: readCounts(facets.aging),
    sources: readSources(value.sources)
  };
}

function readTransition(value: unknown): PanelTransition | null {
  if (!isRecord(value) || !text(value.taskKey) || !text(value.type)) return null;
  return {
    taskKey: text(value.taskKey)!,
    applicationId: text(value.applicationId),
    prospectId: idOrNull(value.prospectId),
    loanId: idOrNull(value.loanId),
    loanAccountNo: text(value.loanAccountNo),
    section: text(value.section),
    stage: text(value.stage),
    type: text(value.type)!,
    previousStatus: text(value.previousStatus),
    previousStatusEvidence: text(value.previousStatusEvidence),
    newStatus: text(value.newStatus),
    actionDescription: text(value.actionDescription),
    responsible: text(value.responsible),
    responsibleType: text(value.responsibleType),
    occurredOn: normalizeTimestamp(value.occurredOn),
    timestampPrecision: text(value.timestampPrecision),
    source: text(value.source),
    sourceReference: text(value.sourceReference)
  };
}

function readCompleteness(value: unknown): Completeness[] {
  return Array.isArray(value)
    ? value.flatMap((item) =>
        isRecord(item) && text(item.source) && text(item.status)
          ? [{ source: text(item.source)!, status: text(item.status)! }]
          : []
      )
    : [];
}

/** `GET /v2/financial-panel/tasks/{taskKey}/history`, oldest first as recorded. */
export function readHistory(value: unknown, taskKey: string): PanelHistory | null {
  if (!isRecord(value) || !Array.isArray(value.transitions) || typeof value.complete !== 'boolean') return null;
  if (typeof value.taskKey !== 'string') return null;
  // A CRM Opportunity written back with a loan answers with that loan's timeline.
  if (value.taskKey !== taskKey && !(taskKey.startsWith('CRM-') && value.taskKey.startsWith('LOAN-'))) return null;
  const transitions = value.transitions.map(readTransition);
  if (transitions.some((transition) => !transition)) return null;
  return {
    taskKey: value.taskKey,
    transitions: transitions as PanelTransition[],
    complete: value.complete,
    completeness: readCompleteness(value.completeness)
  };
}

/**
 * `GET /v2/financial-panel/time-and-motion-report`. The report is complete for its scope or refused by the server,
 * so a response whose rows disagree with its own total is rejected rather than exported as a partial file.
 */
export function readReport(value: unknown, scope: ReportScope): PanelReport | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.transitions) ||
    !isCount(value.totalTransitions) ||
    value.totalTransitions !== value.transitions.length ||
    typeof value.complete !== 'boolean' ||
    !isRecord(value.scope)
  )
    return null;
  const from = normalizeLocalDate(value.scope.from);
  const to = normalizeLocalDate(value.scope.to);
  if (
    (scope.fromDate && from !== scope.fromDate) ||
    (scope.toDate && to !== scope.toDate) ||
    (value.scope.section ?? null) !== (scope.section ?? null)
  )
    return null;
  const transitions = value.transitions.map(readTransition);
  if (transitions.some((transition) => !transition)) return null;
  return {
    generatedAt: normalizeTimestamp(value.generatedAt),
    scope: { from, to, section: text(value.scope.section), officeId: idOrNull(value.scope.officeId) },
    timeZone: text(value.timeZone) ?? 'UTC',
    totalTransitions: value.totalTransitions,
    transitions: transitions as PanelTransition[],
    complete: value.complete,
    completeness: readCompleteness(value.completeness)
  };
}

/** Transition fields exported by the report, in column order. */
export const REPORT_COLUMNS = [
  'taskKey',
  'applicationId',
  'prospectId',
  'loanId',
  'loanAccountNo',
  'section',
  'stage',
  'type',
  'previousStatus',
  'previousStatusEvidence',
  'newStatus',
  'actionDescription',
  'responsible',
  'responsibleType',
  'occurredOn',
  'timestampPrecision',
  'source',
  'sourceReference'
] as const;

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // The shared sanitizer handles leading triggers; also guard triggers after leading whitespace.
  const safe = /^\s+[=+\-@|%]/.test(raw) ? `'${raw}` : sanitizeCsvValue(raw);
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Builds the CSV from the report's own rows only. Headers are the contract's field names, so the export stays
 * machine-readable in every language. The preamble names the scope and every source gap, so a reader of the file can
 * see when the server marked the report incomplete.
 */
export function reportCsv(report: PanelReport): string {
  const lines: unknown[][] = [
    [
      'generatedAt',
      report.generatedAt
    ],
    [
      'fromDate',
      report.scope.from
    ],
    [
      'toDate',
      report.scope.to
    ],
    [
      'section',
      report.scope.section ?? 'ALL_AUTHORIZED'
    ],
    [
      'timeZone',
      report.timeZone
    ],
    [
      'totalTransitions',
      report.totalTransitions
    ],
    [
      'complete',
      report.complete
    ],
    ...report.completeness.map((gap) => [
      'completeness',
      gap.source,
      gap.status
    ]),
    [],
    [...REPORT_COLUMNS],
    ...report.transitions.map((transition) => REPORT_COLUMNS.map((column) => transition[column]))
  ];
  return '\uFEFF' + lines.map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Deep links. WEB-1481 keys stay valid and resolve to their BE-01 task where one exists. */
const LEGACY_KEY =
  /^(prospect:[1-9]\d{0,17}|enrollment:[1-9]\d{0,17}:ACTIVATION|loan:[1-9]\d{0,17}:(approval|disbursement))$/;
const PANEL_KEY = /^(LOAN-[1-9]\d{0,17}|REGISTRATION-[1-9]\d{0,17}|CRM-[A-Za-z0-9][A-Za-z0-9._-]{0,63})$/;

export function validTaskKey(key: string): boolean {
  return LEGACY_KEY.test(key) || PANEL_KEY.test(key);
}

/** The panel task for a deep link, or null when the link names work the panel does not list (client activation). */
export function panelTaskKey(key: string): string | null {
  if (PANEL_KEY.test(key)) return key;
  if (!LEGACY_KEY.test(key)) return null;
  const [
    resource,
    id
  ] = key.split(':');
  return resource === 'loan' ? `LOAN-${id}` : resource === 'prospect' ? `REGISTRATION-${id}` : null;
}

/** The client of a WEB-1481 client activation link, which the panel does not list. */
export function activationClientId(key: string): number | null {
  const match = /^enrollment:([1-9]\d{0,17}):ACTIVATION$/.exec(key);
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) ? id : null;
}

export function agingClass(light: TrafficLight): string {
  return light.toLowerCase().replace('_', '-');
}

/** Segment widths for the aging bar, as percentages of the pending total. */
export function agingSegments(
  aging: AgingCounts | null,
  pending: number | null
): { light: string; count: number; width: number }[] {
  if (!aging || !pending) return [];
  return [
    { light: 'yellow', count: aging.yellow },
    { light: 'orange', count: aging.orange },
    { light: 'red', count: aging.red },
    { light: 'unknown', count: aging.unknown },
    { light: 'none', count: aging.none }
  ]
    .filter((segment) => segment.count > 0)
    .map((segment) => ({ ...segment, width: (segment.count * 100) / pending }));
}

/** Human decisions come from the verified CRM timeline only; automated KYC outcomes are not decisions. */
export function isHumanDecision(transition: PanelTransition): boolean {
  return transition.type === 'CRM_HUMAN_DECISION';
}
