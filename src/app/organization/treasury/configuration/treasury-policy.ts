/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { isEmpty, isEqual, omit, sortBy } from 'lodash';

import { compareMoney, validMoney } from 'app/products/saving-products/product-editor/product-policy.model';
import {
  AuthorizationRules,
  ConfigurationVersion,
  DAILY_AMOUNTS,
  DAILY_COUNTS,
  DailyLimit,
  LIMIT_AMOUNTS,
  LIMIT_COUNTS,
  LimitedClassification,
  PolicyEdit,
  ServiceLimits,
  TreasuryConfiguration
} from './treasury-policy.models';

/** The newest approved version is in force; a proposal never is. */
export function activeVersion(versions: ConfigurationVersion[]): ConfigurationVersion | null {
  return versions
    .filter(({ status }) => status === 'APPROVED')
    .reduce<ConfigurationVersion | null>((newest, v) => (!newest || v.version > newest.version ? v : newest), null);
}

/** The server accepts one undecided proposal at a time. */
export function pendingVersion(versions: ConfigurationVersion[]): ConfigurationVersion | null {
  return versions.find(({ status }) => status === 'PENDING_APPROVAL') ?? null;
}

/** What was in force when a version was proposed, which is what its changes are compared with. */
export function previousVersion(
  versions: ConfigurationVersion[],
  { version }: ConfigurationVersion
): ConfigurationVersion | null {
  return activeVersion(versions.filter((other) => other.version < version));
}

/**
 * Whether the configuration can be sent back as a whole. The server withholds references as null
 * from users who do not manage them, and a proposal built from that copy would erase them.
 */
export function isComplete({ hostToHost, stp, services, accounts, authorization }: TreasuryConfiguration): boolean {
  const withheld = (hostToHost?.enabled && [
        'transportProfileReference',
        'encryptionKeyReference',
        'signingKeyReference',
        'certificateReference'
      ].some((reference) => hostToHost[reference] == null)) || (stp?.enabled && stp.profileReference == null);
  return !withheld && !!hostToHost && !!stp && !!services && !!accounts && !!authorization;
}

/** The complete replacement: a copy of the configuration in which only the edited policy differs. */
export function withPolicy(configuration: TreasuryConfiguration, edit: PolicyEdit): TreasuryConfiguration {
  return {
    ...configuration,
    services: configuration.services.map((service, index) => ({
      ...service,
      limits: { ...service.limits, ...edit.limits[index] }
    })),
    dailyLimits: edit.dailyLimits.map((limit) => ({
      ...configuration.dailyLimits.find((existing) => sameDailyLimit(existing, limit)),
      ...limit
    })),
    authorization: { ...configuration.authorization, ...edit.authorization }
  };
}

export function serviceCurrency(configuration: TreasuryConfiguration, accountReference: string): string | null {
  return configuration.accounts.find(({ reference }) => reference === accountReference)?.currencyCode ?? null;
}

export type PolicyField =
  | (typeof LIMIT_AMOUNTS)[number]
  | (typeof LIMIT_COUNTS)[number]
  | (typeof DAILY_AMOUNTS)[number]
  | (typeof DAILY_COUNTS)[number]
  | 'policyReference'
  | 'limitExceeded';

/** One value that differs. Null means that the value is not stated on that side. */
export interface PolicyChange {
  field: PolicyField;
  kind: 'amount' | 'count' | 'text' | 'rule';
  previous: string | null;
  proposed: string | null;
}

/** The changes of one service, of one daily limit or of the authorization rules. */
export interface PolicyChangeGroup {
  scope: 'service' | 'daily' | 'authorization';
  serviceCode: string | null;
  currencyCode: string | null;
  /** Null for a daily limit of all groups together. */
  classification: LimitedClassification | null;
  /** Whether the service or daily limit itself is new or gone. */
  presence: 'changed' | 'added' | 'removed';
  changes: PolicyChange[];
}

