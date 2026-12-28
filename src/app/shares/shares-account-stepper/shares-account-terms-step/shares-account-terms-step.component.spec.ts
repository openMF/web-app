/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { SharesAccountTermsStepComponent } from './shares-account-terms-step.component';

describe('SharesAccountTermsStepComponent', () => {
  /** Rows of a pending share account with a fee on activation, as GET /accounts/share/{id} lists them. */
  const feeRow = {
    id: 15,
    type: { id: 700, code: 'charge.payment', value: 'Charge Payment' },
    purchasedDate: [
      2026,
      12,
      22
    ],
    amount: 10
  };
  const purchaseRow = {
    id: 16,
    type: { id: 500, code: 'purchasedSharesType.purchased', value: 'Purchase' },
    purchasedDate: [
      2026,
      12,
      15
    ],
    numberOfShares: 20,
    purchasedPrice: 2
  };

  function applicationDateFor(purchasedShares: any[]): Date {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 22) } },
        { provide: Dates, useValue: { parseDate: ([
              year,
              month,
              day
            ]: number[]) => new Date(year, month - 1, day) } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new SharesAccountTermsStepComponent());
    component.sharesAccountTemplate = { summary: { totalPendingForApprovalShares: 20 }, purchasedShares };
    component.ngOnInit();
    return component.sharesAccountTermsForm.value.applicationDate;
  }

  it('takes the application date from the purchase when Fineract lists the fee payment first', () => {
    expect(
      applicationDateFor([
        feeRow,
        purchaseRow
      ])
    ).toEqual(new Date(2026, 11, 15));
  });

  it('takes the application date from the purchase when it comes first', () => {
    expect(
      applicationDateFor([
        purchaseRow,
        feeRow
      ])
    ).toEqual(new Date(2026, 11, 15));
  });
});
