/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SelectionModel } from '@angular/cdk/collections';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { TasksService } from '../../tasks.service';
import { CouncilApprovalComponent } from './council-approval.component';

describe('CouncilApprovalComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  it('sends the business date, not the computer date, for every selected loan', () => {
    const submitBatchData = jest.fn().mockReturnValue(of([]));
    const formatDate = jest.fn((date: Date) => date);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ officesData: [], loansData: { pageItems: [] } }) } },
        {
          provide: Router,
          useValue: { url: '/', navigateByUrl: jest.fn().mockResolvedValue(true), navigate: jest.fn() }
        },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: TasksService, useValue: { submitBatchData } },
        { provide: Dates, useValue: { formatDate } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CouncilApprovalComponent());
    component.selection = new SelectionModel<any>(true, [
      { id: 11 },
      { id: 12 }
    ]);

    component.bulkLoanApproval();

    expect(formatDate).toHaveBeenCalledWith(businessDate, 'dd MMMM yyyy');
    const [requests] = submitBatchData.mock.calls[0];
    expect(requests.map((request: any) => request.relativeUrl)).toEqual([
      'loans/11?command=approve',
      'loans/12?command=approve'
    ]);
    requests.forEach((request: any) =>
      expect(JSON.parse(request.body).approvedOnDate).toBe(businessDate.toISOString())
    );
  });
});
