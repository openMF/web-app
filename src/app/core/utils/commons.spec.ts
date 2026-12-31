/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Commons } from './commons';

describe('Commons', () => {
  let commons: Commons;

  beforeEach(() => {
    commons = new Commons();
  });

  describe('dynamicSort', () => {
    it('sorts objects in ascending order by string property', () => {
      const items = [
        { name: 'Charlie' },
        { name: 'Alpha' },
        { name: 'Bravo' }
      ];

      expect(items.sort(commons.dynamicSort('name')).map((i) => i.name)).toEqual([
        'Alpha',
        'Bravo',
        'Charlie'
      ]);
    });

    it('sorts objects in descending order when prefixed with -', () => {
      const items = [
        { count: 1 },
        { count: 10 },
        { count: 0 }
      ];

      expect(items.sort(commons.dynamicSort('-count')).map((i) => i.count)).toEqual([
        10,
        1,
        0
      ]);
    });

    it('returns 0 when values are equal', () => {
      const compare = commons.dynamicSort('name');
      expect(compare({ name: 'Same' }, { name: 'Same' })).toBe(0);
    });

    it('places null and undefined property values at the end for both ascending and descending sort', () => {
      const items: Array<{ name?: string | null }> = [
        { name: undefined },
        { name: 'Charlie' },
        { name: null },
        { name: 'Alpha' }
      ];

      expect([...items].sort(commons.dynamicSort('name')).map((i) => i.name)).toEqual([
        'Alpha',
        'Charlie',
        undefined,
        null
      ]);

      expect([...items].sort(commons.dynamicSort('-name')).map((i) => i.name)).toEqual([
        'Charlie',
        'Alpha',
        undefined,
        null
      ]);
    });

    it('handles null and undefined items without throwing', () => {
      const items: Array<{ name: string } | null | undefined> = [
        undefined,
        { name: 'Bravo' },
        null,
        { name: 'Alpha' }
      ];

      expect(items.sort(commons.dynamicSort('name')).map((i) => i?.name)).toEqual([
        'Alpha',
        'Bravo',
        undefined,
        undefined
      ]);

      const compare = commons.dynamicSort('name');
      expect(compare(undefined, { name: 'Alpha' })).toBe(1);
      expect(compare({ name: 'Alpha' }, undefined)).toBe(-1);
    });
  });
});
