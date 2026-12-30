/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  OrganizationCurrency,
  applySelection,
  buildUsageIndex,
  codesWithAdded,
  codesWithRemoved,
  currencySymbol,
  decimalPlacesOf,
  emptyUsage,
  formatAmount,
  groupByLetter,
  inactiveCount,
  localizedCurrencyName,
  matchesCurrencySearch,
  matchesUsageFilter,
  recordsOf,
  sortCurrencies,
  toUsageItem,
  usageOf,
  usageSegments,
  usedKinds
} from './currency-presentation';

const usd: OrganizationCurrency = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' };
const eur: OrganizationCurrency = { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€' };
const jpy: OrganizationCurrency = { code: 'JPY', name: 'Japanese Yen', decimalPlaces: 0 };
const kes: OrganizationCurrency = { code: 'KES', name: 'Kenyan Shilling', decimalPlaces: 2 };

describe('currency presentation', () => {
  describe('recordsOf', () => {
    it('reads a plain list and a page of items', () => {
      expect(recordsOf([{ id: 1 }])).toEqual([{ id: 1 }]);
      expect(recordsOf({ totalFilteredRecords: 1, pageItems: [{ id: 2 }] })).toEqual([{ id: 2 }]);
    });

    it('reads nothing from other responses', () => {
      expect(recordsOf(null)).toEqual([]);
      expect(recordsOf({})).toEqual([]);
      expect(recordsOf('text')).toEqual([]);
    });
  });

  describe('toUsageItem', () => {
    it('links a product to its page and keeps its short name', () => {
      expect(toUsageItem('SAVINGS', { id: 4, name: 'Basic', shortName: 'BS', currency: { code: 'usd' } })).toEqual({
        code: 'USD',
        item: {
          kind: 'SAVINGS',
          id: 4,
          name: 'Basic',
          shortName: 'BS',
          active: true,
          link: [
            '/products',
            'saving-products',
            4
          ]
        }
      });
    });

    it('opens working capital products with their product type', () => {
      const entry = toUsageItem('WORKING_CAPITAL', { id: 2, name: 'Trader', currency: { code: 'KES' } });
      expect(entry?.item.link).toEqual([
        '/products',
        'loan-products',
        2
      ]);
      expect(entry?.item.queryParams).toEqual({ productType: 'working-capital' });
    });

    it('reads whether a charge or a product is inactive', () => {
      expect(toUsageItem('CHARGE', { id: 1, name: 'Fee', active: false, currency: { code: 'USD' } })?.item.active).toBe(
        false
      );
      expect(
        toUsageItem('LOAN', { id: 1, name: 'Loan', status: 'loanProduct.inActive', currency: { code: 'USD' } })?.item
          .active
      ).toBe(false);
      expect(
        toUsageItem('LOAN', { id: 1, name: 'Loan', status: 'loanProduct.active', currency: { code: 'USD' } })?.item
          .active
      ).toBe(true);
    });

    it('accepts a currency code given on its own', () => {
      expect(toUsageItem('SHARE', { id: 9, name: 'Shares', currencyCode: 'EUR' })?.code).toBe('EUR');
    });

    it('skips records without an id or a currency', () => {
      expect(toUsageItem('LOAN', { name: 'No id', currency: { code: 'USD' } })).toBeNull();
      expect(toUsageItem('LOAN', { id: 3, name: 'No currency' })).toBeNull();
      expect(toUsageItem('LOAN', null)).toBeNull();
    });

    it('names a record without a name by its id', () => {
      expect(toUsageItem('CHARGE', { id: 12, currency: { code: 'USD' } })?.item.name).toBe('12');
    });
  });

  describe('buildUsageIndex', () => {
    const index = buildUsageIndex([
      {
        kind: 'LOAN',
        records: [
          { id: 1, name: 'Personal', productType: 'loan', currency: { code: 'USD' } },
          { id: 2, name: 'Agri', productType: 'loan', currency: { code: 'USD' } },
          { id: 3, name: 'Trader', productType: 'working-capital', currency: { code: 'KES' } }
        ]
      },
      { kind: 'SAVINGS', records: [{ id: 7, name: 'Wallet', currency: { code: 'USD' } }] },
      { kind: 'CHARGE', records: [{ id: 9, name: 'Fee', active: false, currency: { code: 'KES' } }] },
      { kind: 'SHARE', records: null }
    ]);

    it('counts every product and charge under its currency', () => {
      expect(index.get('USD')?.total).toBe(3);
      expect(index.get('KES')?.total).toBe(2);
      expect(index.has('EUR')).toBe(false);
    });

    it('puts working capital products of the loan list under their own kind', () => {
      expect(index.get('KES')?.byKind.WORKING_CAPITAL.map((item) => item.id)).toEqual([3]);
      expect(index.get('KES')?.byKind.LOAN).toEqual([]);
    });

    it('lists each kind by name', () => {
      expect(index.get('USD')?.byKind.LOAN.map((item) => item.name)).toEqual([
        'Agri',
        'Personal'
      ]);
    });

    it('finds nothing used for a currency it does not know', () => {
      expect(usageOf(index, 'EUR')).toEqual(emptyUsage('EUR'));
      expect(usageOf(null, 'USD').total).toBe(0);
    });

    it('counts inactive records', () => {
      expect(inactiveCount(index.get('KES')!)).toBe(1);
      expect(inactiveCount(index.get('USD')!)).toBe(0);
    });

    it('splits the bar by kind in the listing order', () => {
      const segments = usageSegments(index.get('USD')!);
      expect(segments.map((segment) => segment.kind)).toEqual([
        'LOAN',
        'SAVINGS'
      ]);
      expect(segments.map((segment) => Math.round(segment.percent))).toEqual([
        67,
        33
      ]);
    });

    it('draws no bar for an unused currency', () => {
      expect(usageSegments(emptyUsage('EUR'))).toEqual([]);
    });

    it('lists the kinds in use with their counts', () => {
      expect(usedKinds(index.get('KES')!)).toEqual([
        { kind: 'WORKING_CAPITAL', count: 1 },
        { kind: 'CHARGE', count: 1 }
      ]);
    });
  });

  describe('matchesUsageFilter', () => {
    const used = { ...emptyUsage('USD'), total: 2 };
    const unused = emptyUsage('EUR');

    it('keeps everything for All', () => {
      expect(matchesUsageFilter('ALL', used)).toBe(true);
      expect(matchesUsageFilter('ALL', unused)).toBe(true);
    });

    it('splits used and unused currencies', () => {
      expect(matchesUsageFilter('IN_USE', used)).toBe(true);
      expect(matchesUsageFilter('IN_USE', unused)).toBe(false);
      expect(matchesUsageFilter('NOT_USED', used)).toBe(false);
      expect(matchesUsageFilter('NOT_USED', unused)).toBe(true);
    });
  });

  describe('currencySymbol', () => {
    it("prefers the organization's own symbol", () => {
      expect(currencySymbol({ ...usd, displaySymbol: 'US$' }, 'en-US')).toBe('US$');
    });

    it('falls back to the usual symbol of the locale', () => {
      expect(currencySymbol({ code: 'EUR', name: 'Euro', decimalPlaces: 2 }, 'en-US')).toBe('€');
    });

    it('gives no symbol when the locale only knows the code', () => {
      expect(currencySymbol({ code: 'XYZ', name: 'Unknown', decimalPlaces: 2 }, 'en-US')).toBe('');
    });

    it('gives no symbol for a code Intl rejects', () => {
      expect(currencySymbol({ code: 'not a code', name: 'Bad', decimalPlaces: 2 }, 'en-US')).toBe('');
    });
  });

  describe('formatAmount', () => {
    it('writes the decimal places the organization set', () => {
      expect(formatAmount(1234.5, usd, 'en-US')).toEqual({ symbol: '$', number: '1,234.50' });
      expect(formatAmount(1234.5, jpy, 'en-US').number).toBe('1,235');
      expect(formatAmount(1, { ...kes, decimalPlaces: 3 }, 'en-US').number).toBe('1.000');
    });

    it('follows the separators of the locale', () => {
      expect(formatAmount(1234.5, usd, 'de-DE').number).toBe('1.234,50');
    });

    it('keeps the decimal places within what Intl accepts', () => {
      expect(decimalPlacesOf({ ...usd, decimalPlaces: -1 })).toBe(0);
      expect(decimalPlacesOf({ ...usd, decimalPlaces: 40 })).toBe(20);
      expect(decimalPlacesOf({ ...usd, decimalPlaces: undefined as unknown as number })).toBe(2);
    });
  });

  describe('localizedCurrencyName', () => {
    it('names the currency in the language of the page', () => {
      expect(localizedCurrencyName(eur, 'de-DE')).toBe('Euro');
      expect(localizedCurrencyName(usd, 'en-US')).toBe('US Dollar');
    });

    it("falls back to the server's name", () => {
      expect(localizedCurrencyName({ code: 'XYZ', name: 'Test Money', decimalPlaces: 2 }, 'en-US')).toBe('Test Money');
    });
  });

  describe('matchesCurrencySearch', () => {
    it('matches the code, either name and the symbol', () => {
      expect(matchesCurrencySearch(usd, 'US Dollar', '$', 'usd')).toBe(true);
      expect(matchesCurrencySearch(usd, 'Dólar estadounidense', '$', 'dolar')).toBe(true);
      expect(matchesCurrencySearch(usd, 'US Dollar', '$', '$')).toBe(true);
      expect(matchesCurrencySearch(usd, 'US Dollar', '$', 'euro')).toBe(false);
    });

    it('matches everything for an empty term', () => {
      expect(matchesCurrencySearch(usd, 'US Dollar', '$', '  ')).toBe(true);
    });
  });

  describe('sortCurrencies', () => {
    const usage: Record<string, number> = { USD: 5, KES: 5, EUR: 1, JPY: 0 };
    const nameOf = (currency: OrganizationCurrency) => currency.name;
    const list = [
      jpy,
      usd,
      eur,
      kes
    ];

    it('puts the most used first, ties by name', () => {
      expect(sortCurrencies(list, 'USAGE', nameOf, (code) => usage[code]).map((c) => c.code)).toEqual([
        'KES',
        'USD',
        'EUR',
        'JPY'
      ]);
    });

    it('sorts by name and by code', () => {
      expect(sortCurrencies(list, 'NAME', nameOf, () => 0).map((c) => c.code)).toEqual([
        'EUR',
        'JPY',
        'KES',
        'USD'
      ]);
      expect(sortCurrencies(list, 'CODE', nameOf, () => 0).map((c) => c.code)).toEqual([
        'EUR',
        'JPY',
        'KES',
        'USD'
      ]);
    });

    it('leaves the list given unchanged', () => {
      sortCurrencies(list, 'NAME', nameOf, () => 0);
      expect(list[0]).toBe(jpy);
    });
  });

  describe('groupByLetter', () => {
    it('groups by the first letter, ignoring accents, and keeps the order inside a group', () => {
      const groups = groupByLetter(
        [
          { code: 'AAA', name: 'Ángel', decimalPlaces: 2 },
          { code: 'AAB', name: 'Alpha', decimalPlaces: 2 },
          { code: 'BBB', name: 'Beta', decimalPlaces: 2 }
        ],
        (currency) => currency.name
      );
      expect(groups.map((group) => group.letter)).toEqual([
        'A',
        'B'
      ]);
      expect(groups[0].currencies.map((currency) => currency.code)).toEqual([
        'AAA',
        'AAB'
      ]);
    });

    it('puts keys without a Latin letter last, under #', () => {
      const groups = groupByLetter(
        [
          { code: 'KRW', name: '대한민국 원', decimalPlaces: 0 },
          { code: 'USD', name: 'US Dollar', decimalPlaces: 2 }
        ],
        (currency) => currency.name
      );
      expect(groups.map((group) => group.letter)).toEqual([
        'U',
        '#'
      ]);
    });
  });

  describe('selection', () => {
    it('adds a code at the end, once', () => {
      expect(
        codesWithAdded(
          [
            usd,
            eur
          ],
          'KES'
        )
      ).toEqual([
        'USD',
        'EUR',
        'KES'
      ]);
      expect(codesWithAdded([usd], 'USD')).toBeNull();
    });

    it('removes a code that is in the list', () => {
      expect(
        codesWithRemoved(
          [
            usd,
            eur
          ],
          'USD'
        )
      ).toEqual(['EUR']);
      expect(codesWithRemoved([usd], 'EUR')).toBeNull();
    });

    it('changes the shared list in place, in the order of the codes', () => {
      const shared = [
        usd,
        eur
      ];
      const reference = shared;
      applySelection(
        shared,
        [
          'EUR',
          'KES'
        ],
        [
          usd,
          eur,
          kes
        ]
      );
      expect(shared).toBe(reference);
      expect(shared).toEqual([
        eur,
        kes
      ]);
    });

    it('drops codes that neither list knows', () => {
      const shared = [usd];
      applySelection(
        shared,
        [
          'USD',
          'ZZZ'
        ],
        []
      );
      expect(shared).toEqual([usd]);
    });
  });
});
