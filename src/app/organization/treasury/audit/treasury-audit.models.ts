/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TreasuryUser } from '../treasury.models';

export const AUDIT_FILTERS = [
  'fromDate',
  'toDate',
  'actorId',
  'eventType',
  'dimension',
  'resource',
  'resourceId',
  'reference'
] as const;

export type AuditQuery = Partial<Record<(typeof AUDIT_FILTERS)[number], string>>;

export interface AuditOptions {
  eventTypes: string[];
  dimensions: string[];
  resources: string[];
  /** Everybody who left an event in the period. */
  actors: TreasuryUser[];
  maximumDays: number;
}

/** One event as it was recorded. Nothing can change or delete it. */
export interface AuditEntry {
  /** Unique among all sources, such as `AUDIT-57`. */
  id: string;
  source: string;
  eventType: string;
  dimension: string | null;
  resource: string;
  resourceId: number;
  reference: string | null;
  /** Transaction or batch it is about, when that is not the resource itself. */
  correlationReference: string | null;
  officeId: number | null;
  previousStatus: string | null;
  newStatus: string | null;
  actor: TreasuryUser | null;
  clientIp: string | null;
  businessDate: string | null;
  recordedAt: string;
  reason: string | null;
  contentHash: string | null;
  details: unknown;
  /** The reference and the details were withheld, because this user may not read clients. */
  masked: boolean;
}