export interface PolicyDifferences {
  groups: PolicyChangeGroup[];
  /**
   * Sections with changes beyond limits and authorization rules, by name only. Whoever signs a
   * proposal must know that it changes more than this screen shows.
   */
  otherSections: string[];
}

/** Everything a proposal changes with respect to the version it replaces. */
export function policyDifferences(
  previous: TreasuryConfiguration | null,
  proposed: TreasuryConfiguration
): PolicyDifferences {
  return {
    groups: [
      ...serviceDifferences(previous, proposed),
      ...dailyDifferences(previous?.dailyLimits ?? [], proposed.dailyLimits),
      ...authorizationDifferences(previous?.authorization ?? null, proposed.authorization)
    ],
    otherSections: previous ? otherDifferences(previous, proposed) : []
  };
}

function serviceDifferences(
  previous: TreasuryConfiguration | null,
  proposed: TreasuryConfiguration
): PolicyChangeGroup[] {
  const before = previous?.services ?? [];
  const removed = before.filter(({ code }) => !proposed.services.some((service) => service.code === code));
  return [
    ...proposed.services.map((service) => ({
      service,
      owner: proposed,
      from: before.find(({ code }) => code === service.code)?.limits,
      to: service.limits
    })),
    ...removed.map((service) => ({
      service,
      owner: previous,
      from: service.limits,
      to: undefined as ServiceLimits | undefined
    }))
  ]
    .map(({ service, owner, from, to }) => ({
      scope: 'service' as const,
      serviceCode: service.code,
      currencyCode: serviceCurrency(owner, service.accountReference),
      classification: service.classification,
      presence: presence(from, to),
      changes: [
        ...compare(LIMIT_AMOUNTS, 'amount', from ?? {}, to ?? {}),
        ...compare(LIMIT_COUNTS, 'count', from ?? {}, to ?? {})
      ]
    }))
    .filter(isDifferent);
}

function dailyDifferences(previous: DailyLimit[], proposed: DailyLimit[]): PolicyChangeGroup[] {
  const removed = previous.filter((limit) => !proposed.some((other) => sameDailyLimit(limit, other)));
  return [
    ...proposed.map((to) => ({ from: previous.find((limit) => sameDailyLimit(limit, to)), to })),
    ...removed.map((from) => ({ from, to: undefined as DailyLimit | undefined }))
  ]
    .map(({ from, to }) => ({
      scope: 'daily' as const,
      serviceCode: null as string | null,
      currencyCode: (to ?? from).currencyCode,
      classification: (to ?? from).classification ?? null,
      presence: presence(from, to),
      changes: [
        ...compare(DAILY_AMOUNTS, 'amount', from ?? {}, to ?? {}),
        ...compare(DAILY_COUNTS, 'count', from ?? {}, to ?? {})
      ]
    }))
    .filter(isDifferent);
}

function authorizationDifferences(
  previous: AuthorizationRules | null,
  proposed: AuthorizationRules | null
): PolicyChangeGroup[] {
  return [
    {
      scope: 'authorization' as const,
      serviceCode: null as string | null,
      currencyCode: null as string | null,
      classification: null as LimitedClassification | null,
      presence: 'changed' as const,
      changes: [
        ...compare(['policyReference'] as const, 'text', previous ?? {}, proposed ?? {}),
        ...compare(['limitExceeded'] as const, 'rule', previous ?? {}, proposed ?? {})
      ]
    }
  ].filter(isDifferent);
}

/** Compares what is left of both configurations once every value shown above is taken out. */
function otherDifferences(previous: TreasuryConfiguration, proposed: TreasuryConfiguration): string[] {
  const rest = (configuration: TreasuryConfiguration): Record<string, unknown> => ({
    ...configuration,
    services: configuration.services.map((service) => ({
      ...service,
      limits: omit(service.limits, LIMIT_AMOUNTS, LIMIT_COUNTS)
    })),
    dailyLimits: sortBy(
      configuration.dailyLimits.flatMap(({ currencyCode, classification, ...limit }) => {
        const residual = omit(limit, DAILY_AMOUNTS, DAILY_COUNTS);
        return isEmpty(residual) ? [] : [{ currencyCode, classification: classification ?? null, residual }];
      }),
      [
        'currencyCode',
        'classification'
      ]
    ),
    authorization: omit(configuration.authorization, 'policyReference', 'limitExceeded')
  });
  const before = rest(previous);
  const after = rest(proposed);
  return [
    ...new Set([
      ...Object.keys(before),
      ...Object.keys(after)
    ])
  ].filter((section) => !isEqual(before[section] ?? null, after[section] ?? null));
}

