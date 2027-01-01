/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SelectionModel } from '@angular/cdk/collections';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { EMPTY, of, Subject } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { TasksService } from '../../tasks.service';
import { LoanDisbursalComponent } from './loan-disbursal.component';

describe('LoanDisbursalComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  it('sends the business date, not the computer date, for every selected loan', () => {
    const submitBatchData = jest.fn().mockReturnValue(of([]));
    const formatDate = jest.fn((date: Date) => date);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ loansData: { pageItems: [] } }) } },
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
        { provide: TasksService, useValue: { submitBatchData, getAllLoansToBeDisbursed: () => of({ pageItems: [] }) } },
        { provide: Dates, useValue: { formatDate } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoanDisbursalComponent());
    component.selection = new SelectionModel<any>(true, [
      { id: 11 },
      { id: 12 }
    ]);

    component.bulkLoanDisbursal();

    expect(formatDate).toHaveBeenCalledWith(businessDate, 'dd MMMM yyyy');
    const [requests] = submitBatchData.mock.calls[0];
    expect(requests.map((request: any) => request.relativeUrl)).toEqual([
      'loans/11?command=disburse',
      'loans/12?command=disburse'
    ]);
    requests.forEach((request: any) =>
      expect(JSON.parse(request.body).actualDisbursementDate).toBe(businessDate.toISOString())
    );
  });

  describe('with loans waiting', () => {
    const waiting = (id: number, clientName: string) => ({
      id,
      clientName,
      accountNo: `00000000${id}`,
      status: { waitingForDisbursal: true }
    });
    const asha = waiting(1, 'Asha');
    const juma = waiting(2, 'Juma');
    const tasksService = { submitBatchData: jest.fn(), getAllLoansToBeDisbursed: jest.fn() };
    const alertService = { alert: jest.fn() };
    const markForCheck = jest.fn();
    let component: LoanDisbursalComponent;

    beforeEach(() => {
      jest.clearAllMocks();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({ loansData: { pageItems: [
                    asha,
                    juma
                  ] } })
            }
          },
          { provide: MatDialog, useValue: {} },
          { provide: TranslateService, useValue: { instant: (key: string) => key } },
          {
            provide: SettingsService,
            useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
          },
          { provide: TasksService, useValue: tasksService },
          { provide: AlertService, useValue: alertService },
          { provide: Dates, useValue: { formatDate: () => '15 October 2026' } },
          { provide: ChangeDetectorRef, useValue: { markForCheck } }
        ]
      });
      component = TestBed.runInInjectionContext(() => new LoanDisbursalComponent());
    });

    const selectedIds = () => component.selection.selected.map((loan) => loan.id);

    it('selects only the loans that match the filter', () => {
      component.applyFilter('Asha');
      component.masterToggle();

      expect(selectedIds()).toEqual([1]);
      expect(component.isAllSelected()).toBe(true);
    });

    it('drops a selected loan once the filter hides it', () => {
      component.masterToggle();
      expect(selectedIds()).toEqual([
        1,
        2
      ]);

      component.applyFilter('Juma');

      expect(selectedIds()).toEqual([2]);
    });

    it('takes a disbursed loan out of the queue and keeps the filter', () => {
      tasksService.submitBatchData.mockReturnValue(of([{ requestId: 1, statusCode: 200, body: '{"loanId":1}' }]));
      tasksService.getAllLoansToBeDisbursed.mockReturnValue(of({ pageItems: [juma] }));
      component.applyFilter('a');
      component.selection.select(asha);

      component.bulkLoanDisbursal();

      expect(component.dataSource.data).toEqual([juma]);
      expect(component.dataSource.filter).toBe('a');
      expect(selectedIds()).toEqual([]);
      expect(markForCheck).toHaveBeenCalled();
      expect(alertService.alert).not.toHaveBeenCalled();
    });

    it('shows a general reason when Fineract fails on a loan without giving one', () => {
      tasksService.submitBatchData.mockReturnValue(
        of([{ requestId: 1, statusCode: 500, body: '{"Exception":"server failure"}' }])
      );
      tasksService.getAllLoansToBeDisbursed.mockReturnValue(of({ pageItems: [juma] }));
      component.selection.select(juma);

      component.bulkLoanDisbursal();

      expect(alertService.alert).toHaveBeenCalledWith(
        expect.objectContaining({ message: '000000002: errors.error.server.internal.message' })
      );
    });

    it('keeps Disburse off until the queue is read again, so a loan cannot be sent twice', () => {
      const batch = new Subject<any[]>();
      const queue = new Subject<any>();
      tasksService.submitBatchData.mockReturnValue(batch);
      tasksService.getAllLoansToBeDisbursed.mockReturnValue(queue);
      component.selection.select(asha);

      component.bulkLoanDisbursal();
      expect(component.disbursing).toBe(true);
      expect(markForCheck).toHaveBeenCalledTimes(1); // Without it the button on the screen stays on.

      batch.next([{ requestId: 1, statusCode: 200, body: '{"loanId":1}' }]);
      batch.complete();
      expect(component.disbursing).toBe(true);

      queue.next({ pageItems: [juma] });
      queue.complete();
      expect(component.disbursing).toBe(false);
      expect(selectedIds()).toEqual([]);
    });

    it('takes the sent loans off the list when the queue cannot be read, so they cannot be sent again', () => {
      tasksService.submitBatchData.mockReturnValue(of([{ requestId: 1, statusCode: 200, body: '{"loanId":1}' }]));
      tasksService.getAllLoansToBeDisbursed.mockReturnValue(EMPTY);
      component.selection.select(asha);

      component.bulkLoanDisbursal();

      expect(component.disbursing).toBe(false);
      expect(selectedIds()).toEqual([]);
      expect(component.dataSource.data).toEqual([juma]);
    });

    it('refreshes the queue and names the loan when Fineract refuses one of them', () => {
      tasksService.submitBatchData.mockReturnValue(
        of([
          { requestId: 1, statusCode: 200, body: '{"loanId":1}' },
          {
            requestId: 2,
            statusCode: 400,
            body: '{"errors":[{"defaultUserMessage":"Loan Disbursal is not allowed."}]}'
          }
        ])
      );
      tasksService.getAllLoansToBeDisbursed.mockReturnValue(of({ pageItems: [juma] }));
      component.masterToggle();

      component.bulkLoanDisbursal();

      expect(component.dataSource.data).toEqual([juma]);
      expect(alertService.alert).toHaveBeenCalledWith(
        expect.objectContaining({ message: '000000002: Loan Disbursal is not allowed.' })
      );
    });
  });

  describe('Disburse button permission guard (WEB-2105)', () => {
    let rbacWasEnabled: boolean;

    beforeEach(() => {
      rbacWasEnabled = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
    });

    afterEach(() => {
      environment.productionModeEnableRBAC = rbacWasEnabled;
    });

    it.each([
      { permissions: ['DISBURSE_LOAN'], visible: true },
      {
        permissions: [
          'APPROVE_LOAN',
          'APPROVE_LOAN_CHECKER'
        ],
        visible: false
      }
    ])('renders Disburse=$visible when permissions=$permissions', async ({ permissions, visible }) => {
      const waitingLoan = {
        id: 1,
        clientId: 10,
        clientName: 'Asha',
        accountNo: '000000001',
        loanProductName: 'Personal Loan',
        principal: 1000,
        status: { waitingForDisbursal: true }
      };

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [
          LoanDisbursalComponent,
          TranslateModule.forRoot()
        ],
        providers: [
          DecimalPipe,
          provideNoopAnimations(),
          provideRouter([]),
          {
            provide: ActivatedRoute,
            useValue: { data: of({ loansData: { pageItems: [waitingLoan] } }) }
          },
          { provide: MatDialog, useValue: {} },
          {
            provide: SettingsService,
            useValue: {
              businessDate,
              dateFormat: 'dd MMMM yyyy',
              language: { code: 'en' },
              decimals: 2
            }
          },
          { provide: TasksService, useValue: { submitBatchData: jest.fn(), getAllLoansToBeDisbursed: jest.fn() } },
          { provide: AlertService, useValue: { alert: jest.fn() } },
          { provide: Dates, useValue: { formatDate: () => '15 October 2026' } },
          { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
        ]
      }).compileComponents();
      TestBed.inject(FaIconLibrary).addIcons(faCheck);

      const fixture = TestBed.createComponent(LoanDisbursalComponent);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('tr[mat-row]')).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('button.tasks-action-btn') !== null).toBe(visible);
    });
  });
});
