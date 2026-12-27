/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { InvestmentEntries, InvestmentEntriesStore } from './investment-entries.store';

describe('InvestmentEntriesStore', () => {
  const entries: InvestmentEntries = {
    productId: 41,
    investmentAmount: '10000.01',
    termDays: 90,
    requestedStartDate: '2026-11-19',
    automaticReinvestment: false,
    requestedReinvestmentCount: 0
  };
  let credentials: { userId: number } | null;
  let authenticated: BehaviorSubject<boolean>;
  let settings: { server: string; tenantIdentifier: string };
  let store: InvestmentEntriesStore;

  beforeEach(() => {
    credentials = { userId: 3 };
    authenticated = new BehaviorSubject(true);
    settings = { server: 'https://synthetic.test', tenantIdentifier: 'default' };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => credentials, isAuthenticated$: authenticated }
        },
        { provide: SettingsService, useValue: settings }
      ]
    });
    store = TestBed.inject(InvestmentEntriesStore);
  });

  it('hands the entries back once', () => {
    store.keep(7, entries);
    expect(store.take(7)).toEqual(entries);
    expect(store.take(7)).toBeNull();
  });

  it.each([
    [
      'customer',
      () => {}
    ],
    [
      'user',
      () => (credentials = { userId: 4 })
    ],
    [
      'tenant',
      () => (settings.tenantIdentifier = 'other')
    ],
    [
      'server',
      () => (settings.server = 'https://other.test')
    ]
  ])('never hands them to another %s', (scope, change) => {
    store.keep(7, entries);
    change();
    expect(store.take(scope === 'customer' ? 8 : 7)).toBeNull();
  });

  it('discards them on sign-out, also when the same user signs in again', () => {
    store.keep(7, entries);
    authenticated.next(false);
    authenticated.next(true);
    expect(store.take(7)).toBeNull();
  });

  it('writes nothing to browser storage', () => {
    const local = jest.spyOn(localStorage, 'setItem');
    const session = jest.spyOn(sessionStorage, 'setItem');
    local.mockClear();
    session.mockClear();
    store.keep(7, entries);
    expect(local).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
  });
});
