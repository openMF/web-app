/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { OverlayContainer } from '@angular/cdk/overlay';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEye, faTableCells, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SavingsAccountTransaction } from 'app/savings/models/savings-account-transaction.model';
import { SettingsService } from 'app/settings/settings.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { environment } from 'environments/environment';
import { FixedDepositsService } from '../../fixed-deposits.service';
import { TransactionsTabComponent } from './transactions-tab.component';

describe('Fixed deposit transactions tab filters', () => {
  const deposit = {
    id: 1,
    date: [
      2026,
      1,
      1
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 1000,
    reversed: false
  };
  const reversed = {
    id: 2,
    date: [
      2026,
      1,
      5
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 200,
    reversed: true
  };
  const accrual = {
    id: 3,
    date: [
      2026,
      1,
      10
    ],
    transactionType: {
      value: 'Interest Posting',
      deposit: false,
      accrual: true
    },
    amount: 50,
    reversed: false
  };

  let fixture: ComponentFixture<TransactionsTabComponent>;
  let component: TransactionsTabComponent;

  /** Clicks the real checkbox, the same way a user would. */
  function toggle(label: 'reversed' | 'accruals'): void {
    const boxes = fixture.nativeElement.querySelectorAll('mat-checkbox input');
    boxes[label === 'reversed' ? 0 : 1].click();
    fixture.detectChanges();
  }

  function shownIds(): number[] {
    return component.dataSource.data.map((transaction: any) => transaction.id);
  }

  beforeEach(() => {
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
        DecimalPipe,
        Dates,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                fixedDepositsAccountData: {
                  clientId: 1,
                  transactions: [
                    deposit,
                    reversed,
                    accrual
                  ],
                  status: { value: 'Active' }
                }
              }),
              snapshot: { params: { fixedDepositAccountId: '5' } }
            }
          }
        },
        {
          provide: FixedDepositsService,
          useValue: { executeFixedDepositsAccountTransactionsCommand: jest.fn(() => of({})) }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', decimals: 2, language: { code: 'en' } } },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEye, faTableCells, faUndo);
    fixture = TestBed.createComponent(TransactionsTabComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows every transaction before any box is ticked', () => {
    expect(shownIds()).toEqual([
      1,
      2,
      3
    ]);
  });

  it('hides the reversed transaction when Hide Reversed is ticked', () => {
    toggle('reversed');
    expect(shownIds()).toEqual([
      1,
      3
    ]);
  });

  it('brings the reversed transaction back when Hide Reversed is unticked', () => {
    toggle('reversed');
    toggle('reversed');
    expect(shownIds()).toEqual([
      1,
      2,
      3
    ]);
  });

  it('hides the accrual transaction when Hide Accruals is ticked', () => {
    toggle('accruals');
    expect(shownIds()).toEqual([
      1,
      2
    ]);
  });

  it('hides both when the two boxes are ticked', () => {
    toggle('reversed');
    toggle('accruals');
    expect(shownIds()).toEqual([1]);
  });

  it('keeps hiding the accrual row when Hide Reversed is unticked again', () => {
    toggle('reversed');
    toggle('accruals');
    toggle('reversed');
    expect(shownIds()).toEqual([
      1,
      2
    ]);
  });
});

