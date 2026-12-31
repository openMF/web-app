/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AuthorizationInboxComponent } from '../authorization-inbox/authorization-inbox.component';
import { AuthorizationRequest, Page } from '../treasury.models';
import { TreasuryService } from '../treasury.service';
import { EXECUTIVE, MAKER, exceptionRequest } from './treasury-exception.fixtures';

describe('Executive inbox', () => {
  let fixture: ComponentFixture<AuthorizationInboxComponent>;
  let pageItems: AuthorizationRequest[];
  let params: Record<string, string>;
  let query: BehaviorSubject<ParamMap>;
  let executive: boolean;
  let api: Record<string, jest.Mock>;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent!;
  const create = () => {
    fixture = TestBed.createComponent(AuthorizationInboxComponent);
    fixture.detectChanges();
  };

  beforeEach(() => {
    pageItems = [exceptionRequest()];
    params = {};
    executive = true;
    const page = () => of({ totalFilteredRecords: pageItems.length, pageItems });
    api = {
      getExceptions: jest.fn(page),
      getAuthorizations: jest.fn(page),
      getCurrencyCodes: jest.fn(() =>
        of([
          'MXN',
          'USD'
        ])
      ),
      getOffices: jest.fn(() => of([{ id: 1, name: 'Head Office' }]))
    };
    TestBed.configureTestingModule({
      imports: [
        AuthorizationInboxComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        provideRouter([]),
        DatePipe,
        { provide: TreasuryService, useValue: api },
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => ({
              userId: EXECUTIVE,
              permissions: [
                'READ_TREASURY',
                'APPROVE_TREASURY_EXCEPTION'
              ]
            })
          }
        },
        {
          provide: ActivatedRoute,
          useFactory: () => {
            query = new BehaviorSubject(convertToParamMap(params));
            return { snapshot: { data: { executive }, queryParamMap: query.value }, queryParamMap: query };
          }
        }
      ]
    });
  });

  it('opens on the exceptions that wait for an executive, one page of them', () => {
    create();
    expect(api.getAuthorizations).not.toHaveBeenCalled();
    expect(api.getExceptions).toHaveBeenCalledTimes(1);
    expect(api.getExceptions).toHaveBeenCalledWith(
      { status: 'PENDING_EXCEPTION' },
      { offset: 0, limit: 25, orderBy: 'submittedAt', sortOrder: 'DESC' }
    );
  });

  it('shows the exceeded limits and the reason of the maker, but no filter for own requests', () => {
    create();
    const cell = element().querySelector('td.mat-column-exception')!.textContent!;
    expect(cell).toContain('TRANSACTION');
    expect(cell).toContain('Agreed with the customer');
    expect(element().querySelector('mat-button-toggle-group')).toBeNull();
    expect(text()).toContain('APPROVE_EXCEPTION');
  });

  it('shows the risk next to the limits, and no status while every row has the same', () => {
    create();
    expect(element().querySelector('td.mat-column-exception mifosx-treasury-status')!.textContent).toContain('RED');
    expect(element().querySelector('td.mat-column-risk')).toBeNull();
    expect(element().querySelector('td.mat-column-status')).toBeNull();
    expect(fixture.componentInstance.sortOptions().map(({ column }) => column)).not.toContain('status');
  });

  it('shows the status of each request in the list of every status', () => {
    params = { status: 'ALL' };
    create();
    expect(element().querySelector('td.mat-column-status')!.textContent).toContain('PENDING_EXCEPTION');
    expect(fixture.componentInstance.sortOptions().map(({ column }) => column)).toContain('status');
  });

  it('keeps the status of earlier rows until the rows of another status arrive', () => {
    const statuses = () =>
      Array.from(element().querySelectorAll('td.mat-column-status')).map((cell) => cell.textContent!.trim());
    const authorized = exceptionRequest({ id: 6, status: 'AUTHORIZED' });
    params = { status: 'ALL' };
    pageItems = [
      exceptionRequest(),
      authorized
    ];
    create();
    const answer = new Subject<Page<AuthorizationRequest>>();
    api.getExceptions.mockReturnValue(answer);
    query.next(convertToParamMap({ status: 'AUTHORIZED' }));
    fixture.detectChanges();
    expect(statuses()).toHaveLength(2);

    answer.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(text()).toContain('treasury.errors.showingEarlier');
    expect(statuses()[0]).toContain('PENDING_EXCEPTION');
    expect(statuses()[1]).toContain('AUTHORIZED');

    api.getExceptions.mockReturnValue(of({ totalFilteredRecords: 1, pageItems: [authorized] }));
    fixture.componentInstance.load();
    fixture.detectChanges();
    expect(element().querySelectorAll('tr.mat-mdc-row')).toHaveLength(1);
    expect(statuses()).toEqual([]);
  });

  it('names the order by status also when every row has the same', async () => {
    params = { status: 'AUTHORIZED', sort: 'status', order: 'asc' };
    pageItems = [exceptionRequest({ status: 'AUTHORIZED' })];
    create();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element().querySelector('td.mat-column-status')).toBeNull();
    expect(element().querySelector('.sort mat-select')!.textContent).toContain('treasury.fields.authorizationStatus');
  });

  it('sends every filter, the order and the page to the server', () => {
    params = {
      reference: 'LOT-1',
      status: 'ALL',
      businessDate: '2026-12-28',
      classification: 'CUSTOMER',
      channel: 'BANORTE',
      currencyCode: 'MXN',
      officeId: '1',
      sort: 'amount',
      order: 'asc',
      page: '2',
      size: '10'
    };
    create();
    expect(api.getExceptions).toHaveBeenCalledWith(
      {
        reference: 'LOT-1',
        status: undefined,
        businessDate: '2026-12-28',
        classification: 'CUSTOMER',
        channel: 'BANORTE',
        currencyCode: 'MXN',
        officeId: '1'
      },
      { offset: 20, limit: 10, orderBy: 'amount', sortOrder: 'ASC' }
    );
  });

  it('offers the statuses that an exception can have', () => {
    create();
    expect(fixture.componentInstance.otherStatuses()).toEqual([
      'ALL',
      'AUTHORIZED',
      'REJECTED',
      'VOIDED'
    ]);
  });

  it.each([
    [
      undefined,
      'PENDING_EXCEPTION'
    ],
    [
      'PENDING_EXCEPTION',
      'PENDING_EXCEPTION'
    ],
    [
      'PENDING_CHECKER',
      'PENDING_CHECKER'
    ]
  ])('names the status it lists when the link asks for %s', async (status, expected) => {
    params = status ? { status } : {};
    create();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getExceptions).toHaveBeenCalledWith({ status: expected }, expect.anything());
    expect(element().querySelector('mat-select[formcontrolname="status"]')!.textContent!.trim()).toBe(expected);
  });

  it('marks a request of the executive as their own', () => {
    pageItems = [exceptionRequest({ maker: { id: EXECUTIVE, username: 'executive', displayName: null } })];
    create();
    expect(text()).toContain('treasury.inbox.own');
    expect(text()).not.toContain('treasury.inbox.review');
  });

  it('says that nothing waits', () => {
    pageItems = [];
    create();
    expect(text()).toContain('treasury.exceptions.empty');
  });

  it('leaves the inbox of the checker as it was', () => {
    executive = false;
    pageItems = [
      exceptionRequest({ status: 'PENDING_CHECKER', maker: { id: MAKER, username: 'maker', displayName: null } })
    ];
    create();
    expect(api.getExceptions).not.toHaveBeenCalled();
    expect(api.getAuthorizations).toHaveBeenCalledWith(
      { status: 'PENDING_CHECKER', submittedByMe: undefined },
      expect.anything()
    );
    expect(element().querySelector('mat-button-toggle-group')).not.toBeNull();
    expect(element().querySelector('.mat-column-exception')).toBeNull();
  });
});
