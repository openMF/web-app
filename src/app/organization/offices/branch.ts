/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Values persisted by the plugin. Keep historical free-text reasons intact. */
export const branchReasons = [
  'Seasonal closure',
  'Maintenance',
  'Relocation',
  'Other'
];
export function reasonLabel(reason?: string | null): string {
  return reason && branchReasons.includes(reason) ? 'branch.' + reason : (reason ?? '');
}

export interface Profile {
  etag?: string;
  officeId: number;
  officeType: 'FIXED' | 'MOBILE';
  status: 'ACTIVE' | 'DISABLED';
  statusReason?: string;
  statusNote?: string;
  plannedReenableOn?: string;
}
export interface StatusChange {
  id: number;
  fromStatus: string;
  toStatus: string;
  reason: string;
  note: string;
  changedBy: string;
  changedOn: string;
}
export interface Stop {
  id?: number;
  stopName: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  weekday: string;
  arrivalTime: string;
  departureTime: string;
  active: boolean;
}
export function branchError(err: any): string {
  return err?.status === 404 && err.error?.error === 'Not Found'
    ? 'branch.unavailable'
    : err?.error?.errors
        ?.map((e: any) => e.defaultUserMessage)
        .filter(Boolean)
        .join(' ') ||
        err?.error?.defaultUserMessage ||
        'branch.error';
}
