/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** The kind of record on each side of a mapping. */
export type AccessHolder = 'office' | 'role';

/** How a type of mapping is shown. Labels are translation keys. */
export interface RelationSetup {
  holder: AccessHolder;
  holderIcon: string;
  holderLabel: string;
  holdersLabel: string;
  target: 'loanProduct' | 'savingsProduct' | 'charge';
  targetIcon: string;
  targetsLabel: string;
}

/** A type of mapping that Fineract supports, such as offices to loan products. */
export interface AccessRelation extends RelationSetup {
  id: number;
  code: string;
}

/** A saved mapping, as Fineract returns it. */
export interface EntityMapping {
  mapId: number;
  fromId: number;
  toId: number;
  fromEntity?: string;
  toEntity?: string;
  startDate?: number[] | string;
  endDate?: number[] | string;
}

/** An office or a role. */
export interface AccessRow {
  id: number;
  name: string;
  /** Depth in the office tree. */
  level: number;
  /** The offices above this one, nearest first. */
  ancestors: number[];
  hasChildren: boolean;
}

/** A product or a charge. */
export interface AccessColumn {
  id: number;
  name: string;
}

/**
 * What a cell shows.
 * - `linked`: there is a mapping between the two.
 * - `inherited`: an office above has the mapping, and access passes down to its sub-offices.
 * - `open`: nothing is mapped to the product or charge, so every office can use it.
 * - `none`: there is no mapping, and none is inherited.
 */
export type AccessState = 'linked' | 'inherited' | 'open' | 'none';

export type AccessChange = 'add' | 'remove';

/** A change to one cell that is not saved yet. */
export interface PendingChange {
  fromId: number;
  toId: number;
  type: AccessChange;
}

/** The changes that are not saved yet, by the key of their cell. */
export type PendingChanges = ReadonlyMap<string, PendingChange>;

/** The cell, row or column that the details panel describes. */
export interface AccessSelection {
  row?: AccessRow;
  column?: AccessColumn;
}

/** The ID Fineract uses for a mapping to all the products or charges. */
export const ALL_TARGETS_ID = 0;

const OFFICE = {
  holder: 'office',
  holderIcon: 'building',
  holderLabel: 'labels.inputs.Office',
  holdersLabel: 'labels.heading.Offices'
} as const;

const ROLE = {
  holder: 'role',
  holderIcon: 'user-shield',
  holderLabel: 'labels.inputs.Role',
  holdersLabel: 'labels.inputs.Roles'
} as const;

const LOAN_PRODUCT = {
  target: 'loanProduct',
  targetIcon: 'money-bill-alt',
  targetsLabel: 'labels.heading.Loan Products'
} as const;

const SAVINGS_PRODUCT = {
  target: 'savingsProduct',
  targetIcon: 'piggy-bank',
  targetsLabel: 'labels.heading.Savings Products'
} as const;

const CHARGE = {
  target: 'charge',
  targetIcon: 'tags',
  targetsLabel: 'labels.heading.Charges'
} as const;

/** The types of mapping by their Fineract code. */
const RELATIONS: Record<string, RelationSetup> = {
  office_access_to_loan_products: { ...OFFICE, ...LOAN_PRODUCT },
  office_access_to_savings_products: { ...OFFICE, ...SAVINGS_PRODUCT },
  'office_access_to_fees/charges': { ...OFFICE, ...CHARGE },
  role_access_to_loan_products: { ...ROLE, ...LOAN_PRODUCT },
  role_access_to_savings_products: { ...ROLE, ...SAVINGS_PRODUCT }
};

/** Reads the types of mapping from Fineract, without the ones this page does not know. */
export function toRelations(types: { id: number; mappingTypes: string }[] | null | undefined): AccessRelation[] {
  return (types ?? [])
    .filter((type) => RELATIONS[type.mappingTypes])
    .map((type) => ({ id: type.id, code: type.mappingTypes, ...RELATIONS[type.mappingTypes] }));
}

