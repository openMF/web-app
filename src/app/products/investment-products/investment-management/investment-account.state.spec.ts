/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { InvestmentApplication } from '../investment-contracting/investment-contracting.models';
import { InvestmentAccountState } from './investment-account.state';
import {
  otherServicingId,
  servicingAccount,
  servicingApplication,
  servicingClientId,
  servicingId,
  servicingMaturity,
  servicingReadiness,
  servicingRenewal
} from './investment-management.fixtures';
import { InvestmentManagementService, ServicingPermission } from './investment-management.service';
import {
  InvestmentReferenceStore,
  InvestmentRequestKeyStore,
  MAX_TRACKED_REFERENCES
} from './investment-reference.store';

describe('InvestmentAccountState', () => {
  let state: InvestmentAccountState;
  let denied: Set<ServicingPermission>;
  let applications: Record<string, () => Observable<InvestmentApplication>>;
  let api: {
    can: (permission: ServicingPermission) => boolean;
    application: jest.Mock;
    interestReadiness: jest.Mock;
    renewal: jest.Mock;
    maturityStatus: jest.Mock;
  };
  let remembered: [
    number,
    string
  ][];

  beforeEach(() => {
    denied = new Set();
    remembered = [];
    applications = { [servicingId]: () => of(servicingApplication) };
    api = {
      can: (permission) => !denied.has(permission),
      application: jest.fn((id: string, clientId: number) =>
        clientId === servicingClientId && applications[id]
          ? applications[id]()
          : throwError(() => new Error('Investment.contracting.wrongApplication'))
      ),
      interestReadiness: jest.fn(() => of(servicingReadiness)),
      renewal: jest.fn(() => of(servicingRenewal)),
      maturityStatus: jest.fn(() => of(servicingMaturity))
    };
    TestBed.configureTestingModule({
      providers: [
        InvestmentAccountState,
        { provide: InvestmentManagementService, useValue: api },
        {
          provide: InvestmentReferenceStore,
          useValue: {
            remember: (clientId: number, id: string) =>
              remembered.push([
                clientId,
                id
              ])
          }
        }
      ]
    });
    state = TestBed.inject(InvestmentAccountState);
  });

  it('verifies customer ownership before reading BE-06, BE-07 and BE-08 evidence', () => {
    state.open(servicingClientId, servicingId);
    expect(api.application).toHaveBeenCalledWith(servicingId, servicingClientId);
    expect(state.verifiedId()).toBe(servicingId);
    expect(state.epoch()).toBe(1);
    expect(state.interest().value).toBe(servicingReadiness);
    expect(state.maturityDate()).toBe(servicingAccount.maturityDate);
    expect(state.businessDate()).toBe('2026-12-02');
    expect(remembered).toEqual([[
        servicingClientId,
        servicingId
      ]]);
  });

  it('never requests servicing evidence for an application owned by another customer', () => {
    state.open(8, servicingId);
    expect(state.application().error).toBe('Investment.management.wrongCustomer');
    expect(state.verifiedId()).toBeNull();
    expect(api.interestReadiness).not.toHaveBeenCalled();
    expect(api.renewal).not.toHaveBeenCalled();
    expect(api.maturityStatus).not.toHaveBeenCalled();
    expect(remembered).toEqual([]);
  });

  it('marks each evidence source denied without requesting it when the permission is missing', () => {
    denied = new Set([
      'renewal',
      'maturity'
    ]);
    state.open(servicingClientId, servicingId);
    expect(state.renewal().denied).toBe(true);
    expect(state.maturity().denied).toBe(true);
    expect(api.renewal).not.toHaveBeenCalled();
    expect(api.maturityStatus).not.toHaveBeenCalled();
    expect(state.interest().value).toBe(servicingReadiness);
  });

  it('denies the page without any request when the application permission is missing', () => {
    denied.add('application');
    state.open(servicingClientId, servicingId);
    expect(state.application().denied).toBe(true);
    expect(api.application).not.toHaveBeenCalled();
  });

  it('keeps each source independent when one backend API is unavailable', () => {
    api.maturityStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    api.renewal.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    state.open(servicingClientId, servicingId);
    expect(state.maturity().error).toBe('Investment.unavailable');
    expect(state.renewal().error).toBe('Investment.notFound');
    expect(state.interest().value).toBe(servicingReadiness);
  });

  it('discards a stale application read after switching investments', () => {
    const slow = new Subject<InvestmentApplication>();
    applications[servicingId] = () => slow;
    applications[otherServicingId] = () => of({ ...servicingApplication, applicationId: otherServicingId });
    state.open(servicingClientId, servicingId);
    state.open(servicingClientId, otherServicingId);
    slow.next(servicingApplication);
    expect(state.verifiedId()).toBe(otherServicingId);
    expect(api.interestReadiness).toHaveBeenCalledTimes(1);
    expect(api.interestReadiness).toHaveBeenCalledWith(otherServicingId);
  });

  it('merges backend blockers without duplicates and never derives maturity from the term', () => {
    api.interestReadiness.mockReturnValue(of({ ...servicingReadiness, nativeAccount: null }));
    api.maturityStatus.mockReturnValue(of({ ...servicingMaturity, nativeMaturityDate: null }));
    state.open(servicingClientId, servicingId);
    expect(state.blockers()).toEqual([
      'TAX_INTEGRATION_UNVERIFIED',
      'ACCOUNTING_INTEGRATION_UNVERIFIED',
      'RENEWAL_RATE_APPLICATION_UNVERIFIED',
      'MATURITY_NOT_DUE'
    ]);
    expect(state.maturityDate()).toBeNull();
  });

  it('refresh re-verifies the application and bumps the evidence epoch', () => {
    state.open(servicingClientId, servicingId);
    state.refresh();
    expect(api.application).toHaveBeenCalledTimes(2);
    expect(state.epoch()).toBe(2);
  });
});

