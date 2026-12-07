/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PageLoaderComponent } from 'app/shared/page-loader/page-loader.component';
import { LoansComponent } from './loans.component';
import { LoansService } from './loans.service';

const loan = (id: number, status: object = { id: 300, active: true, value: 'Active' }) => ({
  id,
  status,
  clientName: `Synthetic Borrower ${id}`,
  clientId: id,
  clientOfficeId: (id % 2) + 1,
  loanProductId: (id % 2) + 1,
  principal: 1534.75,
  currency: { code: 'USD' }
});

const pageOf = (pageItems: ReturnType<typeof loan>[], totalFilteredRecords: number) => ({
  pageItems,
  totalFilteredRecords
});

describe('LoansComponent listing', () => {
  let fixture: ComponentFixture<LoansComponent>;
  let component: LoansComponent;
  let getLoansPage: jest.Mock<(offset: number, limit: number) => Observable<any>>;

  beforeEach(async () => {
    getLoansPage = jest.fn(() => of(pageOf([], 0)));
    await TestBed.configureTestingModule({
      imports: [
        LoansComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideAnimationsAsync(),
        provideRouter([]),
        {
          provide: LoansService,
          useValue: {
            getLoansPage,
            getOffices: () => of([]),
            getLoanProducts: () => of([]),
            getLoanDataTables: () => of([])
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId: 1, permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();
    fixture = TestBed.createComponent(LoansComponent);
    component = fixture.componentInstance;
  });

  it('renders an ordered prefix while its next page is still in flight', () => {
    const later = new Subject<any>();
    const first = Array.from({ length: 50 }, (_, index) => loan(index + 1, index === 4 ? { id: 600 } : undefined));
    getLoansPage.mockImplementation((offset) => (offset === 0 ? of(pageOf(first, 51)) : later));

    fixture.detectChanges();

    expect(component.pagedLoans).toHaveLength(49);
    expect(getLoansPage).toHaveBeenNthCalledWith(1, 0, 50);
    expect(getLoansPage).toHaveBeenNthCalledWith(2, 50, 500);
    expect(component.dataComplete).toBe(false);
    expect(component.pageLoading).toBe(true);
    later.next(pageOf([loan(51)], 51));
    later.complete();
    expect(component.pagedLoans).toHaveLength(50);
    expect(component.dataComplete).toBe(true);
    expect(component.totalRows).toBe(50);
  });

  it('requests one visible page when the initial rows fill it', () => {
    const rows = Array.from({ length: 50 }, (_, index) => loan(index + 1));
    getLoansPage.mockReturnValue(of(pageOf(rows, 45000)));

    fixture.detectChanges();

    expect(getLoansPage).toHaveBeenCalledTimes(1);
    expect(getLoansPage).toHaveBeenCalledWith(0, 50);
    expect(component.pagedLoans).toHaveLength(50);
    expect(component.pageLoading).toBe(false);
    expect(component.dataComplete).toBe(false);
  });

  it('uses backend counts and requests a direct offset for unfiltered all-status navigation', () => {
    getLoansPage.mockImplementation((offset, limit) =>
      of(
        pageOf(
          Array.from({ length: limit }, (_, index) => loan(offset + index + 1)),
          250
        )
      )
    );
    component.showClosedAccounts = true;
    fixture.detectChanges();

    expect(component.dataComplete).toBe(true);
    expect(component.totalRows).toBe(250);
    component.goToPage(4);
    expect(getLoansPage.mock.calls).toEqual([
      [
        0,
        50
      ],
      [
        200,
        50
      ]
    ]);
    expect(component.pagedLoans[0].id).toBe(201);
  });

  it('preserves the closed, withdrawn and rejected exclusions and includes pending and overpaid loans', () => {
    const statuses = [
      { id: 400 },
      { id: 500 },
      { id: 600 },
      { id: 601 },
      { id: 602 },
      { pendingApproval: true },
      { waitingForDisbursal: true },
      { overpaid: true },
      { active: true }
    ];
    getLoansPage.mockReturnValue(
      of(
        pageOf(
          statuses.map((status, index) => loan(index + 1, status)),
          statuses.length
        )
      )
    );
    fixture.detectChanges();

    expect(component.pagedLoans.map(({ id }) => id)).toEqual([
      6,
      7,
      8,
      9
    ]);
    component.toggleShowClosed();
    expect(component.pagedLoans).toHaveLength(statuses.length);
  });

  it('rejects a duplicate across offsets and keeps the verified prefix visibly incomplete', () => {
    const first = Array.from({ length: 50 }, (_, index) => loan(index + 1, index === 0 ? { id: 600 } : undefined));
    getLoansPage.mockImplementation((offset) => of(pageOf(offset === 0 ? first : [loan(1)], 51)));
    fixture.detectChanges();

    expect(component.loadError).toBe(true);
    expect(component.dataComplete).toBe(false);
    expect(component.pagedLoans).toHaveLength(49);
    expect(component.canExport).toBe(false);
  });

  it('recovers from an initial failure and only then shows an authoritative empty state', () => {
    getLoansPage.mockReturnValueOnce(throwError(() => new Error('Failed first page')));
    fixture.detectChanges();
    expect(component.loadError).toBe(true);
    expect(component.dataComplete).toBe(false);

    component.retryLoans();
    expect(component.loadError).toBe(false);
    expect(component.dataComplete).toBe(true);
    expect(component.totalRows).toBe(0);
  });

  it('cancels obsolete requests on filter changes and destruction', () => {
    const first = new Subject<any>();
    const second = new Subject<any>();
    getLoansPage.mockReturnValueOnce(first).mockReturnValueOnce(second);

    fixture.detectChanges();
    component.onOfficeChange(1);
    expect(first.observed).toBe(false);
    expect(second.observed).toBe(true);
    first.next(pageOf([loan(1)], 1));
    expect(component.pagedLoans).toHaveLength(0);
    fixture.destroy();
    expect(second.observed).toBe(false);
  });

  it('sorts across all pages even when the first page already has enough matches', () => {
    getLoansPage.mockImplementation((offset, limit) =>
      of(
        pageOf(
          Array.from({ length: Math.min(limit, 150 - offset) }, (_, index) => loan(index + offset + 1)),
          150
        )
      )
    );
    fixture.detectChanges();

    component.setSort('borrower');
    component.setSort('borrower');

    expect(getLoansPage.mock.calls).toEqual([
      [
        0,
        50
      ],
      [
        50,
        500
      ]
    ]);
    expect(component.totalRows).toBe(150);
    expect(component.pagedLoans[0].id).toBe(150);
  });
});
