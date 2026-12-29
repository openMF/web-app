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
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from 'app/organization/organization.service';
import { ViewCashierComponent } from './view-cashier.component';

describe('ViewCashierComponent', () => {
  const held = { commandId: 9, rollbackTransaction: true };

  /**
   * Deletes the cashier with a dialog that is confirmed at once.
   * @param response What Fineract answers to the delete.
   */
  function deleteCashier(response: any) {
    const handle = jest.fn((body: any) => body.rollbackTransaction === true);
    const navigate = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ cashier: { id: 5, tellerId: 3 } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: OrganizationService, useValue: { deleteCashier: () => of(response) } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    TestBed.runInInjectionContext(() => new ViewCashierComponent()).deleteCashier();
    return { handle, navigate };
  }

  it('stays on the cashier when the delete waits for approval', () => {
    const { handle, navigate } = deleteCashier(held);

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the list after the delete went through', () => {
    const { navigate } = deleteCashier({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
