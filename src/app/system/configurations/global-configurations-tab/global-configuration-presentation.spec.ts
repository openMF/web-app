/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { GlobalConfiguration } from './configuration.model';
import {
  configurationCategory,
  configurationValueKind,
  dateValueText,
  hasValue,
  matchesCategory,
  matchesSearch,
  matchesStatus,
  readableConfigurationName
} from './global-configuration-presentation';

function configuration(overrides: Partial<GlobalConfiguration> = {}): GlobalConfiguration {
  return { id: 1, name: 'penalty-wait-period', enabled: true, value: 2, trapDoor: false, ...overrides };
}

describe('global configuration presentation', () => {
  describe('configurationCategory', () => {
    it.each([
      [
        'maker-checker',
        'SECURITY'
      ],
      [
        'enable-same-maker-checker',
        'SECURITY'
      ],
      [
        'max-login-retry-attempts',
        'SECURITY'
      ],
      [
        'min-clients-in-group',
        'GROUPS'
      ],
      [
        'meetings-mandatory-for-jlg-loans',
        'GROUPS'
      ],
      [
        'savings-interest-posting-current-period-end',
        'SAVINGS'
      ],
      [
        'allow-backdated-transaction-before-interest-posting',
        'SAVINGS'
      ],
      [
        'fixed-deposit-transfer-interest-next-day-for-period-end-posting',
        'SAVINGS'
      ],
      [
        'financial-year-beginning-month',
        'ACCOUNTING'
      ],
      [
        'income-expense-gl-accounts',
        'ACCOUNTING'
      ],
      [
        'loan-loss-provisioning-job-auto-post',
        'ACCOUNTING'
      ],
      [
        'purge-external-events-older-than-days',
        'INTEGRATIONS'
      ],
      [
        'amazon-s3',
        'INTEGRATIONS'
      ],
      [
        'enable-cob-bulk-event',
        'INTEGRATIONS'
      ],
      [
        'loan-reschedule-is-first-payday-allowed-on-holiday',
        'LOANS'
      ],
      [
        'allowed-loan-statuses-for-external-asset-transfer',
        'LOANS'
      ],
      [
        'reschedule-repayments-on-holidays',
        'DATES'
      ],
      [
        'enable-business-date',
        'DATES'
      ],
      [
        'disallow-backdated-transactions',
        'DATES'
      ],
      [
        'penalty-wait-period',
        'LOANS'
      ],
      [
        'backdate-penalties-enabled',
        'LOANS'
      ],
      [
        'skip-repayment-on-first-day-of-month',
        'LOANS'
      ],
      [
        'enable-address',
        'GENERAL'
      ],
      [
        'custom-account-number-length',
        'GENERAL'
      ]
    ])('puts %s in %s', (name, category) => {
      expect(configurationCategory(name)).toBe(category);
    });

    it('matches whole words from their start only', () => {
      // "emi" must not match inside another word.
      expect(configurationCategory('remind-users')).toBe('GENERAL');
    });

    it('handles a missing name', () => {
      expect(configurationCategory(undefined as unknown as string)).toBe('GENERAL');
    });
  });

  describe('readableConfigurationName', () => {
    it('turns the name into a sentence', () => {
      expect(readableConfigurationName('penalty-wait-period')).toBe('Penalty wait period');
    });

    it('keeps acronyms in capitals', () => {
      expect(readableConfigurationName('enable-cob-bulk-event')).toBe('Enable COB bulk event');
      expect(readableConfigurationName('amazon-s3')).toBe('Amazon S3');
      expect(readableConfigurationName('income-expense-gl-accounts')).toBe('Income expense GL accounts');
    });

    it('handles an empty name', () => {
      expect(readableConfigurationName('')).toBe('');
    });
  });

  describe('configurationValueKind', () => {
    it('prefers the text value, then the date value, then the number value', () => {
      expect(configurationValueKind(configuration({ stringValue: 'EOD', dateValue: '2026-01-01' }))).toBe('string');
      expect(
        configurationValueKind(
          configuration({ dateValue: [
              2026,
              12,
              5
            ] as unknown as string })
        )
      ).toBe('date');
      expect(configurationValueKind(configuration({ stringValue: ' ' }))).toBe('number');
    });
  });

  describe('hasValue', () => {
    it('treats null, blank text and empty arrays as not set', () => {
      expect(hasValue(null)).toBe(false);
      expect(hasValue(undefined)).toBe(false);
      expect(hasValue('  ')).toBe(false);
      expect(hasValue([])).toBe(false);
    });

    it('treats zero as set', () => {
      expect(hasValue(0)).toBe(true);
    });
  });

  describe('dateValueText', () => {
    it('turns a date array into zero-padded text', () => {
      expect(
        dateValueText([
          2026,
          12,
          5
        ])
      ).toBe('2026-12-05');
      expect(
        dateValueText([
          2026,
          9,
          15
        ])
      ).toBe('2026-09-15');
    });

    it('keeps text dates and returns empty text when there is no date', () => {
      expect(dateValueText('2026-01-15')).toBe('2026-01-15');
      expect(dateValueText(null)).toBe('');
      expect(dateValueText([])).toBe('');
    });

    it('sorts date arrays in date order', () => {
      const dates = [
        [
          2026,
          12,
          5
        ],
        [
          2026,
          9,
          15
        ],
        [
          2026,
          9,
          5
        ],
        [
          2025,
          10,
          1
        ]
      ];
      expect(dates.map(dateValueText).sort()).toEqual([
        '2025-10-01',
        '2026-09-05',
        '2026-09-15',
        '2026-12-05'
      ]);
    });
  });

  describe('filters', () => {
    it('matches the status', () => {
      expect(matchesStatus(configuration({ enabled: true }), 'ENABLED')).toBe(true);
      expect(matchesStatus(configuration({ enabled: true }), 'DISABLED')).toBe(false);
      expect(matchesStatus(configuration({ enabled: false }), 'DISABLED')).toBe(true);
      expect(matchesStatus(configuration({ enabled: false }), 'ALL')).toBe(true);
    });

    it('matches the category', () => {
      expect(matchesCategory(configuration(), 'LOANS')).toBe(true);
      expect(matchesCategory(configuration(), 'SAVINGS')).toBe(false);
      expect(matchesCategory(configuration(), 'ALL')).toBe(true);
    });

    it('searches the name, readable name, description and text value', () => {
      const item = configuration({ description: 'Days before a penalty applies', stringValue: 'Grace' });
      expect(matchesSearch(item, 'penalty-wait')).toBe(true);
      expect(matchesSearch(item, 'Penalty wait period')).toBe(true);
      expect(matchesSearch(item, 'days before')).toBe(true);
      expect(matchesSearch(item, 'grace')).toBe(true);
      expect(matchesSearch(item, 'savings')).toBe(false);
      expect(matchesSearch(item, '  ')).toBe(true);
    });

    it('searches the number and date values, including zero', () => {
      expect(matchesSearch(configuration({ value: 2 }), '2')).toBe(true);
      expect(matchesSearch(configuration({ value: 0 }), '0')).toBe(true);
      expect(matchesSearch(configuration({ value: null }), 'null')).toBe(false);
      expect(matchesSearch(configuration({ value: null, dateValue: '2026-01-15' }), '2026-01')).toBe(true);
    });

    it('searches a date array as yyyy-MM-dd', () => {
      const item = configuration({ value: null, dateValue: [
          2026,
          12,
          5
        ] as unknown as string });
      expect(matchesSearch(item, '2026-12')).toBe(true);
      expect(matchesSearch(item, '2026-12-05')).toBe(true);
      expect(matchesSearch(item, '2026,12,5')).toBe(false);
    });
  });
});
