/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { InvestmentProductService } from '../investment-product.service';
import {
  otherServicingId,
  servicingAccount,
  servicingApplication,
  servicingClientId,
  servicingId,
  servicingReadiness,
  servicingRenewal
} from './investment-management.fixtures';
import { InvestmentManagementService, ServicingPermission } from './investment-management.service';
import { InvestmentPortfolioComponent } from './investment-portfolio.component';
import { InvestmentReferenceStore } from './investment-reference.store';

const cede = { ...servicingApplication, applicationId: otherServicingId, investmentType: 'CEDE' as const };

describe('InvestmentPortfolioComponent', () => {
  let stored: string[];
  let denied: Set<ServicingPermission>;
  let api: Record<string, jest.Mock | ((permission: ServicingPermission) => boolean)>;
  let routeData: BehaviorSubject<object>;
  let clientViewData: { id: number; displayName: string };

  function setup() {
    routeData = new BehaviorSubject({});
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: routeData,
            get snapshot() {
              return {
                paramMap: convertToParamMap({ clientId: String(servicingClientId) }),
                data: { clientViewData }
              };
            }
          }
        },
        { provide: InvestmentManagementService, useValue: api },
        {
          provide: InvestmentProductService,
          useValue: { getNativeFixedDepositProducts: () => of([{ id: 41, name: 'Synthetic Note' }]) }
        },
        {
          provide: InvestmentReferenceStore,
          useValue: {
            list: () => [...stored],
            remember: (_: number, id: string) => (stored = [
                id,
                ...stored.filter((value) => value !== id)
              ]),
            forget: (_: number, id: string) => (stored = stored.filter((value) => value !== id))
          }
        }
      ]
    });
    TestBed.overrideComponent(InvestmentPortfolioComponent, { set: { template: '' } });
    return TestBed.createComponent(InvestmentPortfolioComponent).componentInstance;
  }

  beforeEach(() => {
    stored = [servicingId];
    denied = new Set();
    clientViewData = { id: servicingClientId, displayName: 'Synthetic customer' };
    const applications: Record<string, typeof servicingApplication> = {
      [servicingId]: servicingApplication,
      [otherServicingId]: cede
    };
    api = {
      can: (permission: ServicingPermission) => !denied.has(permission),
      application: jest.fn((id: string, clientId: number) =>
        applications[id] && clientId === servicingClientId
          ? of(applications[id])
          : throwError(() => new Error('Investment.contracting.wrongApplication'))
      ),
      interestReadiness: jest.fn((id: string) => of({ ...servicingReadiness, applicationId: id })),
      renewal: jest.fn((id: string) => of({ ...servicingRenewal, applicationId: id })),
      nativeDeposits: jest.fn(() =>
        of([
          { id: 55, accountNo: '000055', productName: 'Synthetic FD', status: 'Active' },
          { id: 60, accountNo: '000060', productName: 'Other FD', status: 'Active' }
        ])
      )
    };
  });

  it('lists only verified references and counts unlinked native deposits without classifying them', () => {
    const component = setup();
    expect(component.entries()).toHaveLength(1);
    const [entry] = component.entries();
    expect(entry.state).toBe('ready');
    expect(entry.rate).toBe('7.125');
    expect(entry.nativeAccount?.id).toBe(servicingAccount.id);
    expect(component.nativeOwned(entry)).toBe(true);
    expect(component.unclassifiedDeposits()).toBe(1);
    expect(component.productName(entry)).toBe('Synthetic Note');
  });

  it('tracks a reference only after the backend verifies it belongs to the customer', () => {
    stored = [];
    const component = setup();
    component.referenceInput.setValue('not-a-uuid');
    component.track();
    expect(component.referenceInput.hasError('invalidId')).toBe(true);
    expect(api.application).not.toHaveBeenCalled();

    component.referenceInput.setValue('9d9d9d9d-0000-4000-8000-000000000000');
    component.track();
    expect(component.trackError()).toBe('Investment.management.wrongCustomer');
    expect(stored).toEqual([]);

    component.referenceInput.setValue(otherServicingId.toUpperCase());
    component.track();
    expect(component.trackMessage()).toBe('Investment.management.portfolio.tracked');
    expect(stored).toEqual([otherServicingId]);
    expect(component.entries().map((row) => row.applicationId)).toEqual([otherServicingId]);

    component.referenceInput.setValue(otherServicingId);
    component.track();
    expect(component.trackMessage()).toBe('Investment.management.portfolio.alreadyTracked');
  });

  it('searches, filters and sorts without browser arithmetic', () => {
    stored = [
      servicingId,
      otherServicingId
    ];
    const component = setup();
    expect(component.filtered()).toHaveLength(2);
    component.filters.controls.type.setValue('CEDE');
    expect(component.filtered().map((row) => row.applicationId)).toEqual([otherServicingId]);
    component.filters.controls.type.setValue('');
    component.filters.controls.search.setValue('synthetic note');
    expect(component.filtered()).toHaveLength(2);
    component.filters.controls.search.setValue('10000.015');
    expect(component.filtered()).toHaveLength(2);
    component.filters.controls.search.setValue('no-match');
    expect(component.filtered()).toEqual([]);
    component.filters.controls.search.setValue('');
    component.filters.controls.status.setValue('ACTIVE');
    expect(component.filtered()).toHaveLength(2);
    component.onSort({ active: 'type', direction: 'asc' });
    expect(component.filtered()[0].applicationId).toBe(otherServicingId);
    expect(component.statuses()).toEqual([
      'DRAFT',
      'ACTIVE'
    ]);
  });

  it('keeps an entry usable when optional servicing evidence is unavailable', () => {
    (api['renewal'] as jest.Mock).mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    denied.add('interest');
    const component = setup();
    const [entry] = component.entries();
    expect(entry.state).toBe('ready');
    expect(entry.rate).toBeNull();
    expect(entry.evidenceError).toBe('Investment.unavailable');
    expect(api.interestReadiness).not.toHaveBeenCalled();
  });

  it('removes an untracked reference from storage and the list', () => {
    const component = setup();
    component.untrack(component.entries()[0]);
    expect(stored).toEqual([]);
    expect(component.entries()).toEqual([]);
  });

  it('refuses the page without the application permission', () => {
    denied.add('application');
    const component = setup();
    expect(component.routeError()).toBe('Investment.forbidden');
    expect(api.application).not.toHaveBeenCalled();
    expect(api.nativeDeposits).not.toHaveBeenCalled();
  });

  it('refuses a route whose customer does not match the resolved customer', () => {
    clientViewData = { id: 99, displayName: 'Someone else' };
    const component = setup();
    expect(component.routeError()).toBe('Investment.simulator.customerUnverified');
    expect(component.customer()).toBeNull();
    expect(api.application).not.toHaveBeenCalled();
  });

  it('keeps a valid page after removal and clamps one that no longer exists', () => {
    stored = Array.from({ length: 3 }, (_, index) => '0b8f8c1e-6a3b-4f61-9d0e-' + String(index).padStart(12, '0'));
    (api['application'] as jest.Mock).mockImplementation((id: string) =>
      of({ ...servicingApplication, applicationId: id })
    );
    const component = setup();
    component.onPage({ pageIndex: 1, pageSize: 1, length: 3 });
    component.untrack(component.entries()[2]);
    expect(component.pageIndex()).toBe(1);
    expect(component.page().map((row) => row.applicationId)).toEqual([stored[1]]);
    component.untrack(component.entries()[1]);
    expect(component.pageIndex()).toBe(0);
    expect(component.page().map((row) => row.applicationId)).toEqual([stored[0]]);
  });

  it('sorts the card layout through the same sort state as the table', () => {
    const component = setup();
    component.compactSort('principal', '');
    expect(component.sort()).toEqual({ active: 'principal', direction: 'asc' });
    component.compactSort('principal', 'desc');
    expect(component.sort()).toEqual({ active: 'principal', direction: 'desc' });
    component.compactSort('', 'desc');
    expect(component.sort()).toEqual({ active: '', direction: '' });
  });

  it('drops buffered reference loads when the customer scope ends', () => {
    stored = Array.from({ length: 5 }, (_, index) => '0b8f8c1e-6a3b-4f61-9d0e-' + String(index).padStart(12, '0'));
    (api['application'] as jest.Mock).mockImplementation(() => new Subject());
    setup();
    // Three in flight (the concurrency limit), two buffered.
    expect(api.application).toHaveBeenCalledTimes(3);
    routeData.next({});
    // Only the new scope's first three start; the previous scope's buffered references never do.
    expect(api.application).toHaveBeenCalledTimes(6);
  });

  it('paginates the filtered list and resets to the first page on filter changes', () => {
    stored = [
      servicingId,
      otherServicingId
    ];
    const component = setup();
    component.onPage({ pageIndex: 1, pageSize: 1, length: 2 });
    expect(component.page().map((row) => row.applicationId)).toEqual([otherServicingId]);
    component.filters.controls.search.setValue('a');
    expect(component.pageIndex()).toBe(0);
  });
});
