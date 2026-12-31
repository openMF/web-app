/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { AccountingService } from '../accounting.service';
import { JournalEntriesDataSource } from './journal-entry.datasource';

describe('JournalEntriesDataSource', () => {
  const sortedBy = (column: string) => {
    const accountingService = {
      getJournalEntries: jest.fn().mockReturnValue(of({ totalFilteredRecords: 0, pageItems: [] }))
    };
    new JournalEntriesDataSource(accountingService as unknown as AccountingService).getJournalEntries(
      [],
      column,
      'asc',
      0,
      10
    );
    return accountingService.getJournalEntries.mock.calls[0][1];
  };

  it('sorts the Currency column by currencyCode, the name Fineract knows', () => {
    expect(sortedBy('currency')).toBe('currencyCode');
  });

  it('sorts Debit and Credit by amount and passes the other columns as they are', () => {
    expect(sortedBy('debit')).toBe('amount');
    expect(sortedBy('credit')).toBe('amount');
    expect(sortedBy('glAccountName')).toBe('glAccountName');
  });
});
