/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** An entity data table check, as `GET /entityDatatableChecks` returns it. */
export interface EntityDataTableCheck {
  id: number;
  /** Table of the entity, such as `m_client`. */
  entity: string;
  entityData?: { id: string; code: string; value: string };
  /** Step of the entity at which the data table has to be filled in. */
  status: { id: number; code: string; value: string };
  datatableName: string;
  systemDefined: boolean;
  /** Only the checks of loans and savings accounts are for a product. */
  productId?: number;
  productName?: string;
}

/** Translation keys of the entities, by their table. */
const ENTITY_LABELS: Record<string, string> = {
  m_client: 'labels.inputs.Client',
  m_group: 'labels.inputs.Group',
  m_loan: 'labels.inputs.Loan',
  m_product_loan: 'labels.inputs.Loan Product',
  m_savings_account: 'labels.inputs.Savings Account',
  m_wc_loan: 'labels.catalogs.Working Capital Loan'
};

/** Translation keys of the statuses, by their ID. */
const STATUS_LABELS: Record<number, string> = {
  100: 'labels.permissions.actions.CREATE',
  200: 'labels.permissions.actions.APPROVE',
  300: 'labels.permissions.actions.ACTIVATE',
  400: 'labels.inputs.Withdrawn',
  500: 'labels.inputs.Rejected',
  600: 'labels.permissions.actions.CLOSE',
  601: 'labels.permissions.actions.WRITEOFF',
  800: 'labels.permissions.actions.DISBURSE'
};

/** Translation key of the entity of a check, or the name the server gives it when it is not a known one. */
export function entityKey(check: EntityDataTableCheck): string {
  return ENTITY_LABELS[check.entity] ?? check.entityData?.value ?? check.entity;
}

/** Translation key of the status of a check, or the name the server gives it when it is not a known one. */
export function statusKey(check: EntityDataTableCheck): string {
  return STATUS_LABELS[check.status.id] ?? check.status.value;
}

/** Translation key of who created a check. */
export function originKey(check: EntityDataTableCheck): string {
  return check.systemDefined ? 'labels.inputs.System Defined' : 'labels.inputs.Custom';
}
