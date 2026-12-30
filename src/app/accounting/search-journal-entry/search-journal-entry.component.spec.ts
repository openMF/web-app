/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { DatePipe } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AccountingService } from 'app/accounting/accounting.service';
import { SettingsService } from 'app/settings/settings.service';
import { SearchJournalEntryComponent } from './search-journal-entry.component';

describe('SearchJournalEntryComponent filters', () => {
  let component: SearchJournalEntryComponent;
  let getJournalEntries: jest.Mock;

  /** The value of one filter as the page would send it, or undefined when the page does not send it. */
  const sentFilter = (type: string) =>
    component.filterJournalEntriesBy.find((filter: any) => filter.type === type)?.value;

  beforeEach(() => {
    getJournalEntries = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} }, queryParams: of({}), data: of({}) } },
        {
          provide: AccountingService,
          useValue: { getOffices: jest.fn(() => of([])), getGlAccounts: jest.fn(() => of([])) }
        },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'yyyy-MM-dd', language: { code: 'en' }, businessDate: new Date(2027, 0, 1) }
        },
        { provide: TranslateService, useValue: { instant: (key: string) => key, get: (key: string) => of(key) } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new SearchJournalEntryComponent());
    component.paginator = { pageIndex: 0, pageSize: 10, page: new Subject() } as any;
    component.sort = { direction: '', active: '', sortChange: new Subject() } as any;
    component.ngAfterViewInit();
    component.dataSource = { getJournalEntries } as any;
  });

  it('offers the entry source values Fineract accepts', () => {
    expect(component.entryTypeFilterData.map((filter: any) => filter.value)).toEqual([
      '',
      'MANUAL',
      'SYSTEM'
    ]);
  });

  it('asks for system entries only, and never sends manualEntriesOnly', fakeAsync(() => {
    component.entryTypeFilter.setValue('SYSTEM');
    tick(500);

    expect(sentFilter('entrySource')).toBe('SYSTEM');
    // manualEntriesOnly=false means "no filter" to Fineract, so system entries used to come back with the
    // manual ones mixed in.
    expect(sentFilter('manualEntriesOnly')).toBeUndefined();
    expect(getJournalEntries).toHaveBeenCalled();
  }));

  it('clears the entry source filter when the filters are reset', fakeAsync(() => {
    component.entryTypeFilter.setValue('MANUAL');
    tick(500);
    expect(sentFilter('entrySource')).toBe('MANUAL');

    component.resetFilters();
    tick(500);

    // The field showed All while the request still asked for manual entries only.
    expect(component.entryTypeFilter.value).toBe('');
    expect(sentFilter('entrySource')).toBe('');
  }));

  it('clears the entry source filter from the chip above the table', fakeAsync(() => {
    component.entryTypeFilter.setValue('MANUAL');
    tick(500);
    expect(sentFilter('entrySource')).toBe('MANUAL');

    const chip = component.activeFilters.find((filter) => filter.key === 'entryType');
    expect(chip).toBeDefined();
    chip.onClear();
    tick(500);

    // The chip only sets the field's value, which raises no selection change.
    expect(component.entryTypeFilter.value).toBe('');
    expect(sentFilter('entrySource')).toBe('');
  }));
});
