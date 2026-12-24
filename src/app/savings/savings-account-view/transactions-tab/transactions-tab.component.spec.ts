/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError, Observable } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoansService } from 'app/loans/loans.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AlertService } from 'app/core/alert/alert.service';
import { environment } from 'environments/environment';
import { DatePipe } from '@angular/common';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEye, faReceipt, faTableCells, faUndo } from '@fortawesome/free-solid-svg-icons';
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
  let authenticationServiceStub: any;
  let routerStub: any;
  let dialogStub: any;
  let routeStub: any;
  let alertServiceStub: { alert: jest.Mock };

  /** Fineract's answer when maker-checker stores the command for a checker. */
  const heldResponse = { commandId: 21, resourceId: 1, rollbackTransaction: true };

  function createRouteStub(): any {
    const savingsAccountsRoute: any = {
      data: of({
        savingsAccountData: {
          transactions: [mockTransaction],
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
      data: of({})
    };
    return route;
  }

  function createComponent(overrides: any = {}): TransactionsTabComponent {
    savingsServiceStub = {
      executeSavingsAccountTransactionsCommand: jest.fn(() => of({}))
    };
    accountTransfersServiceStub = {
      undoAccountTransfer: jest.fn(() => of({})),
      getViewAccountTransferDetails: jest.fn(() => of({}))
    };
    loansServiceStub = {
      getLoanAccountResource: jest.fn(() => of({ transactions: [] }))
    };
    authenticationServiceStub = {
      getCredentials: jest.fn(() => ({ permissions: overrides.permissions ?? ['ALL_FUNCTIONS'] }))
    };
    routerStub = { navigate: jest.fn().mockResolvedValue(true), navigateByUrl: jest.fn().mockResolvedValue(true) };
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
        { provide: AuthenticationService, useValue: authenticationServiceStub },
        { provide: SettingsService, useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: Dates,
          useValue: {
            formatDate: (date: Date, _format: string) =>
              date instanceof Date ? `${date.getDate()} January ${date.getFullYear()}` : String(date),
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

      expect(routerStub.navigateByUrl).toHaveBeenCalled();
      expect(routerStub.navigate).toHaveBeenCalled();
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

      expect(routerStub.navigateByUrl).toHaveBeenCalled();
      expect(routerStub.navigate).toHaveBeenCalled();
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
});

describe('Undo Transaction menu item', () => {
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

  /** Opens the row menu of the real tab for a user who holds exactly these permissions. */
  function openRowMenu(permissions: string[]): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        TransactionsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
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
                    transactions: [transaction],
                    status: { value: 'Active' },
                    currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
                  }
                }),
                snapshot: { params: { clientId: '100', savingAccountId: '1' } }
              },
              snapshot: { params: { clientId: '100' } }
            },
            data: of({})
          }
        },
        { provide: SavingsService, useValue: { executeSavingsAccountTransactionsCommand: jest.fn(() => of({})) } },
        { provide: AccountTransfersService, useValue: { undoAccountTransfer: jest.fn(() => of({})) } },
        { provide: LoansService, useValue: { getLoanAccountResource: jest.fn(() => of({ transactions: [] })) } },
        { provide: SettingsService, useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    });

    TestBed.inject(FaIconLibrary).addIcons(faEye, faReceipt, faTableCells, faUndo);

    const fixture = TestBed.createComponent(TransactionsTabComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('table button.action-button').click();
    fixture.detectChanges();
    return TestBed.inject(OverlayContainer).getContainerElement();
  }

  function menuLabels(permissions: string[]): string[] {
    const items = openRowMenu(permissions).querySelectorAll('button');
    return Array.from(items).map((item: any) => item.textContent.trim());
  }

  beforeEach(() => {
    rbacWasEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  it('is shown to a user who may undo a savings transaction', () => {
    expect(menuLabels(['UNDOTRANSACTION_SAVINGSACCOUNT'])).toContain('tooltips.Undo Transaction');
  });

  it('is hidden from a user who may only adjust a savings transaction', () => {
    expect(menuLabels(['ADJUSTTRANSACTION_SAVINGSACCOUNT'])).not.toContain('tooltips.Undo Transaction');
  });
});
