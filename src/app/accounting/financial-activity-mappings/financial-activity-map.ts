/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A financial activity of Fineract, and the type of GL account it needs. */
export interface FinancialActivity {
  id: number;
  name: string;
  mappedGLAccountType: string;
}

/** A GL account. The mappings only have its ID, name and code; the template has the rest. */
export interface MappedGLAccount {
  id: number;
  name: string;
  glCode: string;
  description?: string;
  manualEntriesAllowed?: boolean;
}

/** A financial activity with the GL account it is mapped to. */
export interface FinancialActivityMapping {
  id: number;
  financialActivityData: FinancialActivity;
  glAccountData: MappedGLAccount;
}

export interface FinancialActivityTemplate {
  financialActivityOptions?: FinancialActivity[];
  glAccountOptions?: Record<string, MappedGLAccount[]>;
}

/** An activity on the map. It has no mapping ID when it is not mapped yet. */
export interface MapActivity {
  activity: FinancialActivity;
  mappingId: number | null;
}

/** The activities that lead to the same GL account, or one activity without an account. */
export interface MapGroup {
  key: string;
  account: MappedGLAccount | null;
  activities: MapActivity[];
}

/** The groups of one type of GL account. */
export interface MapSection {
  type: string;
  groups: MapGroup[];
}

export type MappingFilter = 'ALL' | 'MAPPED' | 'UNMAPPED';

/** Height of an activity with the space around it, and width of the lines, in pixels. The styles use both. */
export const ROW_HEIGHT = 72;
export const LINK_WIDTH = 96;

/** Order of the account types, as on a balance sheet. Any other type comes after them. */
const ACCOUNT_TYPES = [
  'ASSET',
  'LIABILITY',
  'EQUITY'
];

const typeRank = (type: string): number => {
  const index = ACCOUNT_TYPES.indexOf(type);
  return index < 0 ? ACCOUNT_TYPES.length : index;
};

/**
 * Lists every financial activity by account type, with the activities of the same GL account together.
 * @param mappings Activities that are mapped.
 * @param template All the activities, and the GL accounts they can be mapped to.
 */
export function toSections(mappings: FinancialActivityMapping[], template: FinancialActivityTemplate): MapSection[] {
  const accounts = new Map(
    Object.values(template.glAccountOptions ?? {})
      .flat()
      .map((account) => [
        account.id,
        account
      ])
  );
  const mappingOf = new Map(
    mappings.map((mapping) => [
      mapping.financialActivityData.id,
      mapping
    ])
  );
  const activities = new Map(
    [
      ...mappings.map((mapping) => mapping.financialActivityData),
      ...(template.financialActivityOptions ?? [])
    ].map((activity) => [
      activity.id,
      activity
    ])
  );

  const sections = new Map<string, Map<string, MapGroup>>();
  [...activities.values()]
    .sort((a, b) => typeRank(a.mappedGLAccountType) - typeRank(b.mappedGLAccountType) || a.id - b.id)
    .forEach((activity) => {
      const mapping = mappingOf.get(activity.id);
      const account = mapping ? { ...accounts.get(mapping.glAccountData.id), ...mapping.glAccountData } : null;
      const key = account ? `account-${account.id}` : `activity-${activity.id}`;
      const groups = sections.get(activity.mappedGLAccountType) ?? new Map<string, MapGroup>();
      const group = groups.get(key) ?? { key, account, activities: [] };
      group.activities.push({ activity, mappingId: mapping?.id ?? null });
      groups.set(key, group);
      sections.set(activity.mappedGLAccountType, groups);
    });

  return [...sections].map(
    ([
      type,
      groups
    ]) => ({ type, groups: [...groups.values()] })
  );
}

/** Keeps the groups that match the filter, without the sections that this leaves empty. */
export function filterSections(sections: MapSection[], filter: MappingFilter): MapSection[] {
  if (filter === 'ALL') {
    return sections;
  }
  return sections
    .map((section) => ({
      ...section,
      groups: section.groups.filter((group) => (group.account !== null) === (filter === 'MAPPED'))
    }))
    .filter((section) => section.groups.length > 0);
}

/**
 * SVG path from an activity to the GL account of its group, which is at the middle of the group.
 * @param index Position of the activity in the group.
 * @param count Number of activities in the group.
 */
export function linkPath(index: number, count: number): string {
  const from = (index + 0.5) * ROW_HEIGHT;
  const to = (count * ROW_HEIGHT) / 2;
  const middle = LINK_WIDTH / 2;
  return `M 0 ${from} C ${middle} ${from} ${middle} ${to} ${LINK_WIDTH} ${to}`;
}