/** The key of the cell of an office or role and a product or charge. */
export function cellKey(fromId: number, toId: number): string {
  return `${fromId}:${toId}`;
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

/** Orders the offices as a tree, with the sub-offices of each office below it. */
export function toOfficeRows(offices: { id: number; name: string; parentId?: number }[]): AccessRow[] {
  const ids = new Set(offices.map((office) => office.id));
  const children = new Map<number | undefined, typeof offices>();
  offices.forEach((office) => {
    // The parent is not in the list when the user belongs to a branch.
    const parentId = ids.has(office.parentId) && office.parentId !== office.id ? office.parentId : undefined;
    children.set(parentId, [
      ...(children.get(parentId) ?? []),
      office
    ]);
  });

  const rows: AccessRow[] = [];
  const addChildren = (parentId: number | undefined, ancestors: number[]) => {
    [...(children.get(parentId) ?? [])].sort(byName).forEach((office) => {
      rows.push({
        id: office.id,
        name: office.name,
        level: ancestors.length,
        ancestors,
        hasChildren: children.has(office.id)
      });
      addChildren(office.id, [
        office.id,
        ...ancestors
      ]);
    });
  };
  addChildren(undefined, []);
  return rows;
}

/** Lists the roles by name. */
export function toRoleRows(roles: { id: number; name: string }[]): AccessRow[] {
  return [...roles]
    .sort(byName)
    .map((role): AccessRow => ({ id: role.id, name: role.name, level: 0, ancestors: [], hasChildren: false }));
}

/**
 * Lists the products or charges, with the mapped ones first.
 *
 * A mapped product can be missing from the product list, because Fineract only lists the products the user
 * can see. It is added from its mapping, so no mapping is hidden.
 * @param allLabel The name of the column for mappings to all the products or charges.
 */
export function toColumns(
  targets: { id: number; name: string }[],
  mappings: EntityMapping[],
  allLabel: string
): AccessColumn[] {
  const mapped = new Set(mappings.map((mapping) => mapping.toId));
  const columns = new Map(
    targets.map((target) => [
      target.id,
      { id: target.id, name: target.name }
    ])
  );
  mappings.forEach(({ toId, toEntity }) => {
    if (!columns.has(toId)) {
      columns.set(toId, { id: toId, name: toId === ALL_TARGETS_ID ? allLabel : toEntity || `#${toId}` });
    }
  });
  return [...columns.values()].sort((a, b) => Number(mapped.has(b.id)) - Number(mapped.has(a.id)) || byName(a, b));
}

/** Keeps the rows whose name has every word of the search, and the offices above them. */
export function filterRows(rows: AccessRow[], search: string): AccessRow[] {
  const matches = rows.filter((row) => matchesSearch(row.name, search));
  if (matches.length === rows.length) {
    return rows;
  }
  const kept = new Set(
    matches.flatMap((row) => [
      row.id,
      ...row.ancestors
    ])
  );
  return rows.filter((row) => kept.has(row.id));
}

export function matchesSearch(name: string, search: string): boolean {
  const text = name.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/**
 * Who can use what, with the unsaved changes applied.
 *
 * For offices this follows the rule Fineract applies while `office-specific-products-enabled` is on: a product
 * or charge without mappings can be used by every office, and one with mappings only by the mapped offices and
 * the offices below them. Fineract does not look at the start and end dates here.
 */
export class AccessMap {
  /** The mapped offices or roles of each product or charge. */
  private readonly holders = new Map<number, Set<number>>();

  /**
   * @param inOffices True when the holders are offices, whose access passes down to their sub-offices.
   * @param complete False when the user does not see all the offices. Fineract leaves out the mappings of the
   * other offices, so a product without mappings may still be mapped somewhere else.
   */
  constructor(
    mappings: Pick<EntityMapping, 'fromId' | 'toId'>[],
    changes: PendingChanges = new Map(),
    private readonly inOffices = true,
    private readonly complete = true
  ) {
    mappings.forEach(({ fromId, toId }) => this.add(fromId, toId));
    changes.forEach(({ fromId, toId, type }) => {
      if (type === 'add') {
        this.add(fromId, toId);
      } else {
        this.holders.get(toId)?.delete(fromId);
      }
    });
  }

  isLinked(fromId: number, toId: number): boolean {
    return this.holders.get(toId)?.has(fromId) ?? false;
  }

  /** The mapped offices or roles of a product or charge. */
  holdersOf(toId: number): number[] {
    return [...(this.holders.get(toId) ?? [])];
  }

  /** True when every office can use the product or charge, because nothing is mapped to it. */
  isOpen(toId: number): boolean {
    return this.inOffices && this.complete && toId !== ALL_TARGETS_ID && !this.holders.get(toId)?.size;
  }

  stateOf(row: AccessRow, toId: number): AccessState {
    if (this.isLinked(row.id, toId)) {
      return 'linked';
    }
    if (this.isOpen(toId)) {
      return 'open';
    }
    return this.sourceOf(row, toId) === undefined ? 'none' : 'inherited';
  }

  /** The office that a row gets its access from: itself, or the nearest one above it. */
  sourceOf(row: AccessRow, toId: number): number | undefined {
    const candidates = this.inOffices ? [
          row.id,
          ...row.ancestors
        ] : [row.id];
    return candidates.find((id) => this.isLinked(id, toId) || (this.inOffices && this.isLinked(id, ALL_TARGETS_ID)));
  }

  private add(fromId: number, toId: number) {
    const holders = this.holders.get(toId) ?? new Set<number>();
    this.holders.set(toId, holders.add(fromId));
  }
}

/** Marks a cell to be changed, or takes its mark away when it already has one. */
export function toggleChange(changes: PendingChanges, fromId: number, toId: number, isMapped: boolean): PendingChanges {
  const next = new Map(changes);
  const key = cellKey(fromId, toId);
  if (!next.delete(key)) {
    next.set(key, { fromId, toId, type: isMapped ? 'remove' : 'add' });
  }
  return next;
}

/** Drops the changes that the saved mappings already have, for example because someone else made them. */
export function keepPending(changes: PendingChanges, mapped: ReadonlyMap<string, unknown>): PendingChanges {
  return new Map(
    [...changes].filter(
      ([
        key,
        change
      ]) => (change.type === 'remove') === mapped.has(key)
    )
  );
}

/**
 * The order to save the changes in. Mappings are added first: removing the last mapping of a product opens it
 * to every office, which must not happen in between when the product is moved to another office.
 */
export function inSaveOrder(changes: PendingChanges): PendingChange[] {
  const all = [...changes.values()];
  return [
    ...all.filter((change) => change.type === 'add'),
    ...all.filter((change) => change.type === 'remove')
  ];
}

/** Whether a mapping has not started yet or has ended. */
export function periodStatus(startDate: Date | null, endDate: Date | null, today: Date): 'upcoming' | 'expired' | null {
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  if (endDate && day(endDate) < day(today)) {
    return 'expired';
  }
  return startDate && day(startDate) > day(today) ? 'upcoming' : null;
}
