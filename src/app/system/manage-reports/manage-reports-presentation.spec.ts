/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ALL,
  Report,
  UNCATEGORIZED,
  byFrequency,
  descriptionSummary,
  matchesCategory,
  matchesOrigin,
  matchesSearch,
  matchesType,
  reportCategoryIcon,
  reportCategoryKey,
  reportTypeIcon
} from './manage-reports-presentation';

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: 1,
    reportName: 'Client Listing',
    reportType: 'Table',
    reportCategory: 'Client',
    description: 'Lists the clients of an office.',
    coreReport: true,
    useReport: true,
    reportParameters: [{ id: 1, parameterId: 5, parameterName: 'OfficeIdSelectOne' }],
    ...overrides
  };
}

describe('manage reports presentation', () => {
  describe('reportCategoryKey', () => {
    it.each([
      [
        'Loan',
        'Loan'
      ],
      [
        '  Savings ',
        'Savings'
      ],
      [
        '',
        UNCATEGORIZED
      ],
      [
        '   ',
        UNCATEGORIZED
      ],
      [
        '(NULL)',
        UNCATEGORIZED
      ],
      [
        '(null)',
        UNCATEGORIZED
      ],
      [
        undefined,
        UNCATEGORIZED
      ],
      [
        null,
        UNCATEGORIZED
      ]
    ])('lists %p under %p', (category, expected) => {
      expect(reportCategoryKey(category)).toBe(expected);
    });
  });

  describe('icons', () => {
    it('uses an icon per known category, whatever its case', () => {
      expect(reportCategoryIcon('Loan')).toBe('hand-holding-usd');
      expect(reportCategoryIcon('savings')).toBe('piggy-bank');
    });

    it('uses a tag for other categories and an open folder for uncategorized reports', () => {
      expect(reportCategoryIcon('Quipo')).toBe('tag');
      expect(reportCategoryIcon(UNCATEGORIZED)).toBe('folder-open');
    });

    it('uses an icon per report type, and a file for unknown ones', () => {
      expect(reportTypeIcon('Table')).toBe('table');
      expect(reportTypeIcon('SMS')).toBe('comment-alt');
      expect(reportTypeIcon('Other')).toBe('file-alt');
      expect(reportTypeIcon(undefined)).toBe('file-alt');
    });
  });

  describe('descriptionSummary', () => {
    it('returns the first paragraph on one line', () => {
      expect(descriptionSummary('Individual Client Report\r\n\r\nLists the fields.')).toBe('Individual Client Report');
      expect(descriptionSummary('Lists the  fields\non  the client table.')).toBe(
        'Lists the fields on the client table.'
      );
    });

    it('skips empty paragraphs and handles a missing description', () => {
      expect(descriptionSummary('\n\n  \n\nSecond')).toBe('Second');
      expect(descriptionSummary(undefined)).toBe('');
      expect(descriptionSummary('   ')).toBe('');
    });
  });

  describe('byFrequency', () => {
    it('lists the most frequent values first, then by name', () => {
      expect(
        byFrequency([
          'Loan',
          'Client',
          'Loan',
          'Fund',
          'Client',
          'Loan',
          'Accounting'
        ])
      ).toEqual([
        'Loan',
        'Client',
        'Accounting',
        'Fund'
      ]);
    });

    it('puts the given values last, in that order, only when present', () => {
      expect(
        byFrequency(
          [
            'Other',
            'Other',
            'Other',
            UNCATEGORIZED,
            'Loan'
          ],
          [
            'Other',
            UNCATEGORIZED,
            'Missing'
          ]
        )
      ).toEqual([
        'Loan',
        'Other',
        UNCATEGORIZED
      ]);
    });
  });

  describe('matchesSearch', () => {
    it('matches everything when the search is empty', () => {
      expect(matchesSearch(report(), '')).toBe(true);
      expect(matchesSearch(report(), '   ')).toBe(true);
    });

    it('looks in the name, description, category, type and parameters, ignoring case', () => {
      expect(matchesSearch(report(), 'listing')).toBe(true);
      expect(matchesSearch(report(), 'OFFICE')).toBe(true);
      expect(matchesSearch(report(), 'client')).toBe(true);
      expect(matchesSearch(report(), 'table')).toBe(true);
      expect(matchesSearch(report(), 'officeidselectone')).toBe(true);
      expect(matchesSearch(report(), 'savings')).toBe(false);
    });

    it('needs every word to match', () => {
      expect(matchesSearch(report(), 'client office')).toBe(true);
      expect(matchesSearch(report(), 'client savings')).toBe(false);
    });

    it('looks in the extra text too', () => {
      expect(matchesSearch(report(), 'cliente', ['Cliente'])).toBe(true);
    });
  });

  describe('filters', () => {
    it('matches core and custom reports', () => {
      expect(matchesOrigin(report({ coreReport: true }), 'CORE')).toBe(true);
      expect(matchesOrigin(report({ coreReport: true }), 'CUSTOM')).toBe(false);
      expect(matchesOrigin(report({ coreReport: false }), 'CUSTOM')).toBe(true);
      expect(matchesOrigin(report({ coreReport: false }), 'ALL')).toBe(true);
    });

    it('matches the category, counting empty ones as uncategorized', () => {
      expect(matchesCategory(report(), ALL)).toBe(true);
      expect(matchesCategory(report(), 'Client')).toBe(true);
      expect(matchesCategory(report(), 'Loan')).toBe(false);
      expect(matchesCategory(report({ reportCategory: '(NULL)' }), UNCATEGORIZED)).toBe(true);
    });

    it('matches the type', () => {
      expect(matchesType(report(), ALL)).toBe(true);
      expect(matchesType(report(), 'Table')).toBe(true);
      expect(matchesType(report(), 'SMS')).toBe(false);
    });
  });
});
