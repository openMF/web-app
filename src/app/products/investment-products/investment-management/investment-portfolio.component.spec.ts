/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { Investment, InvestmentPage, InvestmentQuery } from '../investment-contracting/investment-contracting.models';
import { InvestmentContractingService } from '../investment-contracting/investment-contracting.service';
import {
  otherServicingId,
  servicingClientId,
  servicingId,
  servicingInvestment
} from './investment-management.fixtures';
import { InvestmentManagementService, ServicingPermission } from './investment-management.service';
import { InvestmentPortfolioComponent, PORTFOLIO_FILTER_DELAY } from './investment-portfolio.component';

const draft: Investment = {
  ...servicingInvestment,
  applicationId: otherServicingId,
  productId: 42,
  productName: 'Synthetic CEDE',
  investmentType: 'CEDE',
  lifecycle: 'DRAFT',
  applicationStatus: 'DRAFT',
  fundingStatus: 'NOT_STARTED',
  openingDate: null,
  maturityDate: null,
  nativeAccountId: null,
  nativeAccountNo: null,
  nativeAccountStatus: null,
  fundingTransferId: null
};
const products = [
  { productId: 41, productName: 'Synthetic Note' },
  { productId: 42, productName: 'Synthetic CEDE' }
];

describe('InvestmentPortfolioComponent', () => {
  let denied: Set<ServicingPermission>;
  let list: jest.Mock<Observable<InvestmentPage>, [InvestmentQuery]>;
  let routeData: BehaviorSubject<object>;
  let clientId: number;
  let clientViewData: { id: number; displayName: string };
  let compact: boolean;
  let fixture: ComponentFixture<InvestmentPortfolioComponent>;

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const links = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('td a, li a'));
  const lastQuery = () => list.mock.calls[list.mock.calls.length - 1][0];
  const page = (pageItems: Investment[], totalFilteredRecords = pageItems.length): InvestmentPage => ({
    totalFilteredRecords,
    pageItems,
    products
  });

  function setup() {
    routeData = new BehaviorSubject({});
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: routeData,
            get snapshot() {
              return { paramMap: convertToParamMap({ clientId: String(clientId) }), data: { clientViewData } };
            }
          }
        },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: compact }) } },
        {
          provide: InvestmentManagementService,
          useValue: { can: (permission: ServicingPermission) => !denied.has(permission) }
        },
        { provide: InvestmentContractingService, useValue: { list } }
      ]
    });
    fixture = TestBed.createComponent(InvestmentPortfolioComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }
  function settle() {
    tick(PORTFOLIO_FILTER_DELAY);
    fixture.detectChanges();
  }

  beforeEach(() => {
    denied = new Set();
    compact = false;
    clientId = servicingClientId;
    clientViewData = { id: servicingClientId, displayName: 'Synthetic customer' };
    list = jest.fn((_: InvestmentQuery) =>
      of(
        page([
          servicingInvestment,
          draft
        ])
      )
    );
  });

  it('lists the customer investments from the backend without any reference entry', () => {
    const component = setup();
    expect(list).toHaveBeenCalledTimes(1);
    expect(lastQuery()).toEqual({
      clientId: servicingClientId,
      search: '',
      maturityFrom: '',
      maturityTo: '',
      orderBy: 'createdAtUtc',
      sortOrder: 'DESC',
      offset: 0,
      limit: 10
    });
    expect(component.total()).toBe(2);
    expect(component.products()).toEqual(products);
    const [
      opened,
      unopened
    ] = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tr.mat-mdc-row'));
    for (const value of [
      servicingId,
      'Synthetic Note',
      '10,000.015 USD',
      '7.125 %',
      '2026-11-19',
      '2027-02-17',
      '000000018'
    ]) expect(opened.textContent).toContain(value);
    expect(unopened.textContent).toContain(otherServicingId);
    expect(fixture.nativeElement.querySelector('input[formcontrolname="reference"]')).toBeNull();
  });

  it('resumes drafts, reviews submitted applications and opens the investment account', () => {
    list.mockReturnValue(
      of(
        page([
          servicingInvestment,
          draft,
          { ...draft, lifecycle: 'PENDING_AUTHORIZATION', applicationStatus: 'PENDING_AUTHORIZATION' }
        ])
      )
    );
    setup();
    expect(
      links().map((link) => [
        link.getAttribute('href'),
        link.textContent?.trim()
      ])
    ).toEqual([
      [
        `/clients/7/investments/${servicingId}`,
        'Investment.management.portfolio.open'
      ],
      [
        `/clients/7/investment-contracting/${otherServicingId}`,
        'Investment.contracting.resume'
      ],
      [
        `/clients/7/investment-contracting/${otherServicingId}`,
        'Investment.contracting.review'
      ]
    ]);
  });

  it('sends every filter to the backend once the entries settle and returns to the first page', fakeAsync(() => {
    const component = setup();
    component.onPage({ pageIndex: 2, pageSize: 5, length: 20 });
    fixture.detectChanges();
    expect(lastQuery()).toMatchObject({ offset: 10, limit: 5 });

    const calls = list.mock.calls.length;
    component.filters.controls.search.setValue(' 0000 ');
    component.filters.patchValue({
      type: 'CEDE',
      status: 'DRAFT',
      product: 42,
      from: '2027-01-01',
      through: '2027-12-31'
    });
    expect(list).toHaveBeenCalledTimes(calls);
    settle();
    expect(list).toHaveBeenCalledTimes(calls + 1);
    expect(lastQuery()).toMatchObject({
      search: '0000',
      investmentType: 'CEDE',
      status: ['DRAFT'],
      productId: 42,
      maturityFrom: '2027-01-01',
      maturityTo: '2027-12-31',
      offset: 0,
      limit: 5
    });
  }));

  it('does not query an inverted maturity range', fakeAsync(() => {
    const component = setup();
    component.filters.patchValue({ from: '2027-12-31', through: '2027-01-01' });
    settle();
    expect(list).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Investment.management.portfolio.rangeInvalid');
    expect(text()).not.toContain('Investment.management.portfolio.noMatches');
  }));

  it('sorts through the backend from the table and the card layout', () => {
    const component = setup();
    component.onSort({ active: 'maturityDate', direction: 'asc' });
    fixture.detectChanges();
    expect(lastQuery()).toMatchObject({ orderBy: 'maturityDate', sortOrder: 'ASC' });
    component.compactSort('productName', '');
    expect(component.sort()).toEqual({ active: 'productName', direction: 'asc' });
    component.compactSort('productName', 'desc');
    fixture.detectChanges();
    expect(lastQuery()).toMatchObject({ orderBy: 'productName', sortOrder: 'DESC' });
    component.compactSort('', 'desc');
    fixture.detectChanges();
    expect(component.sort()).toEqual({ active: '', direction: '' });
    expect(lastQuery()).toMatchObject({ orderBy: 'createdAtUtc', sortOrder: 'DESC' });
  });

  it('distinguishes no investments, no matches and a failed read', fakeAsync(() => {
    list.mockReturnValue(of(page([])));
    const component = setup();
    expect(text()).toContain('Investment.management.portfolio.empty');

    component.filters.controls.search.setValue('nothing');
    settle();
    expect(text()).toContain('Investment.management.portfolio.noMatches');

    list.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    component.refresh();
    fixture.detectChanges();
    expect(text()).toContain('Investment.unavailable');
    expect(text()).not.toContain('Investment.management.portfolio.noMatches');
    expect(text()).not.toContain('Investment.management.portfolio.empty');

    list.mockReturnValue(of(page([servicingInvestment])));
    component.refresh();
    fixture.detectChanges();
    expect(text()).toContain(servicingId);
  }));

  it('does not call the portfolio empty before the backend answered', () => {
    const answers = new Subject<InvestmentPage>();
    list.mockReturnValue(answers);
    const component = setup();
    expect(text()).not.toContain('Investment.management.portfolio.empty');
    answers.next(page([]));
    fixture.detectChanges();
    expect(text()).toContain('Investment.management.portfolio.empty');

    list.mockReturnValue(new Subject<InvestmentPage>());
    component.refresh();
    fixture.detectChanges();
    expect(text()).not.toContain('Investment.management.portfolio.empty');
    expect((fixture.nativeElement as HTMLElement).querySelector('table')).toBeNull();
  });

  it('reports a missing permission as such, never as an empty portfolio', () => {
    denied.add('application');
    const component = setup();
    expect(component.routeError()).toBe('Investment.forbidden');
    expect(list).not.toHaveBeenCalled();
    expect(text()).not.toContain('Investment.management.portfolio.empty');
  });

  it('refuses a route whose customer does not match the resolved customer', () => {
    clientViewData = { id: 99, displayName: 'Someone else' };
    const component = setup();
    expect(component.routeError()).toBe('Investment.simulator.customerUnverified');
    expect(component.customer()).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it('drops a late answer for the previous customer', () => {
    const late = new Subject<InvestmentPage>();
    list.mockReturnValue(late);
    const component = setup();
    list.mockReturnValue(of(page([])));
    clientId = 8;
    clientViewData = { id: 8, displayName: 'Another customer' };
    routeData.next({});
    fixture.detectChanges();
    late.next(page([servicingInvestment]));
    fixture.detectChanges();
    expect(lastQuery().clientId).toBe(8);
    expect(component.rows()).toEqual([]);
    expect(text()).not.toContain(servicingId);
  });

  it('goes back to the last existing page when the open one was emptied', () => {
    const component = setup();
    list.mockImplementation(({ offset }) => of(page(offset ? [] : [servicingInvestment], 1)));
    component.onPage({ pageIndex: 1, pageSize: 10, length: 11 });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(component.pageIndex()).toBe(0);
    expect(component.rows()).toEqual([servicingInvestment]);
  });

  it('shows the same facts and actions as cards on narrow screens', () => {
    compact = true;
    setup();
    expect(fixture.nativeElement.querySelector('table')).toBeNull();
    const card = (fixture.nativeElement as HTMLElement).querySelector('li')?.textContent;
    for (const value of [
      servicingId,
      'Synthetic Note',
      '10,000.015 USD',
      '000000055',
      '000000018'
    ]) expect(card).toContain(value);
    expect(links()).toHaveLength(2);
  });

  it('offers preparation only to users who may create applications', () => {
    denied.add('createApplication');
    setup();
    expect(text()).not.toContain('Investment.management.portfolio.prepare');
  });
});
