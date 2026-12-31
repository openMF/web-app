/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Params, Router, convertToParamMap } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, Subject, throwError, Observable } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { ClientsService } from 'app/clients/clients.service';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoansService } from 'app/loans/loans.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AlertService } from 'app/core/alert/alert.service';
import { environment } from 'environments/environment';
import { map } from 'rxjs/operators';
import { DatePipe } from '@angular/common';
import { provideNativeDateAdapter } from '@angular/material/core';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import {
  faArrowDown,
  faArrowRight,
  faArrowUp,
  faCircle,
  faExchangeAlt,
  faEye,
  faFilter,
  faLock,
  faLockOpen,
  faPercent,
  faReceipt,
  faTableCells,
  faTimes,
  faUndo
} from '@fortawesome/free-solid-svg-icons';
import {
  TransactionsTabComponent,
  UndoTransferDetails,
  UndoTransferLoanTransaction
} from './transactions-tab.component';

describe('TransactionsTabComponent', () => {
  const businessDate = new Date(2026, 0, 10);

  const mockTransaction: any = {
    id: 1,
    date: '10 January 2026',
    transactionType: { withdrawal: true },
    amount: 100,
    currency: { code: 'USD', displaySymbol: '$' }
  };

  const mockTransferTransaction: any = {
    ...mockTransaction,
    transfer: { id: 'transfer-1' }
  };

  let savingsServiceStub: any;
  let accountTransfersServiceStub: any;
  let loansServiceStub: any;
  let clientsServiceStub: { getChargesPaidFromSavings: jest.Mock };
  let authenticationServiceStub: any;
  let routerStub: any;
  let dialogStub: any;
  let routeStub: any;
  let alertServiceStub: { alert: jest.Mock };

  /** Fineract's answer when maker-checker stores the command for a checker. */
  const heldResponse = { commandId: 21, resourceId: 1, rollbackTransaction: true };
  let queryParams$: BehaviorSubject<Params>;

  function createRouteStub(): any {
    const savingsAccountsRoute: any = {
      data: of({
        savingsAccountData: {
          id: 1,
          clientId: 100,
          status: { value: 'Active' },
          currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
        }
      }),
      snapshot: { params: { clientId: '100', savingAccountId: '1' } }
    };
    const savingsAccountRoute: any = {
      parent: savingsAccountsRoute,
      snapshot: { params: { clientId: '100' } }
    };
    const route: any = {
      parent: savingsAccountRoute,
      data: of({}),
      queryParamMap: queryParams$.pipe(map((params) => convertToParamMap(params)))
    };
    return route;
  }

  function createComponent(overrides: any = {}): TransactionsTabComponent {
    queryParams$ = new BehaviorSubject<Params>(overrides.queryParams ?? {});
    savingsServiceStub = {
      searchSavingsTransactions: jest.fn(() => overrides.page ?? of({ total: 1, content: [mockTransaction] })),
      getSavingsTransactionExternalIds: jest.fn(() => overrides.externalIds ?? of(new Map())),
      executeSavingsAccountTransactionsCommand: jest.fn(() => of({}))
    };
    accountTransfersServiceStub = {
      undoAccountTransfer: jest.fn(() => of({})),
      getViewAccountTransferDetails: jest.fn(() => of({}))
    };
    loansServiceStub = {
      getLoanAccountResource: jest.fn(() => of({ transactions: [] }))
    };
    clientsServiceStub = {
      getChargesPaidFromSavings: jest.fn(() => of(new Map()))
    };
    authenticationServiceStub = {
      getCredentials: jest.fn(() => ({ permissions: overrides.permissions ?? ['ALL_FUNCTIONS'] }))
    };
    routerStub = {
      url: overrides.url ?? '/clients/100/savings-accounts/1/transactions?fromDate=2026-01-01&page=2',
      navigate: jest.fn().mockResolvedValue(true),
      navigateByUrl: jest.fn().mockResolvedValue(true)
    };
    routeStub = overrides.route || createRouteStub();
    alertServiceStub = { alert: jest.fn() };

    const afterClosedSubject = new Subject<any>();
    dialogStub = {
      open: jest.fn(() => ({
        afterClosed: () => afterClosedSubject.asObservable()
      })),
      _afterClosedSubject: afterClosedSubject
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: Router, useValue: routerStub },
        { provide: SavingsService, useValue: savingsServiceStub },
        { provide: AccountTransfersService, useValue: accountTransfersServiceStub },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: ClientsService, useValue: clientsServiceStub },
        { provide: AuthenticationService, useValue: authenticationServiceStub },
        { provide: SettingsService, useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: Dates,
          useValue: {
            formatDate: (date: Date, format: string) => new DatePipe('en-US').transform(date, format),
            parseDate: (value: any) =>
              value instanceof Array ? new Date(value[0], value[1] - 1, value[2]) : new Date(value)
          }
        },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: MatDialog, useValue: dialogStub },
        { provide: AlertService, useValue: alertServiceStub }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new TransactionsTabComponent());
    component.ngOnInit();
    return component;
  }

  function confirmDialog() {
    dialogStub._afterClosedSubject.next({ confirm: true });
    dialogStub._afterClosedSubject.complete();
  }

  describe('loading transactions', () => {
    const lastSearch = () => savingsServiceStub.searchSavingsTransactions.mock.lastCall[1];

    it('loads the first page without filters by default', () => {
      const component = createComponent();

      expect(savingsServiceStub.searchSavingsTransactions).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({ pageIndex: 0, pageSize: 50, sortOrder: 'desc', types: undefined })
      );
      expect(component.transactions).toEqual([mockTransaction]);
      expect(component.totalTransactions).toBe(1);
      expect(component.hasFilters).toBe(false);
    });

    it('restores the page and the filters from the URL', () => {
      const component = createComponent({
        queryParams: {
          fromDate: '2026-01-05',
          toDate: '2026-01-31',
          fromAmount: '10.5',
          toAmount: '0',
          type: '2',
          entryType: 'debit',
          page: '3',
          pageSize: '100',
          sort: 'asc'
        }
      });

      expect(lastSearch()).toEqual({
        pageIndex: 3,
        pageSize: 100,
        sortOrder: 'asc',
        fromDate: '2026-01-05',
        toDate: '2026-01-31',
        fromAmount: 10.5,
        toAmount: 0,
        types: [2],
        entryType: 'debit'
      });
      expect(component.filterForm.value).toMatchObject({ fromAmount: 10.5, toAmount: 0, type: 2, entryType: 'debit' });
      expect(component.hasFilters).toBe(true);
    });

    it('ignores values in the URL that Fineract would refuse', () => {
      createComponent({
        queryParams: {
          fromDate: 'yesterday',
          toDate: '2026-13-45',
          fromAmount: '-5',
          toAmount: 'abc',
          type: '99',
          entryType: 'both',
          page: '-1',
          pageSize: '100000'
        }
      });

      expect(lastSearch()).toEqual({ pageIndex: 0, pageSize: 50, sortOrder: 'desc' });
    });

    it('uses the default size for an old link with 200 rows per page, as Fineract returns at most 100', () => {
      const component = createComponent({ queryParams: { pageSize: '200' } });

      expect(lastSearch().pageSize).toBe(50);
      expect(Math.max(...component.pageSizeOptions)).toBe(100);
    });

    it('ignores amounts in the URL that are not finite', () => {
      createComponent({ queryParams: { fromAmount: 'Infinity', toAmount: '1e999' } });

      expect(lastSearch()).toEqual({ pageIndex: 0, pageSize: 50, sortOrder: 'desc' });
    });

    it('writes the filters to the URL and goes back to the first page', () => {
      const component = createComponent({ queryParams: { page: '4' } });
      component.filterForm.patchValue({ fromDate: new Date(2026, 0, 5), toAmount: 0, type: 1 });

      component.applyFilters();

      expect(routerStub.navigate).toHaveBeenCalledWith([], {
        relativeTo: routeStub,
        queryParams: {
          fromDate: '2026-01-05',
          toDate: null,
          fromAmount: null,
          toAmount: 0,
          type: 1,
          entryType: null,
          page: null
        },
        queryParamsHandling: 'merge'
      });
    });

    it('does not apply a minimum amount above the maximum amount', () => {
      const component = createComponent();
      component.filterForm.patchValue({ fromAmount: 20, toAmount: 10 });

      component.applyFilters();

      expect(component.filterForm.hasError('amountRange')).toBe(true);
      expect(routerStub.navigate).not.toHaveBeenCalled();
    });

    it('goes back to the first page when the page size changes', () => {
      const component = createComponent({ queryParams: { page: '4' } });

      component.changePage({ pageIndex: 5, pageSize: 50, length: 500 });
      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ page: 5, pageSize: null });

      component.changePage({ pageIndex: 4, pageSize: 100, length: 500 });
      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ page: null, pageSize: 100 });
    });

    it('drops the answer to an older request that arrives after a newer one', () => {
      const component = createComponent();
      const older = new Subject<any>();
      const newer = new Subject<any>();
      savingsServiceStub.searchSavingsTransactions.mockReturnValueOnce(older).mockReturnValueOnce(newer);

      queryParams$.next({ type: '1' });
      queryParams$.next({ type: '2' });
      expect(component.isSearching).toBe(true);
      newer.next({ total: 1, content: [{ ...mockTransaction, id: 22 }] });
      older.next({ total: 1, content: [{ ...mockTransaction, id: 11 }] });

      expect(component.transactions.map((transaction) => transaction.id)).toEqual([22]);
    });

    it('asks for every type except accruals when accruals are hidden', () => {
      const component = createComponent({ queryParams: { hideAccruals: 'true' } });

      expect(lastSearch().types).toContain(1);
      expect(lastSearch().types).not.toContain(10);
      expect(component.filterForm.value.type).toBeNull();
    });

    it('clears the Accrual type when accruals are hidden', () => {
      const component = createComponent({ queryParams: { type: '10' } });
      component.hideAccrualsParam.setValue(true);

      component.hideAccruals();

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ hideAccruals: true, page: null, type: null });
    });

    it('keeps another type when accruals are hidden', () => {
      const component = createComponent({ queryParams: { type: '2' } });
      component.hideAccrualsParam.setValue(true);

      component.hideAccruals();

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ hideAccruals: true, page: null });
    });

    it('shows accruals again when the Accrual type is applied', () => {
      const component = createComponent({ queryParams: { hideAccruals: 'true' } });
      component.filterForm.patchValue({ type: 10 });

      component.applyFilters();

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toMatchObject({ type: 10, hideAccruals: null });
    });

    it('unchecks Hide Accruals when the URL also asks for accruals', () => {
      const component = createComponent({ queryParams: { type: '10', hideAccruals: 'true' } });

      expect(lastSearch().types).toEqual([10]);
      expect(component.hideAccrualsParam.value).toBe(false);
    });

    it('loads the transactions of the other account when the route is reused', () => {
      queryParams$ = new BehaviorSubject<Params>({});
      const route = createRouteStub();
      const account = (id: number) => ({ savingsAccountData: { id, status: { value: 'Active' } } });
      const data$ = new BehaviorSubject(account(1));
      route.parent.parent.data = data$;
      const component = createComponent({ route });
      expect(component.accountId).toBe('1');

      data$.next(account(2));

      expect(component.accountId).toBe('2');
      expect(savingsServiceStub.searchSavingsTransactions.mock.lastCall[0]).toBe('2');
    });

    it('shows nothing of the old account when the route is reused, until the new transactions arrive', () => {
      queryParams$ = new BehaviorSubject<Params>({});
      const route = createRouteStub();
      const account = (id: number) => ({ savingsAccountData: { id, status: { value: 'Active' } } });
      const data$ = new BehaviorSubject(account(1));
      route.parent.parent.data = data$;
      const component = createComponent({ route });
      component.select(component.transactions[0]);

      data$.next(account(1));
      expect(component.selected).toEqual(mockTransaction);

      savingsServiceStub.searchSavingsTransactions.mockReturnValue(new Subject());
      data$.next(account(2));
      expect(component.selected).toBeNull();
      expect(component.transactions).toEqual([]);
      expect(component.rows).toEqual([]);
      expect(component.days).toEqual([]);
    });

    it('still knows that the selected withdrawal paid a client charge after the list is loaded again', () => {
      const component = createComponent();
      clientsServiceStub.getChargesPaidFromSavings.mockReturnValue(
        of(
          new Map([[
              1,
              7
            ]])
        )
      );
      component.select(component.transactions[0]);
      expect(component.canUndoTransaction(component.selected)).toBe(false);

      queryParams$.next({ sort: 'asc' });

      expect(component.canUndoTransaction(component.selected)).toBe(false);
      expect(component.chargeWithdrawals.chargeRoute(component.selected)).toEqual([
        '/clients',
        100,
        'charges',
        7
      ]);
    });

    it('hides the reversed transactions of the page', () => {
      const page = of({ total: 2, content: [
          mockTransaction,
          { ...mockTransaction, id: 2, reversed: true }
        ] });

      expect(createComponent({ page }).transactions).toHaveLength(2);
      expect(createComponent({ page, queryParams: { hideReversed: 'true' } }).transactions).toEqual([mockTransaction]);
    });

    it('adds the external ids to the rows', () => {
      const component = createComponent({
        externalIds: of(
          new Map([[
              1,
              'EXT-1'
            ]])
        )
      });

      expect(savingsServiceStub.getSavingsTransactionExternalIds).toHaveBeenCalledWith('1', [1]);
      expect(component.transactions[0].externalId).toBe('EXT-1');
    });

    it('keeps the rows when the external ids cannot be read', () => {
      const component = createComponent({ externalIds: throwError(() => new Error('API error')) });

      expect(component.transactions).toEqual([mockTransaction]);
      expect(component.loadFailed).toBe(false);
    });

    it('opens the last page when the URL asks for a page after it', () => {
      createComponent({ queryParams: { page: '9' }, page: of({ total: 120, content: [] }) });

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ page: 2 });
      expect(savingsServiceStub.getSavingsTransactionExternalIds).not.toHaveBeenCalled();
    });

    it('shows a failed request as a failure and can retry it', () => {
      const component = createComponent({ page: throwError(() => new Error('API error')) });
      expect(component.loadFailed).toBe(true);
      expect(component.isSearching).toBe(false);
      savingsServiceStub.searchSavingsTransactions.mockReturnValue(of({ total: 1, content: [mockTransaction] }));

      component.retry();

      expect(component.loadFailed).toBe(false);
      expect(component.transactions).toEqual([mockTransaction]);
    });
  });

  describe('statement', () => {
    const deposit = (id: number, month: number, runningBalance: number): any => ({
      ...mockTransaction,
      id,
      date: [
        2026,
        month,
        5
      ],
      transactionType: { id: 1, deposit: true },
      runningBalance
    });
    const page = of({ total: 2, content: [
        deposit(2, 2, 200),
        deposit(1, 1, 100)
      ] });

    it('lists the transactions under their months and gives the balances to the chart', () => {
      const component = createComponent({ page });

      expect(component.rows.map(({ kind }) => kind)).toEqual([
        'month',
        'transaction',
        'month',
        'transaction'
      ]);
      expect(component.days.map(({ balance }) => balance)).toEqual([
        100,
        200
      ]);
    });

    it('draws no chart when a filter leaves gaps in the balance, but does when only dates or accruals are filtered', () => {
      expect(createComponent({ page, queryParams: { entryType: 'credit' } }).days).toEqual([]);
      expect(createComponent({ page, queryParams: { type: '1' } }).days).toEqual([]);
      expect(createComponent({ page, queryParams: { fromAmount: '5' } }).days).toEqual([]);
      expect(
        createComponent({ page, queryParams: { fromDate: '2026-01-01', hideAccruals: 'true' } }).days
      ).toHaveLength(2);
    });

    it('leaves the day that goes on on the next page out of the chart', () => {
      const longList = of({ total: 60, content: [
          deposit(1, 1, 100),
          deposit(2, 2, 200)
        ] });

      const component = createComponent({ page: longList, queryParams: { sort: 'asc' } });

      expect(component.days.map(({ balance }) => balance)).toEqual([100]);
    });

    it('adds the entry type to the filters that were filled in', () => {
      const component = createComponent();
      component.filterForm.patchValue({ toAmount: 40 });

      component.setEntryType('debit');

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toMatchObject({ entryType: 'debit', toAmount: 40 });
    });

    it('still changes the entry type when the amounts are not valid', () => {
      const component = createComponent();
      component.filterForm.patchValue({ fromAmount: 20, toAmount: 10 });

      component.setEntryType('credit');

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ entryType: 'credit', page: null });
    });

    it('lists the filters that are on and removes one at a time', () => {
      const component = createComponent({ queryParams: { fromDate: '2026-01-05', type: '2', hideAccruals: 'true' } });
      expect(component.appliedFilters.map(({ param }) => param)).toEqual([
        'fromDate',
        'type'
      ]);
      expect(component.appliedType).toBe('Withdrawal');

      component.removeFilter(component.appliedFilters[0]);

      expect(routerStub.navigate.mock.lastCall[1].queryParams).toEqual({ fromDate: null, page: null });
    });

    it('does not list Hide Accruals as a type filter', () => {
      expect(createComponent({ queryParams: { hideAccruals: 'true' } }).appliedFilters).toEqual([]);
    });

    it('closes the details when the transaction is no longer listed', () => {
      const component = createComponent({ page });
      component.select(component.transactions[0]);
      expect(component.selected.id).toBe(2);
      savingsServiceStub.searchSavingsTransactions.mockReturnValue(of({ total: 1, content: [deposit(1, 1, 100)] }));

      queryParams$.next({ toDate: '2026-01-31' });

      expect(component.selected).toBeNull();
    });
  });

  describe('undoTransaction', () => {
    it('calls the API service with expected arguments', fakeAsync(() => {
      const component = createComponent();

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(dialogStub.open).toHaveBeenCalled();
      expect(savingsServiceStub.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
        '1',
        'undo',
        expect.objectContaining({
          transactionDate: expect.any(Date),
          transactionAmount: 0,
          locale: 'en',
          dateFormat: 'dd MMMM yyyy'
        }),
        1
      );
    }));

    it('sets isLoading to true while the request is pending', fakeAsync(() => {
      const component = createComponent();
      const inFlight = new Subject<any>();
      savingsServiceStub.executeSavingsAccountTransactionsCommand.mockReturnValue(inFlight.asObservable());

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(component.isLoading).toBe(true);
    }));

    it('navigates to reload the transactions on successful completion', fakeAsync(() => {
      const component = createComponent();

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(routerStub.navigateByUrl).toHaveBeenLastCalledWith(routerStub.url);
    }));

    it('resets isLoading after successful completion', fakeAsync(() => {
      const component = createComponent();

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(component.isLoading).toBe(false);
    }));

    it('resets isLoading after API failure', fakeAsync(() => {
      const component = createComponent();
      savingsServiceStub.executeSavingsAccountTransactionsCommand.mockReturnValue(
        throwError(() => new Error('API error'))
      );

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(component.isLoading).toBe(false);
    }));

    it('does not navigate after API failure', fakeAsync(() => {
      const component = createComponent();
      savingsServiceStub.executeSavingsAccountTransactionsCommand.mockReturnValue(
        throwError(() => new Error('API error'))
      );

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
      expect(routerStub.navigate).not.toHaveBeenCalled();
    }));
    it('says the undo was sent for approval and keeps the list when maker-checker holds it', fakeAsync(() => {
      const component = createComponent();
      savingsServiceStub.executeSavingsAccountTransactionsCommand.mockReturnValue(of(heldResponse));

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(alertServiceStub.alert).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'Pending Approval', message: 'labels.text.Request sent for approval' })
      );
      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
      expect(component.isLoading).toBe(false);
    }));

    it('does not report an undo that ran as sent for approval', fakeAsync(() => {
      const component = createComponent();
      savingsServiceStub.executeSavingsAccountTransactionsCommand.mockReturnValue(of({ resourceId: 1 }));

      component.undoTransaction(mockTransaction);
      confirmDialog();
      tick();

      expect(alertServiceStub.alert).not.toHaveBeenCalled();
      expect(routerStub.navigateByUrl).toHaveBeenCalled();
    }));
  });

  describe('undoTransfer', () => {
    it('calls the correct API service with expected arguments', fakeAsync(() => {
      const component = createComponent();

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(dialogStub.open).toHaveBeenCalled();
      expect(accountTransfersServiceStub.undoAccountTransfer).toHaveBeenCalledWith('transfer-1');
    }));

    it('sets isLoading to true while the request is pending', fakeAsync(() => {
      const component = createComponent();
      const inFlight = new Subject<any>();
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(inFlight.asObservable());

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(component.isLoading).toBe(true);
    }));

    it('navigates to reload the transactions on successful completion', fakeAsync(() => {
      const component = createComponent();

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(routerStub.navigateByUrl).toHaveBeenLastCalledWith(routerStub.url);
    }));

    it('resets isLoading after successful completion', fakeAsync(() => {
      const component = createComponent();

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(component.isLoading).toBe(false);
    }));

    it('resets isLoading after API failure', fakeAsync(() => {
      const component = createComponent();
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(throwError(() => new Error('API error')));

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(component.isLoading).toBe(false);
    }));

    it('does not navigate after API failure', fakeAsync(() => {
      const component = createComponent();
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(throwError(() => new Error('API error')));

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
      expect(routerStub.navigate).not.toHaveBeenCalled();
    }));
    it('says the undo transfer was sent for approval and keeps the list when maker-checker holds it', fakeAsync(() => {
      const component = createComponent();
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(of(heldResponse));

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(alertServiceStub.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
    }));
  });

  describe('reload after an undo', () => {
    it.each([
      '/clients/100',
      '/groups/7',
      '/centers/8'
    ])(
      'goes through the savings accounts of %s and back to the same page',
      fakeAsync((owner: string) => {
        const url = `${owner}/savings-accounts/1/transactions?page=2`;
        const component = createComponent({ url });

        component.undoTransaction(mockTransaction);
        confirmDialog();
        tick();

        expect(routerStub.navigateByUrl.mock.calls).toEqual([
          [
            `${owner}/savings-accounts`,
            { skipLocationChange: true }
          ],
          [url]
        ]);
      })
    );

    it('does the same after the undo of a transfer on a group account', fakeAsync(() => {
      const component = createComponent({ url: '/groups/7/savings-accounts/1/transactions' });

      component.undoTransfer(mockTransferTransaction);
      confirmDialog();
      tick();

      expect(routerStub.navigateByUrl).toHaveBeenNthCalledWith(1, '/groups/7/savings-accounts', {
        skipLocationChange: true
      });
    }));
  });

  describe('canUndoTransfer', () => {
    const depositTransfer = (transferId: number): any => ({
      id: 10 + transferId,
      transactionType: { deposit: true, code: 'savingsAccountTransactionType.deposit' },
      transfer: { id: transferId },
      reversed: false
    });
    const loanToSavings = (transferId: number): UndoTransferDetails => ({
      id: transferId,
      fromAccountType: { id: 1, code: 'accountType.loan' },
      fromAccount: { id: 7 }
    });
    const loanResponse = (transactions: UndoTransferLoanTransaction[]) => of({ transactions });

    it('offers undo for a withdrawal made by a transfer without a lookup', () => {
      const component = createComponent();

      component.checkUndoTransfer(mockTransferTransaction);

      expect(component.canUndoTransfer(mockTransferTransaction)).toBe(true);
      expect(accountTransfersServiceStub.getViewAccountTransferDetails).not.toHaveBeenCalled();
    });

    it('does not offer undo for reversed transactions or transactions without a transfer', () => {
      const component = createComponent();

      expect(component.canUndoTransfer({ ...mockTransferTransaction, reversed: true })).toBe(false);
      expect(component.canUndoTransfer(mockTransaction)).toBe(false);
    });

    it('hides undo for a deposit until its transfer has been checked', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(new Subject<any>().asObservable());

      component.checkUndoTransfer(depositTransfer(1));

      expect(component.canUndoTransfer(depositTransfer(1))).toBe(false);
    });

    it('hides undo for a deposit from a loan disbursed to savings', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(of(loanToSavings(1)));
      loansServiceStub.getLoanAccountResource.mockReturnValue(
        loanResponse([{ id: 5, type: { disbursement: true }, transfer: { id: 1 } }])
      );

      component.checkUndoTransfer(depositTransfer(1));

      expect(accountTransfersServiceStub.getViewAccountTransferDetails).toHaveBeenCalledWith('1', true);
      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledWith('7', 'transactions', true);
      expect(component.canUndoTransfer(depositTransfer(1))).toBe(false);
    });

    it('offers undo for a deposit from a loan transaction that is not a disbursement', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(of(loanToSavings(3)));
      loansServiceStub.getLoanAccountResource.mockReturnValue(
        loanResponse([{ id: 6, type: { code: 'loanTransactionType.repayment' }, transfer: { id: 3 } }])
      );

      component.checkUndoTransfer(depositTransfer(3));

      expect(component.canUndoTransfer(depositTransfer(3))).toBe(true);
    });

    it('offers undo for a deposit from another savings account without loading a loan', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(
        of<UndoTransferDetails>({
          id: 4,
          fromAccountType: { id: 2, code: 'accountType.savings' },
          fromAccount: { id: 9 }
        })
      );

      component.checkUndoTransfer(depositTransfer(4));

      expect(loansServiceStub.getLoanAccountResource).not.toHaveBeenCalled();
      expect(component.canUndoTransfer(depositTransfer(4))).toBe(true);
    });

    it('keeps undo hidden when the loan side is not found or the lookup fails', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(of(loanToSavings(1)));

      component.checkUndoTransfer(depositTransfer(1));
      expect(component.canUndoTransfer(depositTransfer(1))).toBe(false);

      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(
        throwError(() => new Error('API error'))
      );
      component.checkUndoTransfer(depositTransfer(2));
      expect(component.canUndoTransfer(depositTransfer(2))).toBe(false);
    });

    it('checks each transfer once and loads each loan once', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockImplementation((id: string) =>
        of(loanToSavings(Number(id)))
      );
      loansServiceStub.getLoanAccountResource.mockReturnValue(
        loanResponse([
          { id: 5, type: { disbursement: true }, transfer: { id: 1 } },
          { id: 6, type: { code: 'loanTransactionType.repayment' }, transfer: { id: 3 } }
        ])
      );

      component.checkUndoTransfer(depositTransfer(1));
      component.checkUndoTransfer(depositTransfer(1));
      component.checkUndoTransfer(depositTransfer(3));

      expect(accountTransfersServiceStub.getViewAccountTransferDetails).toHaveBeenCalledTimes(2);
      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledTimes(1);
      expect(component.canUndoTransfer(depositTransfer(1))).toBe(false);
      expect(component.canUndoTransfer(depositTransfer(3))).toBe(true);
    });

    it('hides undo for a deposit whose loan side was already reversed', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(of(loanToSavings(3)));
      loansServiceStub.getLoanAccountResource.mockReturnValue(
        loanResponse([
          { id: 6, type: { code: 'loanTransactionType.repayment' }, transfer: { id: 3, reversed: true } }
        ])
      );

      component.checkUndoTransfer(depositTransfer(3));

      expect(component.canUndoTransfer(depositTransfer(3))).toBe(false);
    });

    it('retries a failed transfer lookup when the menu is opened again', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails
        .mockReturnValueOnce(throwError(() => new Error('API error')))
        .mockReturnValueOnce(of<UndoTransferDetails>({ id: 4, fromAccountType: { id: 2 }, fromAccount: { id: 9 } }));

      component.checkUndoTransfer(depositTransfer(4));
      expect(component.canUndoTransfer(depositTransfer(4))).toBe(false);

      component.checkUndoTransfer(depositTransfer(4));
      expect(accountTransfersServiceStub.getViewAccountTransferDetails).toHaveBeenCalledTimes(2);
      expect(component.canUndoTransfer(depositTransfer(4))).toBe(true);
    });

    it('retries a failed loan lookup when the menu is opened again', () => {
      const component = createComponent();
      accountTransfersServiceStub.getViewAccountTransferDetails.mockReturnValue(of(loanToSavings(3)));
      loansServiceStub.getLoanAccountResource
        .mockReturnValueOnce(throwError(() => new Error('API error')))
        .mockReturnValueOnce(
          loanResponse([{ id: 6, type: { code: 'loanTransactionType.repayment' }, transfer: { id: 3 } }])
        );

      component.checkUndoTransfer(depositTransfer(3));
      expect(component.canUndoTransfer(depositTransfer(3))).toBe(false);

      component.checkUndoTransfer(depositTransfer(3));
      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledTimes(2);
      expect(component.canUndoTransfer(depositTransfer(3))).toBe(true);
    });

    describe('with permissions enforced', () => {
      const rbacSetting = environment.productionModeEnableRBAC;

      beforeEach(() => {
        environment.productionModeEnableRBAC = true;
      });

      afterEach(() => {
        environment.productionModeEnableRBAC = rbacSetting;
      });

      it('does not look up the transfer when the user cannot undo account transfers', () => {
        const component = createComponent({ permissions: ['READ_SAVINGSACCOUNT'] });

        component.checkUndoTransfer(depositTransfer(1));

        expect(accountTransfersServiceStub.getViewAccountTransferDetails).not.toHaveBeenCalled();
        expect(loansServiceStub.getLoanAccountResource).not.toHaveBeenCalled();
      });

      it('looks up the transfer when the user can undo account transfers', () => {
        const component = createComponent({ permissions: ['UNDO_ACCOUNTTRANSFER'] });

        component.checkUndoTransfer(depositTransfer(1));

        expect(accountTransfersServiceStub.getViewAccountTransferDetails).toHaveBeenCalledWith('1', true);
      });
    });
  });

  it('looks up the client charges of a withdrawal when its row menu is opened', () => {
    const component = createComponent();
    expect(clientsServiceStub.getChargesPaidFromSavings).not.toHaveBeenCalled();

    component.checkUndo(mockTransaction);

    expect(clientsServiceStub.getChargesPaidFromSavings).toHaveBeenCalledWith(100);
  });

  it('looks up the client charges again only after the transactions are loaded again', () => {
    const component = createComponent();
    component.checkUndo(mockTransaction);
    component.checkUndo(mockTransaction);
    expect(clientsServiceStub.getChargesPaidFromSavings).toHaveBeenCalledTimes(1);

    queryParams$.next({ entryType: 'debit' });
    component.checkUndo(mockTransaction);

    expect(clientsServiceStub.getChargesPaidFromSavings).toHaveBeenCalledTimes(2);
  });
});

