/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { RecurringDepositsService } from '../../recurring-deposits.service';
import { UndoApprovalRecurringDepositsAccountComponent } from './undo-approval-recurring-deposits-account.component';

describe('UndoApprovalRecurringDepositsAccountComponent', () => {
  it('sends undoapproval for the recurring deposit account', () => {
    const recurringDepositsService = { executeRecurringDepositsAccountCommand: jest.fn(() => of({})) };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: RecurringDepositsService, useValue: recurringDepositsService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { name: 'Undo Approval' } },
            parent: { snapshot: { params: { recurringDepositAccountId: '218' } } }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new UndoApprovalRecurringDepositsAccountComponent());
    component.ngOnInit();

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(
      '218',
      'undoapproval',
      {
        note: ''
      }
    );
  });
});