describe('InvestmentReferenceStore', () => {
  let credentials: { userId: number; rememberMe: boolean } | null;
  let tenant: string;
  let store: InvestmentReferenceStore;
  // The stores use sessionStorage when rememberMe is false. A map holds the data of the sessionStorage mock.
  let entries: Map<string, string>;
  const storageKey = 'mifosXInvestmentReferences:default:1:7';

  beforeEach(() => {
    entries = new Map();
    (sessionStorage.getItem as jest.Mock).mockImplementation((key: string) => entries.get(key) ?? null);
    (sessionStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) => entries.set(key, value));
    (sessionStorage.removeItem as jest.Mock).mockImplementation((key: string) => entries.delete(key));
    credentials = { userId: 1, rememberMe: false };
    tenant = 'default';
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } },
        {
          provide: SettingsService,
          useValue: {
            get tenantIdentifier() {
              return tenant;
            }
          }
        }
      ]
    });
    store = TestBed.inject(InvestmentReferenceStore);
  });
  afterEach(() => {
    (sessionStorage.getItem as jest.Mock).mockReset();
    (sessionStorage.setItem as jest.Mock).mockReset();
    (sessionStorage.removeItem as jest.Mock).mockReset();
  });

  it('partitions references by tenant, user and customer', () => {
    store.remember(7, servicingId);
    expect(entries.get(storageKey)).toBe(JSON.stringify([servicingId]));
    expect(store.list(7)).toEqual([servicingId]);
    expect(store.list(8)).toEqual([]);
    tenant = 'other';
    expect(store.list(7)).toEqual([]);
    tenant = 'default';
    credentials = { userId: 2, rememberMe: false };
    expect(store.list(7)).toEqual([]);
  });

  it('keeps the newest reference first and removes the key when the list is empty', () => {
    store.remember(7, servicingId);
    store.remember(7, otherServicingId);
    store.remember(7, servicingId);
    expect(store.list(7)).toEqual([
      servicingId,
      otherServicingId
    ]);
    store.forget(7, servicingId);
    store.forget(7, otherServicingId);
    expect(entries.has(storageKey)).toBe(false);
  });

  it('ignores invalid identifiers, tampered storage and anonymous sessions', () => {
    store.remember(7, 'not-a-uuid');
    expect(store.list(7)).toEqual([]);
    entries.set(
      storageKey,
      JSON.stringify([
        servicingId,
        '../../admin',
        42
      ])
    );
    expect(store.list(7)).toEqual([servicingId]);
    entries.set(storageKey, '{broken');
    expect(store.list(7)).toEqual([]);
    credentials = null;
    store.remember(7, servicingId);
    expect(store.list(7)).toEqual([]);
  });

  it('caps the tracked references', () => {
    const ids = Array.from(
      { length: MAX_TRACKED_REFERENCES + 5 },
      (_, index) => '0b8f8c1e-6a3b-4f61-9d0e-' + index.toString(16).padStart(12, '0')
    );
    ids.forEach((id) => store.remember(7, id));
    expect(store.list(7)).toHaveLength(MAX_TRACKED_REFERENCES);
    expect(store.list(7)[0]).toBe(ids.at(-1));
  });

  it('survives storage that refuses writes', () => {
    (sessionStorage.setItem as jest.Mock).mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => store.remember(7, servicingId)).not.toThrow();
    expect(store.list(7)).toEqual([]);
  });
});

