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
import { of } from 'rxjs';
import { OrganizationService } from 'app/organization/organization.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ViewAdhocQueryComponent } from './view-adhoc-query.component';

describe('ViewAdhocQueryComponent', () => {
  let navigate: jest.Mock;
  let handle: jest.Mock;

  function deleteQuery(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ adhocQuery: { id: 5 } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: OrganizationService, useValue: { deleteAdhocQuery: jest.fn(() => of(response)) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    TestBed.runInInjectionContext(() => new ViewAdhocQueryComponent()).deleteAdhocQuery();
  }

  it('opens the list after the adhoc query is deleted', () => {
    deleteQuery({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledWith(['/organization/adhoc-query']);
  });

  it('stays on the adhoc query when the delete waits for approval', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    deleteQuery(held);

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).not.toHaveBeenCalled();
  });
});
