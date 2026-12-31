/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { RecurringDepositsService } from 'app/deposits/recurring-deposits/recurring-deposits.service';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { StandingInstructionsTabComponent } from './standing-instructions-tab.component';

describe('StandingInstructionsTabComponent', () => {
  let fixture: ComponentFixture<StandingInstructionsTabComponent>;

  beforeEach(async () => {
    const account = { accountNo: '000000001' };
    const instruction = {
      id: 7,
      status: { value: 'Active' },
      instructionType: { value: 'Dues' },
      fromClient: { id: 35, displayName: 'Jane Doe' },
      fromAccount: account,
      fromAccountType: { value: 'Savings Account' },
      toClient: { id: 35, displayName: 'Jane Doe' },
      toAccount: account,
      toAccountType: { value: 'Loan Account' }
    };
    const instructions = [
      {
        ...instruction,
        allowPartialTransfer: true,
        lastRunDate: [
          2026,
          12,
          29
        ]
      },
      { ...instruction, id: 8 }
    ];
    TestBed.configureTestingModule({
      imports: [
        StandingInstructionsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { parent: { data: of({ recurringDepositsAccountData: { id: 20, clientId: 35 } }) } }
        },
        {
          provide: RecurringDepositsService,
          useValue: { getStandingInstructions: () => of({ pageItems: instructions }) }
        },
        { provide: AccountTransfersService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    fixture = TestBed.createComponent(StandingInstructionsTabComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('should show whether partial transfers are allowed and the last run date', () => {
    const cells = (column: string) =>
      [...fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)].map((cell) => cell.textContent.trim());

    expect(cells('allowPartialTransfer').slice(0, 2)).toEqual([
      'labels.buttons.Yes',
      'labels.buttons.No'
    ]);
    expect(cells('lastRunDate').slice(0, 2)).toEqual([
      '29 December 2026',
      'labels.catalogs.No successful run yet'
    ]);
  });
});
