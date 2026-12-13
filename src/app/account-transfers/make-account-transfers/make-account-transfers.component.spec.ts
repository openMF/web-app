/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { MakeAccountTransfersComponent } from './make-account-transfers.component';
import { AccountTransfersService } from '../account-transfers.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';

describe('MakeAccountTransfersComponent', () => {
  it('limits a transfer from an overpaid loan to the overpaid amount', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ accountTransferTemplate: { fromAccount: { amtForTransfer: 250 } } }),
            snapshot: { queryParams: { accountType: 'fromloans', loanId: '1' } }
          }
        },
        { provide: Router, useValue: {} },
        { provide: AccountTransfersService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: ClientsService, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: TranslateService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new MakeAccountTransfersComponent());

    expect(component.amountExceedsBalanceValidator(new FormControl(250))).toBeNull();
    expect(component.amountExceedsBalanceValidator(new FormControl(250.01))).toEqual({ amountExceedsBalance: true });
  });
});
