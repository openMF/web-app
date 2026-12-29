/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import {
  AccessMap,
  cellKey,
  EntityMapping,
  filterRows,
  inSaveOrder,
  keepPending,
  matchesSearch,
  PendingChanges,
  periodStatus,
  toColumns,
  toggleChange,
  toOfficeRows,
  toRelations,
  toRoleRows
} from './entity-access';

const HEAD = 1;
const NORTH = 2;
const VILLAGE = 3;
const SOUTH = 4;

const rows = toOfficeRows([
  { id: SOUTH, name: 'South', parentId: HEAD },
  { id: VILLAGE, name: 'Village', parentId: NORTH },
  { id: HEAD, name: 'Head Office' },
  { id: NORTH, name: 'North', parentId: HEAD }
]);
const row = (id: number) => rows.find((office) => office.id === id);
const mapping = (fromId: number, toId: number, toEntity?: string): EntityMapping => ({
  mapId: fromId * 100 + toId,
  fromId,
  toId,
  toEntity
});

describe('entity access', () => {
  describe('toRelations', () => {
    it('should read the types of mapping by their code, not their ID', () => {
      const relations = toRelations([
        { id: 7, mappingTypes: 'role_access_to_savings_products' },
        { id: 9, mappingTypes: 'office_access_to_fees/charges' }
      ]);

      expect(
        relations.map(({ id, holder, target }) => [
          id,
          holder,
          target
        ])
      ).toEqual([
        [
          7,
          'role',
          'savingsProduct'
        ],
        [
          9,
          'office',
          'charge'
        ]
      ]);
    });

    it('should leave out types it does not know', () => {
      expect(toRelations([{ id: 1, mappingTypes: 'something_else' }])).toEqual([]);
      expect(toRelations(undefined)).toEqual([]);
    });
  });

  describe('rows', () => {
    it('should put the sub-offices below their office', () => {
      expect(
        rows.map(({ name, level }) => [
          name,
          level
        ])
      ).toEqual([
        [
          'Head Office',
          0
        ],
        [
          'North',
          1
        ],
        [
          'Village',
          2
        ],
        [
          'South',
          1
        ]
      ]);
      expect(row(VILLAGE).ancestors).toEqual([
        NORTH,
        HEAD
      ]);
      expect(rows.map((office) => office.hasChildren)).toEqual([
        true,
        true,
        false,
        false
      ]);
    });

    it('should start at the office of a branch user, whose parent is not listed', () => {
      const branch = toOfficeRows([
        { id: NORTH, name: 'North', parentId: HEAD },
        { id: VILLAGE, name: 'Village', parentId: NORTH }
      ]);

      expect(
        branch.map(({ name, level }) => [
          name,
          level
        ])
      ).toEqual([
        [
          'North',
          0
        ],
        [
          'Village',
          1
        ]
      ]);
    });

    it('should list the roles by name without changing the list', () => {
      const roles = [
        { id: 1, name: 'Teller' },
        { id: 2, name: 'Admin' }
      ];

      expect(toRoleRows(roles).map((role) => role.name)).toEqual([
        'Admin',
        'Teller'
      ]);
      expect(roles[0].name).toBe('Teller');
    });

    it('should keep the offices above a match', () => {
      expect(filterRows(rows, 'vill').map((office) => office.name)).toEqual([
        'Head Office',
        'North',
        'Village'
      ]);
      expect(filterRows(rows, '')).toBe(rows);
      expect(filterRows(rows, 'nowhere')).toEqual([]);
    });
  });

  describe('toColumns', () => {
    const targets = [
      { id: 1, name: 'Loan 10' },
      { id: 2, name: 'Loan 9' },
      { id: 3, name: 'Zero' }
    ];

    it('should list the mapped products first, then by name', () => {
      expect(toColumns(targets, [mapping(HEAD, 3)], 'All').map((column) => column.name)).toEqual([
        'Zero',
        'Loan 9',
        'Loan 10'
      ]);
    });

    it('should add mapped products that are missing from the list', () => {
      const names = toColumns(
        targets,
        [
          mapping(HEAD, 8, 'Hidden'),
          mapping(HEAD, 9),
          mapping(HEAD, 0)
        ],
        'All'
      ).map((column) => column.name);

      expect(names).toEqual(
        expect.arrayContaining([
          'Hidden',
          '#9',
          'All'
        ])
      );
      expect(names).toHaveLength(6);
    });
  });

  it('should match every word of a search in any order', () => {
    expect(matchesSearch('Gold Loan Demo', 'demo gold')).toBe(true);
    expect(matchesSearch('Gold Loan Demo', 'gold silver')).toBe(false);
    expect(matchesSearch('Gold Loan Demo', '')).toBe(true);
  });

  describe('AccessMap', () => {
    const PRODUCT = 50;
    const OTHER = 51;

    it('should open a product without mappings to every office', () => {
      const access = new AccessMap([mapping(NORTH, PRODUCT)]);

      expect(access.isOpen(OTHER)).toBe(true);
      expect(access.stateOf(row(SOUTH), OTHER)).toBe('open');
      expect(access.isOpen(PRODUCT)).toBe(false);
    });

    it('should pass the access of an office down to its sub-offices only', () => {
      const access = new AccessMap([mapping(NORTH, PRODUCT)]);

      expect(rows.map((office) => access.stateOf(office, PRODUCT))).toEqual([
        'none',
        'linked',
        'inherited',
        'none'
      ]);
      expect(access.sourceOf(row(VILLAGE), PRODUCT)).toBe(NORTH);
    });

    it('should name the nearest office that gives the access', () => {
      const access = new AccessMap([
        mapping(HEAD, PRODUCT),
        mapping(NORTH, PRODUCT)
      ]);

      expect(access.sourceOf(row(VILLAGE), PRODUCT)).toBe(NORTH);
    });

    it('should give an office with a mapping to all products the restricted ones too', () => {
      const access = new AccessMap([
        mapping(NORTH, PRODUCT),
        mapping(SOUTH, 0)
      ]);

      expect(access.stateOf(row(SOUTH), PRODUCT)).toBe('inherited');
      expect(access.stateOf(row(HEAD), PRODUCT)).toBe('none');
      expect(access.isOpen(0)).toBe(false);
    });

    it('should apply the changes that are not saved yet', () => {
      const changes: PendingChanges = new Map([
        [
          cellKey(NORTH, PRODUCT),
          { fromId: NORTH, toId: PRODUCT, type: 'remove' as const }
        ],
        [
          cellKey(SOUTH, OTHER),
          { fromId: SOUTH, toId: OTHER, type: 'add' as const }
        ]
      ]);
      const access = new AccessMap([mapping(NORTH, PRODUCT)], changes);

      expect(access.isOpen(PRODUCT)).toBe(true);
      expect(access.stateOf(row(SOUTH), OTHER)).toBe('linked');
      expect(access.stateOf(row(NORTH), OTHER)).toBe('none');
    });

    it('should not claim that a product is open when some offices are not visible', () => {
      const access = new AccessMap([], new Map(), true, false);

      expect(access.isOpen(PRODUCT)).toBe(false);
      expect(access.stateOf(row(NORTH), PRODUCT)).toBe('none');
    });

    it('should not open or pass down the access of roles', () => {
      const [role] = toRoleRows([{ id: 1, name: 'Admin' }]);
      const access = new AccessMap([mapping(1, PRODUCT)], new Map(), false);

      expect(access.stateOf(role, PRODUCT)).toBe('linked');
      expect(access.stateOf(role, OTHER)).toBe('none');
    });
  });

  describe('changes', () => {
    it('should mark a cell, and take the mark away on the next click', () => {
      const added = toggleChange(new Map(), NORTH, 5, false);
      const removed = toggleChange(added, SOUTH, 5, true);

      expect([...removed.values()].map((change) => change.type)).toEqual([
        'add',
        'remove'
      ]);
      expect(added.size).toBe(1);
      expect(toggleChange(removed, NORTH, 5, false).size).toBe(1);
    });

    it('should save the new mappings before the removed ones', () => {
      const changes = toggleChange(toggleChange(new Map(), NORTH, 5, true), SOUTH, 5, false);

      expect(inSaveOrder(changes).map((change) => change.type)).toEqual([
        'add',
        'remove'
      ]);
    });

    it('should drop the changes that are saved already', () => {
      const changes = toggleChange(toggleChange(new Map(), NORTH, 5, true), SOUTH, 5, false);

      expect(
        keepPending(
          changes,
          new Map([[
              cellKey(NORTH, 5),
              {}
            ]])
        ).size
      ).toBe(2);
      expect(
        keepPending(
          changes,
          new Map([[
              cellKey(SOUTH, 5),
              {}
            ]])
        ).size
      ).toBe(0);
    });
  });

  describe('periodStatus', () => {
    const today = new Date(2026, 11, 29, 15);

    it('should count the first and the last day in', () => {
      expect(periodStatus(new Date(2026, 11, 29), new Date(2026, 11, 29), today)).toBeNull();
      expect(periodStatus(new Date(2026, 11, 30), null, today)).toBe('upcoming');
      expect(periodStatus(null, new Date(2026, 11, 28), today)).toBe('expired');
      expect(periodStatus(null, null, today)).toBeNull();
    });
  });
});