describe('TransactionsTabComponent template', () => {
  const businessDate = new Date(2026, 0, 10);

  const transaction: any = {
    id: 3,
    date: [
      2026,
      3,
      1
    ],
    transactionType: { value: 'Deposit', deposit: true },
    amount: 300,
    currency: { code: 'USD', displaySymbol: '$', displayLabel: 'US Dollar ($)' }
  };

  let rbacWasEnabled: boolean;

  /** Renders the real tab for a user who holds exactly these permissions. */
  function createTab(
    permissions: string[],
    page$: Observable<any> = of({ total: 1, content: [transaction] })
  ): ComponentFixture<TransactionsTabComponent> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        TransactionsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        DatePipe,
        Dates,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              parent: {
                data: of({
                  savingsAccountData: {
                    id: 1,
                    clientId: 100,
                    status: { value: 'Active' },
                    currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
                  }
                }),
                snapshot: { params: { clientId: '100', savingAccountId: '1' } }
              },
              snapshot: { params: { clientId: '100' } }
            },
            data: of({}),
            queryParamMap: of(convertToParamMap({}))
          }
        },
        {
          provide: SavingsService,
          useValue: {
            executeSavingsAccountTransactionsCommand: jest.fn(() => of({})),
            searchSavingsTransactions: () => page$,
            getSavingsAccountTransaction: () => of({ note: 'Paid at the counter' }),
            getSavingsTransactionExternalIds: () => of(new Map())
          }
        },
        { provide: AccountTransfersService, useValue: { undoAccountTransfer: jest.fn(() => of({})) } },
        {
          provide: ClientsService,
          useValue: {
            getChargesPaidFromSavings: () =>
              of(
                new Map([
                  [
                    7,
                    40
                  ]
                ])
              )
          }
        },
        { provide: LoansService, useValue: { getLoanAccountResource: jest.fn(() => of({ transactions: [] })) } },
        { provide: SettingsService, useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    });

    TestBed.inject(FaIconLibrary).addIcons(
      faArrowDown,
      faArrowRight,
      faArrowUp,
      faCircle,
      faExchangeAlt,
      faEye,
      faFilter,
      faLock,
      faLockOpen,
      faPercent,
      faReceipt,
      faTableCells,
      faTimes,
      faUndo
    );

    const fixture = TestBed.createComponent(TransactionsTabComponent);
    fixture.detectChanges();
    return fixture;
  }

  /** Opens the row menu of the real tab for a user who holds exactly these permissions. */
  function openRowMenu(permissions: string[], row: any = transaction): HTMLElement {
    const fixture = createTab(permissions, of({ total: 1, content: [row] }));
    fixture.nativeElement.querySelector('table button.action-button').click();
    fixture.detectChanges();
    return TestBed.inject(OverlayContainer).getContainerElement();
  }

  function menuLabels(permissions: string[], row: any = transaction): string[] {
    const items = openRowMenu(permissions, row).querySelectorAll('button');
    return Array.from(items).map((item: any) => item.textContent.trim());
  }

  beforeEach(() => {
    rbacWasEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  it('shows a progress bar and hides the previous rows while a page loads', () => {
    const page$ = new Subject<any>();
    const fixture = createTab([], page$);
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(element.querySelector('table')?.classList).toContain('searching');

    page$.next({ total: 1, content: [transaction] });
    fixture.detectChanges();

    expect(element.querySelector('[role="progressbar"]')).toBeNull();
    expect(element.querySelector('table')?.classList).not.toContain('searching');
  });

  it('opens the details of a transaction beside the list, and closes them with Escape', () => {
    const fixture = createTab(['UNDOTRANSACTION_SAVINGSACCOUNT']);
    const element: HTMLElement = fixture.nativeElement;
    const row = element.querySelector<HTMLElement>('tr[data-transaction="3"]');

    row.click();
    fixture.detectChanges();
    const panel = element.querySelector('mifosx-transaction-panel');
    expect(panel.textContent).toContain('Paid at the counter');
    expect(panel.textContent).toContain('tooltips.Undo Transaction');
    expect(row.getAttribute('aria-selected')).toBe('true');

    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(element.querySelector('mifosx-transaction-panel')).toBeNull();
  });

  describe('details opened from the chart', () => {
    const page = of({
      total: 2,
      content: [
        { ...transaction, id: 4, date: [
            2026,
            4,
            1
          ], runningBalance: 600 },
        { ...transaction, runningBalance: 300 }
      ]
    });

    function openFromChart() {
      const fixture = createTab([], page);
      const element: HTMLElement = fixture.nativeElement;
      document.body.appendChild(element);
      const chart = element.querySelector<HTMLElement>('mifosx-balance-chart .plot');
      chart.focus();
      chart.click();
      fixture.detectChanges();
      TestBed.tick();
      const details = () => element.querySelector('mifosx-transaction-panel');
      const pressEscape = (target: Element) => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        fixture.detectChanges();
      };
      return { chart, details, pressEscape };
    }

    it('moves the focus into them, where Escape closes them', () => {
      const { details, pressEscape } = openFromChart();
      expect(details().contains(document.activeElement)).toBe(true);

      pressEscape(document.activeElement);

      expect(details()).toBeNull();
    });

    it('closes them with Escape on the chart', () => {
      const { chart, details, pressEscape } = openFromChart();
      expect(details()).not.toBeNull();
      chart.focus();

      pressEscape(chart);

      expect(details()).toBeNull();
    });
  });

  it('goes back to the row when the details are closed', () => {
    const fixture = createTab([]);
    document.body.appendChild(fixture.nativeElement);
    const row: HTMLElement = fixture.nativeElement.querySelector('tr[data-transaction="3"]');
    row.click();
    fixture.detectChanges();

    fixture.nativeElement.querySelector('mifosx-transaction-panel header button').click();
    fixture.detectChanges();
    TestBed.tick();

    expect(document.activeElement).toBe(row);
  });

  it('does not offer Undo in the details to a user who may not undo', () => {
    const fixture = createTab(['READ_SAVINGSACCOUNT']);
    fixture.nativeElement.querySelector('tr[data-transaction="3"]').click();
    fixture.detectChanges();

    const panel: HTMLElement = fixture.nativeElement.querySelector('mifosx-transaction-panel');
    expect(panel.textContent).toContain('labels.text.View Transaction');
    expect(panel.textContent).not.toContain('tooltips.Undo Transaction');
  });

  it('opens the row menu without opening the details', () => {
    const fixture = createTab([]);
    fixture.nativeElement.querySelector('table button.action-button').click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mifosx-transaction-panel')).toBeNull();
  });

  it('shows Undo Transaction to a user who may undo a savings transaction', () => {
    expect(menuLabels(['UNDOTRANSACTION_SAVINGSACCOUNT'])).toContain('tooltips.Undo Transaction');
  });

  it('hides Undo Transaction from a user who may only adjust a savings transaction', () => {
    expect(menuLabels(['ADJUSTTRANSACTION_SAVINGSACCOUNT'])).not.toContain('tooltips.Undo Transaction');
  });

  it('sends the user to the client charge to undo a withdrawal that paid it', () => {
    const payment = { ...transaction, id: 7, transactionType: { value: 'Withdrawal', withdrawal: true } };

    const labels = menuLabels(['UNDOTRANSACTION_SAVINGSACCOUNT'], payment);
    expect(labels).toContain('labels.buttons.Undo from Client Charge');
    expect(labels).not.toContain('tooltips.Undo Transaction');

    TestBed.inject(OverlayContainer).ngOnDestroy();
    expect(menuLabels(['READ_SAVINGSACCOUNT'], payment)).not.toContain('labels.buttons.Undo from Client Charge');
  });

  it('does not offer Undo Transaction on an amount on hold', () => {
    const hold = { ...transaction, transactionType: { value: 'Amount on hold', amountHold: true } };
    const labels = menuLabels(['UNDOTRANSACTION_SAVINGSACCOUNT'], hold);
    expect(labels).toContain('labels.text.View Transaction');
    expect(labels).not.toContain('tooltips.Undo Transaction');
  });

  it('does not offer Undo Transaction on the release of an amount on hold', () => {
    const release = { ...transaction, transactionType: { value: 'Release Amount', amountRelease: true } };
    const labels = menuLabels(['UNDOTRANSACTION_SAVINGSACCOUNT'], release);
    expect(labels).toContain('labels.text.View Transaction');
    expect(labels).not.toContain('tooltips.Undo Transaction');
  });
});