describe('Fixed deposit transactions tab undo menu item', () => {
  /** The rows come back newest first, so the oldest transaction is the last one. */
  const latest = {
    id: 9,
    date: [
      2026,
      1,
      10
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 300,
    reversed: false
  };
  const reversed = {
    id: 8,
    date: [
      2026,
      1,
      5
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 200,
    reversed: true
  };
  const oldest = {
    id: 7,
    date: [
      2026,
      1,
      1
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 1000,
    reversed: false
  };
  const transfer = {
    id: 6,
    date: [
      2026,
      1,
      8
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 500,
    reversed: false,
    transfer: { id: 4 }
  };

  const allTransactions = [
    latest,
    reversed,
    oldest
  ];
  const undoLabel = 'tooltips.Undo Transaction';

  let fixture: ComponentFixture<TransactionsTabComponent>;
  let rbacWasEnabled: boolean;

  /** Builds the real tab for a user who holds exactly these permissions. */
  function buildTab(permissions = ['UNDOTRANSACTION_FIXEDDEPOSITACCOUNT'], transactions = allTransactions): void {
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
        DecimalPipe,
        Dates,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                fixedDepositsAccountData: {
                  clientId: 1,
                  transactions,
                  status: { value: 'Active' }
                }
              }),
              snapshot: { params: { fixedDepositAccountId: '5' } }
            }
          }
        },
        {
          provide: FixedDepositsService,
          useValue: { executeFixedDepositsAccountTransactionsCommand: jest.fn(() => of({})) }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', decimals: 2, language: { code: 'en' } } },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEye, faTableCells, faUndo);
    fixture = TestBed.createComponent(TransactionsTabComponent);
    fixture.detectChanges();
  }

  /** Clicks the real Hide Reversed checkbox, the same way a user would. */
  function tickHideReversed(): void {
    fixture.nativeElement.querySelectorAll('mat-checkbox input')[0].click();
    fixture.detectChanges();
  }

  /** Opens the Actions menu on one row and returns what the menu offers. */
  function menuLabels(rowIndex: number): string[] {
    fixture.nativeElement.querySelectorAll('table button.action-button')[rowIndex].click();
    fixture.detectChanges();
    const items = TestBed.inject(OverlayContainer).getContainerElement().querySelectorAll('button');
    return Array.from(items).map((item: any) => item.textContent.trim());
  }

  beforeEach(() => {
    rbacWasEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  it('is shown on a transaction that is not reversed and is not the oldest one', () => {
    buildTab();

    expect(menuLabels(0)).toContain(undoLabel);
  });

  it('is hidden on a transaction that is already reversed', () => {
    buildTab();

    expect(menuLabels(1)).not.toContain(undoLabel);
  });

  it('is hidden on the oldest transaction', () => {
    buildTab();

    expect(menuLabels(2)).not.toContain(undoLabel);
  });

  it('is still hidden on the oldest transaction after Hide Reversed is ticked', () => {
    buildTab();
    tickHideReversed();

    expect(menuLabels(1)).not.toContain(undoLabel);
  });

  it('is hidden on a transaction that came from an account transfer', () => {
    buildTab(
      ['UNDOTRANSACTION_FIXEDDEPOSITACCOUNT'],
      [
        transfer,
        oldest
      ]
    );

    expect(menuLabels(0)).not.toContain(undoLabel);
  });

  it('is hidden from a user who can not undo a fixed deposit transaction', () => {
    buildTab(['READ_FIXEDDEPOSITACCOUNT']);

    expect(menuLabels(0)).not.toContain(undoLabel);
  });
});

describe('Fixed deposit transactions tab undoTransaction dialog', () => {
  const sampleTransaction = {
    id: 9,
    date: [
      2026,
      1,
      10
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 300,
    reversed: false
  } as SavingsAccountTransaction;

  let component: TransactionsTabComponent;
  let dialogOpenMock: jest.Mock<Partial<MatDialogRef<ConfirmationDialogComponent>>>;
  let executeCommandMock: jest.Mock;
  let pendingApprovalHandleMock: jest.Mock<boolean, [unknown]>;
  let router: Router;

  beforeEach(() => {
    jest.useFakeTimers();
    dialogOpenMock = jest.fn();
    executeCommandMock = jest.fn(() => of({ resourceId: 9 }));
    pendingApprovalHandleMock = jest.fn<boolean, [unknown]>(() => false);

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
        DecimalPipe,
        Dates,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                fixedDepositsAccountData: {
                  clientId: 1,
                  transactions: [sampleTransaction],
                  status: { value: 'Active' }
                }
              }),
              snapshot: { params: { fixedDepositAccountId: '5' } }
            }
          }
        },
        {
          provide: FixedDepositsService,
          useValue: { executeFixedDepositsAccountTransactionsCommand: executeCommandMock }
        },
        {
          provide: PendingApprovalService,
          useValue: { handle: pendingApprovalHandleMock }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', decimals: 2, language: { code: 'en' } } },
        { provide: MatDialog, useValue: { open: dialogOpenMock } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEye, faTableCells, faUndo);
    router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(TransactionsTabComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it.each<{ label: string; dialogResult: { confirm?: boolean } | null | undefined }>([
    { label: 'undefined (Escape or backdrop dismiss)', dialogResult: undefined },
    { label: 'null', dialogResult: null },
    { label: 'empty object', dialogResult: {} },
    { label: 'cancel ({ confirm: false })', dialogResult: { confirm: false } }
  ])('does not throw or undo transaction when dialog closes with $label', ({ dialogResult }) => {
    dialogOpenMock.mockReturnValue({
      afterClosed: () => of(dialogResult)
    });
    const reloadSpy = jest.spyOn(component, 'reload').mockImplementation(() => undefined);

    expect(() => {
      component.undoTransaction(sampleTransaction);
      jest.runAllTimers();
    }).not.toThrow();

    expect(dialogOpenMock).toHaveBeenCalledWith(ConfirmationDialogComponent, {
      data: {
        heading: 'labels.heading.Undo Transaction',
        dialogContext: 'labels.dialogContext.Are you sure you want to undo this transaction ?'
      }
    });
    expect(executeCommandMock).not.toHaveBeenCalled();
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('executes undo command and reloads when dialog is confirmed', () => {
    dialogOpenMock.mockReturnValue({
      afterClosed: () => of({ confirm: true })
    });
    const navigateByUrlSpy = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const reloadSpy = jest.spyOn(component, 'reload');

    component.undoTransaction(sampleTransaction);

    expect(executeCommandMock).toHaveBeenCalledWith(
      '5',
      'undo',
      {
        transactionDate: '10 January 2026',
        transactionAmount: 0,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      9
    );
    expect(pendingApprovalHandleMock).toHaveBeenCalledWith({ resourceId: 9 });
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(navigateByUrlSpy).toHaveBeenCalledWith('/clients/1/fixed-deposits-accounts', {
      skipLocationChange: true
    });
  });

  it('does not reload when confirmed undo command is handled as pending approval', () => {
    pendingApprovalHandleMock.mockReturnValue(true);
    dialogOpenMock.mockReturnValue({
      afterClosed: () => of({ confirm: true })
    });
    const reloadSpy = jest.spyOn(component, 'reload').mockImplementation(() => undefined);

    component.undoTransaction(sampleTransaction);

    expect(executeCommandMock).toHaveBeenCalledTimes(1);
    expect(pendingApprovalHandleMock).toHaveBeenCalledWith({ resourceId: 9 });
    expect(reloadSpy).not.toHaveBeenCalled();
  });
});
