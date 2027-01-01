/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Subject, of } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountingService } from '../accounting.service';
import { SearchJournalEntryComponent } from './search-journal-entry.component';

describe('SearchJournalEntryComponent entry type filter', () => {
  let component: SearchJournalEntryComponent;
  /** The entrySource of each request, in order. */
  let requested: string[];

  const choose = (value: string) => {
    component.entryTypeFilter.setValue(value);
    jest.advanceTimersByTime(500);
  };
  const lastRequested = () => requested[requested.length - 1];

  beforeEach(() => {
    jest.useFakeTimers();
    requested = [];
    const accountingService = {
      getJournalEntries: (filters: { type: string; value: string }[]) => {
        requested.push(filters.find(({ type }) => type === 'entrySource').value);
        return of({ totalFilteredRecords: 0, pageItems: [] });
      }
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AccountingService, useValue: accountingService },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, businessDate: new Date() }
        },
        { provide: Dates, useValue: { formatDate: (date: Date) => String(date) } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ offices: [], glAccounts: [] }),
            snapshot: { queryParamMap: convertToParamMap({}) }
          }
        },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new SearchJournalEntryComponent());
    component.sort = { sortChange: new Subject(), direction: '' } as any;
    component.paginator = { page: new Subject(), pageIndex: 0, pageSize: 10 } as any;
    component.ngOnInit();
    component.ngAfterViewInit();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('requests the entries of the chosen source, and all of them at first', () => {
    expect(lastRequested()).toBe('');

    const sources = component.entryTypeFilterData.map(({ value }) => {
      choose(value);
      return lastRequested();
    });

    expect(sources).toEqual([
      '',
      'MANUAL',
      'SYSTEM'
    ]);
  });

  it('requests all entries again after Reset Filters', () => {
    choose('MANUAL');

    component.resetFilters();
    jest.advanceTimersByTime(500);

    expect(lastRequested()).toBe('');
  });

  it('requests all entries again after the chip is removed', () => {
    choose('SYSTEM');

    component.activeFilters.find(({ key }) => key === 'entryType').onClear();
    jest.advanceTimersByTime(500);

    expect(lastRequested()).toBe('');
  });

  it('sends no request when the page is left before the delay ends', () => {
    component.entryTypeFilter.setValue('MANUAL');
    const before = requested.length;

    TestBed.resetTestingModule();
    jest.advanceTimersByTime(500);

    expect(requested.length).toBe(before);
  });
});