describe('InvestmentRequestKeyStore', () => {
  let credentials: { userId: number; rememberMe: boolean } | null;
  let tenant: string;
  let store: InvestmentRequestKeyStore;
  let entries: Map<string, string>;
  const storageKey = `mifosXInvestmentRequestKeys:default:1:${servicingId}:RENEWAL_PREPARE`;

  beforeEach(() => {
    entries = new Map();
    (sessionStorage.getItem as jest.Mock).mockImplementation((key: string) => entries.get(key) ?? null);
    (sessionStorage.setItem as jest.Mock).mockImplementation((key: string, value: string) => entries.set(key, value));
    (sessionStorage.removeItem as jest.Mock).mockImplementation((key: string) => entries.delete(key));
    credentials = { userId: 1, rememberMe: false };
    tenant = 'default';
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => credentials } },
        {
          provide: SettingsService,
          useValue: {
            get tenantIdentifier() {
              return tenant;
            }
          }
        }
      ]
    });
    store = TestBed.inject(InvestmentRequestKeyStore);
  });
  afterEach(() => {
    (sessionStorage.getItem as jest.Mock).mockReset();
    (sessionStorage.setItem as jest.Mock).mockReset();
    (sessionStorage.removeItem as jest.Mock).mockReset();
  });

  it('keeps one unresolved key per tenant, user, application and action until cleared', () => {
    const renewal = store.slot(servicingId, 'RENEWAL_PREPARE');
    renewal.set('fe04-aaaa');
    expect(entries.get(storageKey)).toBe('fe04-aaaa');
    expect(store.slot(servicingId, 'RENEWAL_PREPARE').get()).toBe('fe04-aaaa');
    expect(store.slot(servicingId, 'MATURITY_RECONCILE').get()).toBeNull();
    expect(store.slot(otherServicingId, 'RENEWAL_PREPARE').get()).toBeNull();
    tenant = 'other';
    expect(renewal.get()).toBeNull();
    tenant = 'default';
    credentials = { userId: 2, rememberMe: false };
    expect(renewal.get()).toBeNull();
    credentials = { userId: 1, rememberMe: false };
    renewal.clear();
    expect(entries.has(storageKey)).toBe(false);
    expect(renewal.get()).toBeNull();
  });

  it('ignores a stored value that is not a valid Idempotency-Key', () => {
    entries.set(storageKey, 'not a key');
    expect(store.slot(servicingId, 'RENEWAL_PREPARE').get()).toBeNull();
  });

  it('keeps the key in memory when storage refuses writes', () => {
    (sessionStorage.setItem as jest.Mock).mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const reconcile = store.slot(servicingId, 'MATURITY_RECONCILE');
    expect(() => reconcile.set('fe04-bbbb')).not.toThrow();
    expect(store.slot(servicingId, 'MATURITY_RECONCILE').get()).toBe('fe04-bbbb');
    reconcile.clear();
    expect(reconcile.get()).toBeNull();
  });
});
