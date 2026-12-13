/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { SharesAccountViewComponent } from './shares-account-view.component';

describe('SharesAccountViewComponent', () => {
  it('does not offer Apply Annual Fees, which Fineract has no share account command for', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              sharesAccountData: {
                status: { value: 'Active' },
                charges: [{ name: 'Annual fee - INR' }],
                purchasedShares: []
              }
            })
          }
        },
        { provide: Router, useValue: { url: '/clients/1/shares-accounts/2' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new SharesAccountViewComponent());

    component.ngOnInit();

    expect(component.buttonConfig.options.map((option) => option.name)).not.toContain('Apply Annual Fees');
  });
});
