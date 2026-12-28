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
import { SystemService } from '../../system.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ViewAccountNumberPreferenceComponent } from './view-account-number-preference.component';

describe('ViewAccountNumberPreferenceComponent', () => {
  let navigate: jest.Mock;
  let handle: jest.Mock;

  function deletePreference(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ accountNumberPreference: { id: 3 } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: SystemService, useValue: { deleteAccountNumberPreference: jest.fn(() => of(response)) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    TestBed.runInInjectionContext(() => new ViewAccountNumberPreferenceComponent()).delete();
  }

  it('opens the list after the preference is deleted', () => {
    deletePreference({ resourceId: 3 });

    expect(navigate).toHaveBeenCalledWith(['/system/account-number-preferences']);
  });

  it('stays on the preference when the delete waits for approval', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    deletePreference(held);

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).not.toHaveBeenCalled();
  });
});