export function sameDailyLimit(a: DailyLimit, b: DailyLimit): boolean {
  return a.currencyCode === b.currencyCode && (a.classification ?? null) === (b.classification ?? null);
}

function presence(from: unknown, to: unknown): PolicyChangeGroup['presence'] {
  return !from ? 'added' : !to ? 'removed' : 'changed';
}

function isDifferent({ presence: state, changes }: PolicyChangeGroup): boolean {
  return state !== 'changed' || changes.length > 0;
}

function compare<F extends PolicyField>(
  fields: readonly F[],
  kind: PolicyChange['kind'],
  from: { [field in F]?: string | number | null },
  to: { [field in F]?: string | number | null }
): PolicyChange[] {
  return fields
    .map((field) => ({ field, kind, previous: text(from[field]), proposed: text(to[field]) }))
    .filter(({ previous, proposed }) => !sameValue(kind, previous, proposed));
}

function text(value: string | number | null | undefined): string | null {
  return value == null ? null : String(value);
}

/** 1500.5 and 1500.50 are the same amount. */
function sameValue(kind: PolicyChange['kind'], a: string | null, b: string | null): boolean {
  if (a === null || b === null || kind === 'text' || kind === 'rule') return a === b;
  return compareMoney(a, b) === 0;
}

/** Why a value cannot be proposed. The server checks the same rules again. */
export type PolicyError =
  | 'required'
  | 'amount'
  | 'precision'
  | 'count'
  | 'aboveBatchMaximum'
  | 'aboveMaximum'
  | 'aboveBatchCeiling'
  | 'belowMaximum'
  | 'ceilingRequired';

export type FieldErrors<T> = Partial<Record<keyof T, PolicyError>>;

/** Fraction digits that the server stores at most. */
const MAXIMUM_SCALE = 6;
const MAXIMUM_COUNT = 999_999_999;

function amountError(value: string | null, digits: number | null): PolicyError | null {
  if (!value) return 'required';
  // Checked first, because the shared rule does not count trailing zeros and the server does.
  if ((value.split('.')[1]?.length ?? 0) > MAXIMUM_SCALE) return 'precision';
  if (!validMoney(value, MAXIMUM_SCALE) || compareMoney(value, '0') <= 0) return 'amount';
  return digits !== null && !validMoney(value, digits) ? 'precision' : null;
}

function countError(value: number | null): PolicyError | null {
  if (value === null) return 'required';
  return Number.isInteger(value) && value > 0 && value <= MAXIMUM_COUNT ? null : 'count';
}

/** A ceiling may only be left out where exceptions are prohibited, because the maximum is then final. */
function ceilingError<V>(
  value: V | null,
  exceptionsAllowed: boolean,
  own: (value: V | null) => PolicyError | null,
  belowMaximum: () => boolean
): PolicyError | null {
  if (value === null || value === '') return exceptionsAllowed ? 'ceilingRequired' : null;
  return own(value) ?? (belowMaximum() ? 'belowMaximum' : null);
}

function clean<T>(errors: Record<string, PolicyError | null>): FieldErrors<T> {
  return Object.fromEntries(
    Object.entries(errors).filter(
      ([
        ,
        error
      ]) => error !== null
    )
  ) as FieldErrors<T>;
}

/** Whether a value exceeds another; only answered for two well-formed amounts. */
function exceeds(a: string | null, b: string | null): boolean {
  return (
    a !== null && b !== null && validMoney(a, MAXIMUM_SCALE) && validMoney(b, MAXIMUM_SCALE) && compareMoney(a, b) > 0
  );
}

