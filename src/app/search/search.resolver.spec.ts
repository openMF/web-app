/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

import { SearchService } from './search.service';
import { SearchResolver } from './search.resolver';

describe('SearchResolver', () => {
  let resolver: SearchResolver;
  let searchService: jest.Mocked<SearchService>;

  const routeWithQuery = (query: string | string[]) =>
    ({ queryParamMap: convertToParamMap({ query }) }) as unknown as ActivatedRouteSnapshot;

  beforeEach(() => {
    searchService = {
      getSearchResults: jest.fn(() => of([])),
      getJournalEntriesByTransactionId: jest.fn(() => of({ pageItems: [] }))
    } as any;

    TestBed.configureTestingModule({
      providers: [
        SearchResolver,
        { provide: SearchService, useValue: searchService }
      ]
    });

    resolver = TestBed.inject(SearchResolver);
  });

  it('searches without the spaces around the query', () => {
    resolver.resolve(routeWithQuery(' 000000001 ')).subscribe();

    expect(searchService.getSearchResults).toHaveBeenCalledWith('000000001', expect.any(String));
    expect(searchService.getJournalEntriesByTransactionId).toHaveBeenCalledWith('000000001');
  });

  it('uses the first query when the query param is repeated in the url', () => {
    resolver
      .resolve(
        routeWithQuery([
          '123',
          '456'
        ])
      )
      .subscribe();

    expect(searchService.getSearchResults).toHaveBeenCalledWith('123', expect.any(String));
  });

  it('returns no results and does not search when the query is only spaces', () => {
    const emitted: any[] = [];

    resolver.resolve(routeWithQuery('   ')).subscribe((results) => emitted.push(results));

    expect(emitted).toEqual([{ entities: [], journalEntries: [] }]);
    expect(searchService.getSearchResults).not.toHaveBeenCalled();
    expect(searchService.getJournalEntriesByTransactionId).not.toHaveBeenCalled();
  });
});
