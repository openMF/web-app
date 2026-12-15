/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { SavingsService } from 'app/savings/savings.service';
import { FixedDepositsService } from '../fixed-deposits.service';
import { FixedDepositAccountViewComponent } from './fixed-deposit-account-view.component';

describe('FixedDepositAccountViewComponent', () => {
  function componentFor(withHoldTax: boolean) {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              fixedDepositsAccountData: {
                clientId: 1,
                status: { value: 'Active', id: 300 },
                currency: { code: 'USD' },
                taxGroup: { id: 1 },
                withHoldTax: withHoldTax
              },
              savingsDatatables: []
            })
          }
        },
        { provide: Router, useValue: { url: '/clients/1/fixed-deposits-accounts/2' } },
        { provide: FixedDepositsService, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    return TestBed.runInInjectionContext(() => new FixedDepositAccountViewComponent());
  }

  it.each([
    [
      true,
      'Disable Withhold Tax'
    ],
    [
      false,
      'Enable Withhold Tax'
    ]
  ])('checks the withhold tax permission for %s', (withHoldTax, name) => {
    const component = componentFor(withHoldTax);

    component.setConditionalButtons();

    const option = component.buttonConfig.options.find((item) => item.name === name);
    // the page saves this through the savings account endpoint
    expect(option?.taskPermissionName).toBe('UPDATEWITHHOLDTAX_SAVINGSACCOUNT');
  });
});
