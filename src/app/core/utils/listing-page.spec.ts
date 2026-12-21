/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { addListingIds, validateListingPage } from './listing-page';

interface ListingRow {
  id: number;
  name?: string;
}

describe('listing-page utilities', () => {
  describe('validateListingPage', () => {
    describe('valid pages', () => {
      it('returns the same rows reference for a full page with default expectedTotal', () => {
        const rows: ListingRow[] = [
          { id: 1, name: 'Alice' },
          { id: 2, name: 'Bob' },
          { id: 3, name: 'Carol' }
        ];

        const result = validateListingPage(rows, 10, 0, 3);

        expect(result).toBe(rows);
      });

      it.each<[
          string,
          ListingRow[],
          number,
          number,
          number,
          number | undefined
        ]>([
        [
          'full page with explicit matching expectedTotal',
          [
            { id: 4 },
            { id: 5 },
            { id: 6 }
          ],
          10,
          3,
          3,
          10
        ],
        [
          'partial last page',
          [
            { id: 9 },
            { id: 10 }
          ],
          10,
          8,
          3,
          10
        ],
        [
          'empty page when total is 0',
          [],
          0,
          0,
          10,
          0
        ],
        [
          'empty page when offset equals total',
          [],
          5,
          5,
          10,
          undefined
        ],
        [
          'empty page when offset exceeds total',
          [],
          5,
          12,
          10,
          5
        ]
      ])('returns rows for %s', (_label, rows, total, offset, limit, expectedTotal) => {
        const result = validateListingPage(rows, total, offset, limit, expectedTotal);

        expect(result).toBe(rows);
      });
    });

    describe('invalid total and expectedTotal', () => {
      it.each<[
          string,
          number
        ]>([
        [
          'NaN',
          Number.NaN
        ],
        [
          'Infinity',
          Number.POSITIVE_INFINITY
        ],
        [
          '-Infinity',
          Number.NEGATIVE_INFINITY
        ],
        [
          'fractional number',
          1.5
        ],
        [
          'unsafe integer above MAX_SAFE_INTEGER',
          Number.MAX_SAFE_INTEGER + 1
        ]
      ])('throws for invalid total (%s)', (_label, invalidTotal) => {
        expect(() => validateListingPage([{ id: 1 }], invalidTotal, 0, 1)).toThrow('Invalid listing page');
      });

      it('throws for negative total even when rows is empty', () => {
        expect(() => validateListingPage([], -1, 0, 1)).toThrow('Invalid listing page');
      });

      it('throws when total does not match expectedTotal', () => {
        expect(() =>
          validateListingPage(
            [
              { id: 1 },
              { id: 2 }
            ],
            2,
            0,
            2,
            5
          )
        ).toThrow('Invalid listing page');
      });
    });

    describe('invalid rows container and length', () => {
      it.each<[
          string,
          unknown
        ]>([
        [
          'null',
          null
        ],
        [
          'undefined',
          undefined
        ],
        [
          'plain object',
          { id: 1 }
        ],
        [
          'string',
          'rows'
        ]
      ])('throws when rows is not an array (%s)', (_label, invalidRows) => {
        expect(() => validateListingPage(invalidRows as ListingRow[], 1, 0, 1)).toThrow('Invalid listing page');
      });

      it.each<[
          string,
          ListingRow[],
          number,
          number,
          number
        ]>([
        [
          'fewer rows than expected on a full page',
          [
            { id: 1 },
            { id: 2 }
          ],
          10,
          0,
          3
        ],
        [
          'more rows than expected on a partial last page',
          [
            { id: 4 },
            { id: 5 },
            { id: 6 }
          ],
          5,
          3,
          3
        ],
        [
          'non-empty rows when total is 0',
          [{ id: 1 }],
          0,
          0,
          10
        ],
        [
          'non-empty rows when offset is at or beyond total',
          [{ id: 1 }],
          5,
          5,
          10
        ]
      ])('throws when rows length mismatches expected page size (%s)', (_label, rows, total, offset, limit) => {
        expect(() => validateListingPage(rows, total, offset, limit)).toThrow('Invalid listing page');
      });
    });

    describe('invalid or duplicate row IDs', () => {
      it.each<[
          string,
          unknown
        ]>([
        [
          'zero',
          { id: 0 }
        ],
        [
          'negative integer',
          { id: -5 }
        ],
        [
          'fractional number',
          { id: 1.5 }
        ],
        [
          'NaN',
          { id: Number.NaN }
        ],
        [
          'Infinity',
          { id: Number.POSITIVE_INFINITY }
        ],
        [
          'unsafe integer',
          { id: Number.MAX_SAFE_INTEGER + 1 }
        ],
        [
          'missing id property',
          {}
        ],
        [
          'null row entry',
          null
        ],
        [
          'undefined row entry',
          undefined
        ]
      ])('throws for row with %s', (_label, invalidRow) => {
        const rows = [invalidRow] as ListingRow[];

        expect(() => validateListingPage(rows, 1, 0, 1)).toThrow('Invalid listing page');
      });

      it('throws when rows contain duplicate IDs', () => {
        const rows: ListingRow[] = [
          { id: 1 },
          { id: 2 },
          { id: 1 }
        ];

        expect(() => validateListingPage(rows, 3, 0, 3)).toThrow('Invalid listing page');
      });
    });
  });

  describe('addListingIds', () => {
    it('adds unique IDs across multiple pages', () => {
      const seen = new Set<number>();

      addListingIds(seen, [
        { id: 1 },
        { id: 2 }
      ]);
      addListingIds(seen, [
        { id: 3 },
        { id: 4 }
      ]);

      expect(Array.from(seen)).toEqual([
        1,
        2,
        3,
        4
      ]);
    });

    it('leaves seen unchanged when rows is empty', () => {
      const seen = new Set<number>([10]);

      addListingIds(seen, []);

      expect(Array.from(seen)).toEqual([10]);
    });

    it('throws when a row ID is already present in seen', () => {
      const seen = new Set<number>([
        1,
        2
      ]);

      expect(() =>
        addListingIds(seen, [
          { id: 3 },
          { id: 2 }
        ])
      ).toThrow('Duplicate listing record');
    });

    it('throws when duplicate IDs appear within the same rows array', () => {
      const seen = new Set<number>();

      expect(() =>
        addListingIds(seen, [
          { id: 7 },
          { id: 7 }
        ])
      ).toThrow('Duplicate listing record');
    });
  });
});
