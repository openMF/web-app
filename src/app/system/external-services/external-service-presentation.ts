/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ExternalServiceConfiguration, ExternalServiceSetting } from './external-services.config';

/** A property of `GET /externalservice/{name}`. Fineract leaves out the value when it is not set. */
export interface ExternalServiceProperty {
  name: string;
  value?: string | null;
}

/** How much of a service is set up. It does not tell whether the service can be reached. */
export type SetupStatus = 'COMPLETE' | 'INCOMPLETE' | 'NOT_CONFIGURED';

/** Which services are shown, by status. */
export type StatusFilter = 'ALL' | SetupStatus;

export const STATUS_LABELS: Record<StatusFilter, string> = {
  ALL: 'labels.buttons.All',
  COMPLETE: 'labels.inputs.COMPLETE',
  INCOMPLETE: 'labels.inputs.INCOMPLETE',
  NOT_CONFIGURED: 'labels.text.Not configured'
};

export const STATUS_ICONS: Record<SetupStatus, string> = {
  COMPLETE: 'check-circle',
  INCOMPLETE: 'exclamation-triangle',
  NOT_CONFIGURED: 'minus-circle'
};

/** Shown instead of a key or password. The length is fixed, so it does not give the real one away. */
export const HIDDEN_VALUE = '••••••••';

/** A setting with the value to show. */
export interface SettingRow extends ExternalServiceSetting {
  isSet: boolean;
  /** Text to show, or a translation key when `translate` is set. */
  value: string;
  translate: boolean;
}

/** What the page shows about the settings of a service. */
export interface ServiceSetup {
  status: SetupStatus;
  rows: SettingRow[];
  setCount: number;
  /** Where the service connects to, or an empty string when that is not set. */
  address: string;
}

function toRow(setting: ExternalServiceSetting, value: string): SettingRow {
  const row: SettingRow = { ...setting, isSet: value !== '', value, translate: false };
  if (!row.isSet) {
    return { ...row, value: 'labels.text.Not set', translate: true };
  }
  if (setting.secret) {
    return { ...row, value: HIDDEN_VALUE };
  }
  if (setting.boolean) {
    const label = value.toLowerCase() === 'true' ? 'labels.buttons.Yes' : 'labels.buttons.No';
    return { ...row, value: label, translate: true };
  }
  return row;
}

/**
 * Describes how a service is set up. Properties are matched by name, because Fineract does not
 * promise their order.
 * @param service The service.
 * @param properties Its properties, as Fineract returns them.
 */
export function describeSetup(
  service: ExternalServiceConfiguration,
  properties: ExternalServiceProperty[] | null | undefined
): ServiceSetup {
  const values = new Map(
    (properties ?? []).map(({ name, value }) => [
      name,
      String(value ?? '').trim()
    ])
  );
  const rows = service.settings.map((setting) => toRow(setting, values.get(setting.name) ?? ''));
  const setCount = rows.filter((row) => row.isSet).length;

  let status: SetupStatus = 'INCOMPLETE';
  if (setCount === 0) {
    status = 'NOT_CONFIGURED';
  } else if (setCount === rows.length) {
    status = 'COMPLETE';
  }

  return {
    status,
    rows,
    setCount,
    address: service.addressSettings
      .map((name) => values.get(name) ?? '')
      .filter((value) => value !== '')
      .join(':')
  };
}
