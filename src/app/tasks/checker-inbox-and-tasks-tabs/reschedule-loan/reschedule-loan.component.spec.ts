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
import { TranslateService } from '@ngx-translate/core';
import { NEVER, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { TasksService } from '../../tasks.service';
import { RescheduleLoanComponent } from './reschedule-loan.component';

describe('RescheduleLoanComponent', () => {
  const submitBatchData = jest.fn((_requests: any[]) => NEVER);
  let component: RescheduleLoanComponent;

  beforeEach(() => {
    submitBatchData.mockClear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              rescheduleLoansData: [
                { id: 1, clientName: 'Asha' },
                { id: 2, clientName: 'Juma' }
              ]
            })
          }
        },
        { provide: Router, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: TasksService, useValue: { submitBatchData } },
        { provide: Dates, useValue: { formatDate: () => '15 October 2026' } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new RescheduleLoanComponent());
  });

  const approvedUrls = () => {
    component.bulkLoanRescheduleRequest('approve');
    return submitBatchData.mock.calls[0][0].map((request) => request.relativeUrl);
  };

  it('approves only the requests that match the filter', () => {
    component.applyFilter('Asha');
    component.masterToggle();

    expect(approvedUrls()).toEqual(['rescheduleloans/1?command=approve']);
  });

  it('drops a selected request once the filter hides it', () => {
    component.masterToggle();
    component.applyFilter('Juma');

    expect(approvedUrls()).toEqual(['rescheduleloans/2?command=approve']);
  });
});
