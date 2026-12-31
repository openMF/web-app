/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RecurringDepositsService } from 'app/deposits/recurring-deposits/recurring-deposits.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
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
