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
import { SavingsService } from 'app/savings/savings.service';
import { UndoApprovalFixedDepositsAccountComponent } from './undo-approval-fixed-deposits-account.component';

describe('UndoApprovalFixedDepositsAccountComponent', () => {
  it('sends undoapproval for the fixed deposit account', () => {
    const savingsService = { executeSavingsAccountCommand: jest.fn(() => of({})) };
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: SavingsService, useValue: savingsService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { name: 'Undo Approval' } },
            parent: { snapshot: { params: { fixedDepositAccountId: '217' } } }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new UndoApprovalFixedDepositsAccountComponent());
    component.ngOnInit();

    component.submit();

    expect(savingsService.executeSavingsAccountCommand).toHaveBeenCalledWith('217', 'undoapproval', { note: '' });
  });
});
