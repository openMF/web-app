/**
 * Copyright since 2026 Mifos Initiative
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
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AccountingService } from 'app/accounting/accounting.service';
import { ViewFinancialActivityMappingComponent } from './view-financial-activity-mapping.component';

describe('ViewFinancialActivityMappingComponent', () => {
  let navigate: jest.Mock;
  let handle: jest.Mock;

  function confirmDelete(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ financialActivityAccount: { id: 5 } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: AccountingService, useValue: { deleteFinancialActivityAccount: () => of(response) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    TestBed.runInInjectionContext(() => new ViewFinancialActivityMappingComponent()).deleteFinancialActivityAccount();
  }

  it('leaves the page after the mapping is deleted', () => {
    confirmDelete({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toEqual(['/accounting/financial-activity-mappings']);
  });

  it('stays on the mapping when the delete waits for approval', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    confirmDelete(held);

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).not.toHaveBeenCalled();
  });
});
