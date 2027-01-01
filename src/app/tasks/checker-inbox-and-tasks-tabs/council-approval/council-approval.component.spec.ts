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
import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { TasksService } from '../../tasks.service';
import { CouncilApprovalComponent } from './council-approval.component';

describe('CouncilApprovalComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  function setup(options?: {
    officesData?: any[];
    loansData?: { pageItems: any[] };
    submitBatchData?: jest.Mock;
    getAllLoansToBeApproved?: jest.Mock;
    formatDate?: jest.Mock;
  }) {
    const submitBatchData = options?.submitBatchData ?? jest.fn().mockReturnValue(of([]));
    const getAllLoansToBeApproved =
      options?.getAllLoansToBeApproved ?? jest.fn().mockReturnValue(of({ pageItems: [] }));
    const formatDate = options?.formatDate ?? jest.fn((date: Date) => date);
    const alert = jest.fn();
    const navigateByUrl = jest.fn().mockResolvedValue(true);
    const navigate = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              officesData: options?.officesData ?? [],
              loansData: options?.loansData ?? { pageItems: [] }
            })
          }
        },
        {
          provide: Router,
          useValue: { url: '/checker-inbox-and-tasks/council-approval', navigateByUrl, navigate }
        },
        { provide: MatDialog, useValue: {} },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: TasksService, useValue: { submitBatchData, getAllLoansToBeApproved } },
        { provide: AlertService, useValue: { alert } },
        { provide: Dates, useValue: { formatDate } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CouncilApprovalComponent());
    return { component, submitBatchData, getAllLoansToBeApproved, formatDate, alert, navigateByUrl };
  }

  it('sends the business date, not the computer date, for every selected loan', () => {
    const { component, submitBatchData, formatDate } = setup();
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

  it('treats numeric 200 status codes as approved and ignores empty or malformed bodies', () => {
    const submitBatchData = jest.fn().mockReturnValue(
      of([
        { requestId: 1, statusCode: 200, body: '' },
        { requestId: 2, statusCode: '200', body: 'not-json' }
      ])
    );
    const { component, getAllLoansToBeApproved, alert, navigateByUrl } = setup({ submitBatchData });
    component.selection = new SelectionModel<any>(true, [
      { id: 11, accountNo: '000000011' },
      { id: 12, accountNo: '000000012' }
    ]);

    component.bulkLoanApproval();

    expect(getAllLoansToBeApproved).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('alerts with the account number and Fineract reason when batch items are refused', () => {
    const submitBatchData = jest.fn().mockReturnValue(
      of([
        {
          requestId: 1,
          statusCode: 400,
          body: JSON.stringify({
            defaultUserMessage: 'Loan Account Approval is not allowed.'
          })
        },
        {
          requestId: 2,
          statusCode: 500,
          body: 'not-json'
        },
        {
          requestId: 99,
          statusCode: 400,
          body: JSON.stringify({
            errors: [{ defaultUserMessage: 'Unknown item error.' }]
          })
        }
      ])
    );
    const { component, getAllLoansToBeApproved, alert, navigateByUrl } = setup({ submitBatchData });
    component.selection = new SelectionModel<any>(true, [
      { id: 11, accountNo: '000000011' },
      { id: 12, accountNo: '000000012' }
    ]);

    component.bulkLoanApproval();

    expect(getAllLoansToBeApproved).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith({
      type: 'labels.text.Council Approval',
      message:
        '000000011: Loan Account Approval is not allowed. 000000012: errors.error.server.internal.message Unknown item error.'
    });
    expect(navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('deselects loans hidden by the filter while keeping visible selections across offices', () => {
    const alice = { id: 1, clientName: 'Alice Smith', clientOfficeId: 1, status: { waitingForDisbursal: true } };
    const bob = { id: 2, clientName: 'Bob Jones', clientOfficeId: 1, status: { waitingForDisbursal: true } };
    const alicia = { id: 3, clientName: 'Alicia Keys', clientOfficeId: 2, status: { waitingForDisbursal: true } };
    const { component } = setup({
      officesData: [
        { id: 1, name: 'Office A' },
        { id: 2, name: 'Office B' }
      ],
      loansData: {
        pageItems: [
          alice,
          bob,
          alicia
        ]
      }
    });

    component.masterToggle(component.officesArray[0].dataSource.filteredData);
    component.masterToggle(component.officesArray[1].dataSource.filteredData);
    expect(component.selection.selected).toEqual([
      alice,
      bob,
      alicia
    ]);

    component.applyFilter('ali');

    expect(component.selection.selected).toEqual([
      alice,
      alicia
    ]);
    expect(component.isAllSelected(component.officesArray[0].dataSource.filteredData)).toBe(true);
    expect(component.isAllSelected(component.officesArray[1].dataSource.filteredData)).toBe(true);
  });
});
