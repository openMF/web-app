/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { PermissionData } from '../permission-tree/permission-tree-page';

/** A role, as `GET /roles` returns it. */
export interface Role {
  id: number;
  name: string;
  description?: string;
  disabled?: boolean;
}

/** Which roles are shown, by status. */
export type RoleStatusFilter = 'ALL' | 'ENABLED' | 'DISABLED';

export const ROLE_STATUS_LABELS: Record<RoleStatusFilter, string> = {
  ALL: 'labels.buttons.All',
  ENABLED: 'labels.inputs.Enabled',
  DISABLED: 'labels.inputs.Disabled'
};

/** Name of the role that has every permission and can't be changed. */
const SUPER_USER_ROLE = 'Super user';

/** Description that Fineract gives the Super user role. */
const SUPER_USER_DESCRIPTION = 'This role provides all application permissions';

/** Permissions of a group, such as Portfolio, that a role has. */
export interface GrantedGroup {
  grouping: string;
  granted: number;
  total: number;
}

/** What a role can do. */
export interface GrantedPermissions {
  granted: number;
  total: number;
  /** Whether the role can do everything, whatever else is granted. */
  allFunctions: boolean;
  /** Groups with a granted permission, the ones with the most first. */
  groups: GrantedGroup[];
}

/** Status of a role. */
export function roleStatus(role: Role): Exclude<RoleStatusFilter, 'ALL'> {
  return role.disabled ? 'DISABLED' : 'ENABLED';
}

/** Whether a role is the Super user, which can't be changed. */
export function isSuperUser(role: Role): boolean {
  return role.name === SUPER_USER_ROLE;
}

/**
 * Translation key of the description of a role.
 * @returns Nothing when the description was written by a user, and is shown as it is.
 */
export function descriptionKey(role: Role): string | null {
  const description = (role.description ?? '').trim().replace(/\.$/, '');
  return description === SUPER_USER_DESCRIPTION ? `labels.inputs.${SUPER_USER_DESCRIPTION}` : null;
}

/**
 * Counts the permissions a role has, in total and in each group.
 * @param permissions Every permission, granted or not.
 */
export function grantedPermissions(permissions: PermissionData[]): GrantedPermissions {
  const groups = new Map<string, GrantedGroup>();
  permissions.forEach(({ grouping, selected }) => {
    const group = groups.get(grouping) ?? { grouping, granted: 0, total: 0 };
    group.total++;
    group.granted += selected ? 1 : 0;
    groups.set(grouping, group);
  });
  return {
    granted: permissions.filter((permission) => permission.selected).length,
    total: permissions.length,
    allFunctions: permissions.some((permission) => permission.selected && permission.code === 'ALL_FUNCTIONS'),
    groups: [...groups.values()]
      .filter((group) => group.granted > 0)
      .sort((a, b) => b.granted - a.granted || a.grouping.localeCompare(b.grouping))
  };
}
