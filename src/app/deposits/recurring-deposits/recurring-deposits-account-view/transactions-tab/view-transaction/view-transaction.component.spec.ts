/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, Location } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RecurringDepositsService } from 'app/deposits/recurring-deposits/recurring-deposits.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ViewTransactionComponent } from './view-transaction.component';

describe('Recurring deposit transaction buttons', () => {
  const transaction = {
    id: 4,
    date: [
      2026,
      1,
      5
    ],
    transactionType: { value: 'Deposit' },
    currency: { code: 'USD', displayLabel: 'US Dollar ($)' },
    amount: 500,
    reversed: false
  };

  let rbacWasEnabled: boolean;

  /** Renders the real page for a user who holds exactly these permissions. */
  function renderFor(permissions: string[]): ComponentFixture<ViewTransactionComponent> {
    TestBed.configureTestingModule({
      imports: [
        ViewTransactionComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ recurringDepositsAccountTransaction: transaction }),
            parent: { snapshot: { params: { recurringDepositAccountId: '3' } } }
          }
        },
        {
          provide: RecurringDepositsService,
          useValue: { executeRecurringDepositsAccountTransactionsCommand: jest.fn() }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        DatePipe,
        Dates,
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: Location, useValue: { back: jest.fn() } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faUndo);
    const fixture = TestBed.createComponent(ViewTransactionComponent);
    fixture.detectChanges();
    return fixture;
  }

  function buttons(fixture: ComponentFixture<ViewTransactionComponent>): string[] {
    const found = fixture.nativeElement.querySelectorAll('button');
    return Array.from(found).map((button: any) => button.textContent.trim());
  }

  beforeEach(() => {
    rbacWasEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacWasEnabled;
  });

  it('shows Edit to a user who may adjust a recurring deposit transaction', () => {
    expect(buttons(renderFor(['ADJUSTTRANSACTION_RECURRINGDEPOSITACCOUNT']))).toContain('labels.buttons.Edit');
  });

  it('hides Edit from a user who may only adjust a savings transaction', () => {
    expect(buttons(renderFor(['ADJUSTTRANSACTION_SAVINGSACCOUNT']))).not.toContain('labels.buttons.Edit');
  });

  it('shows Undo to a user who may undo a recurring deposit transaction', () => {
    expect(buttons(renderFor(['UNDOTRANSACTION_RECURRINGDEPOSITACCOUNT']))).toContain('labels.buttons.Undo');
  });

  it('hides Undo from a user who may only undo a savings transaction', () => {
    expect(buttons(renderFor(['UNDOTRANSACTION_SAVINGSACCOUNT']))).not.toContain('labels.buttons.Undo');
  });
});

describe('ViewTransactionComponent undoTransaction', () => {
  const transaction = {
    id: 4,
    date: [
      2026,
      1,
      5
    ],
    transactionType: { value: 'Deposit' },
    currency: { code: 'USD', displayLabel: 'US Dollar ($)' },
    amount: 500,
    reversed: false
  };

  let component: ViewTransactionComponent;
  let fixture: ComponentFixture<ViewTransactionComponent>;
  let dialogMock: { open: jest.Mock };
  let recurringDepositsServiceMock: { executeRecurringDepositsAccountTransactionsCommand: jest.Mock };
  let pendingApprovalMock: { handle: jest.Mock };
  let router: Router;
  let navigateSpy: jest.SpyInstance;
  let activatedRouteMock: {
    data: Observable<{ recurringDepositsAccountTransaction: typeof transaction }>;
    parent: { snapshot: { params: { recurringDepositAccountId: string } } };
  };

  beforeEach(() => {
    dialogMock = { open: jest.fn() };
    recurringDepositsServiceMock = {
      executeRecurringDepositsAccountTransactionsCommand: jest.fn().mockReturnValue(of({ resourceId: 4 }))
    };
    pendingApprovalMock = { handle: jest.fn().mockReturnValue(false) };
    activatedRouteMock = {
      data: of({ recurringDepositsAccountTransaction: transaction }),
      parent: { snapshot: { params: { recurringDepositAccountId: '3' } } }
    };

    TestBed.configureTestingModule({
      imports: [
        ViewTransactionComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: ActivatedRoute, useValue: activatedRouteMock },
        { provide: RecurringDepositsService, useValue: recurringDepositsServiceMock },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: PendingApprovalService, useValue: pendingApprovalMock },
        DatePipe,
        Dates,
        { provide: MatDialog, useValue: dialogMock },
        { provide: Location, useValue: { back: jest.fn() } }
      ]
    });

    TestBed.inject(FaIconLibrary).addIcons(faEdit, faUndo);
    router = TestBed.inject(Router);
    navigateSpy = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ViewTransactionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it.each([
    [
      'dismissed (undefined)',
      undefined
    ],
    [
      'cancelled (empty string)',
      ''
    ],
    [
      'rejected ({ confirm: false })',
      { confirm: false }
    ]
  ])(
    'does not throw or undo transaction when dialog is %s',
    fakeAsync((_label: string, dialogResult: unknown) => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of(dialogResult) });

      expect(() => {
        component.undoTransaction();
        tick();
      }).not.toThrow();
      expect(recurringDepositsServiceMock.executeRecurringDepositsAccountTransactionsCommand).not.toHaveBeenCalled();
      expect(pendingApprovalMock.handle).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    })
  );

  it('executes undo command and navigates back when dialog is confirmed', () => {
    const commandResponse = { resourceId: 4 };
    dialogMock.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    recurringDepositsServiceMock.executeRecurringDepositsAccountTransactionsCommand.mockReturnValue(
      of(commandResponse)
    );

    component.undoTransaction();

    expect(recurringDepositsServiceMock.executeRecurringDepositsAccountTransactionsCommand).toHaveBeenCalledWith(
      '3',
      'undo',
      {
        transactionDate: '05 January 2026',
        transactionAmount: 0,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      4
    );
    expect(pendingApprovalMock.handle).toHaveBeenCalledWith(commandResponse);
    expect(navigateSpy).toHaveBeenCalledWith(['../'], { relativeTo: activatedRouteMock });
  });
});