/**
 * @param digits Decimal places of the currency, or null when this user cannot read it
 */
export function serviceLimitErrors(
  limits: ServiceLimits,
  exceptionsAllowed: boolean,
  digits: number | null
): FieldErrors<ServiceLimits> {
  const amount = (value: string | null) => amountError(value, digits);
  return clean<ServiceLimits>({
    maximumTransactionAmount:
      amount(limits.maximumTransactionAmount) ??
      (exceeds(limits.maximumTransactionAmount, limits.maximumBatchAmount) ? 'aboveBatchMaximum' : null),
    maximumBatchAmount: amount(limits.maximumBatchAmount),
    warningBatchAmount:
      amount(limits.warningBatchAmount) ??
      (exceeds(limits.warningBatchAmount, limits.maximumBatchAmount) ? 'aboveBatchMaximum' : null),
    maximumBatchItems: countError(limits.maximumBatchItems),
    ceilingTransactionAmount:
      ceilingError(limits.ceilingTransactionAmount, exceptionsAllowed, amount, () =>
        exceeds(limits.maximumTransactionAmount, limits.ceilingTransactionAmount)
      ) ?? (exceeds(limits.ceilingTransactionAmount, limits.ceilingBatchAmount) ? 'aboveBatchCeiling' : null),
    ceilingBatchAmount: ceilingError(limits.ceilingBatchAmount, exceptionsAllowed, amount, () =>
      exceeds(limits.maximumBatchAmount, limits.ceilingBatchAmount)
    ),
    ceilingBatchItems: ceilingError(
      limits.ceilingBatchItems,
      exceptionsAllowed,
      countError,
      () => limits.maximumBatchItems !== null && limits.ceilingBatchItems < limits.maximumBatchItems
    )
  });
}

export function dailyLimitErrors(
  limit: DailyLimit,
  exceptionsAllowed: boolean,
  digits: number | null
): FieldErrors<DailyLimit> {
  const amount = (value: string | null) => amountError(value, digits);
  return clean<DailyLimit>({
    currencyCode: limit.currencyCode ? null : 'required',
    warningAmount:
      amount(limit.warningAmount) ?? (exceeds(limit.warningAmount, limit.maximumAmount) ? 'aboveMaximum' : null),
    maximumAmount: amount(limit.maximumAmount),
    maximumOperations: countError(limit.maximumOperations),
    ceilingAmount: ceilingError(limit.ceilingAmount, exceptionsAllowed, amount, () =>
      exceeds(limit.maximumAmount, limit.ceilingAmount)
    ),
    ceilingOperations: ceilingError(
      limit.ceilingOperations,
      exceptionsAllowed,
      countError,
      () => limit.maximumOperations !== null && limit.ceilingOperations < limit.maximumOperations
    )
  });
}

/** Two limits for the same group and currency would contradict each other. */
export function hasDuplicateDailyLimit(limits: DailyLimit[]): boolean {
  return limits.some((limit, index) => limits.slice(index + 1).some((other) => sameDailyLimit(limit, other)));
}

/** Currencies that services pay in without a daily limit for all groups together. */
export function currenciesWithoutDailyLimit(configuration: TreasuryConfiguration, limits: DailyLimit[]): string[] {
  const paid = configuration.services
    .map(({ accountReference }) => serviceCurrency(configuration, accountReference))
    .filter((currency): currency is string => currency !== null);
  return [...new Set(paid)].filter(
    (currency) => !limits.some((limit) => limit.currencyCode === currency && !limit.classification)
  );
}

/** The change is recorded when the server holds exactly the submitted configuration. */
export function isSameConfiguration(a: TreasuryConfiguration, b: TreasuryConfiguration): boolean {
  const { groups, otherSections } = policyDifferences(a, b);
  return !groups.length && !otherSections.length;
}

/** The server's format of a policy reference. */
export const POLICY_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
