/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { OrganizationService } from '../../organization.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { EditAdhocQueryComponent } from './edit-adhoc-query.component';

describe('EditAdhocQueryComponent', () => {
  const route = {
    data: of({
      adhocQueryAndTemplate: {
        id: 5,
        name: 'Loans',
        query: 'select id from m_loan',
        tableName: 'loan_ids',
        tableFields: 'id',
        email: '',
        isActive: true,
        reportRunFrequency: 1,
        reportRunFrequencies: [{ id: 1, value: 'Daily' }]
      }
    })
  };

  let navigate: jest.Mock;
  let handle: jest.Mock;

  function submit(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
        { provide: OrganizationService, useValue: { updateAdhocQuery: jest.fn(() => of(response)) } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditAdhocQueryComponent());
    component.ngOnInit();
    component.submit();
  }

  it('opens the adhoc query after it is saved', () => {
    submit({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });

  it('hands a change that waits for approval to the pending approval service', () => {
    const held = { commandId: 8, rollbackTransaction: true };
    submit(held);

    expect(handle).toHaveBeenCalledWith(held, ['../'], { relativeTo: route });
    expect(navigate).not.toHaveBeenCalled();
  });
});
