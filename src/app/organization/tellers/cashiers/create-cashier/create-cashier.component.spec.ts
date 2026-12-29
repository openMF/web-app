/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateCashierComponent } from './create-cashier.component';

describe('CreateCashierComponent', () => {
  it('passes the answer to the approval notifier and goes back to the cashiers', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    const handle = jest.fn();
    const navigate = jest.fn();
    const route = { data: of({ cashierTemplate: { tellerId: 3 } }) };
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
        { provide: Dates, useValue: { formatDate: () => '29 December 2026' } },
        { provide: OrganizationService, useValue: { createCashier: () => of(held) } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', maxFutureDate: new Date(2100, 0, 1) }
        },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateCashierComponent());
    component.ngOnInit();

    component.submit();

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });
});
