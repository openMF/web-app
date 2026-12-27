/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { stayWhileSubmittingGuard } from 'app/loans/glim-account/stay-while-submitting.guard';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { OrganizationService } from '../organization.service';
import { BulkLoanReassignmnetComponent } from './bulk-loan-reassignmnet.component';
import { OfficerTemplate, TemplateLoan, compareWorkload, isSubmittedAfter, toLoanRows } from './loan-handover';

const USD = { code: 'USD', decimalPlaces: 2 };
const loan = (id: number, fields: Partial<TemplateLoan> = {}): TemplateLoan => ({
  id,
  accountNo: `00${id}`,
  productName: 'Home Loan',
  status: { value: 'Active', active: true },
  currency: USD,
  timeline: { submittedOnDate: [
      2026,
      1,
      5
    ] },
  loanBalance: 100,
  ...fields
});

/** Officer 10 has four loans, of which loan 4 was submitted after the business date of the tests. */
const FROM_TEMPLATE: OfficerTemplate = {
  accountSummaryCollection: {
    clients: [
      { displayName: 'Zoe Client', loans: [
          loan(1),
          loan(2, { inArrears: true, loanBalance: 250.5 })
        ] },
      {
        displayName: 'Adam Client',
        loans: [loan(3, { status: { value: 'Closed (obligations met)', closed: true }, loanBalance: undefined })]
      }
    ],
    groups: [
      {
        displayName: 'Market Group',
        loans: [
          loan(4, { timeline: { submittedOnDate: [
                2026,
                9,
                2
              ] } }),
          loan(1)
        ]
      }
    ]
  }
};
const TO_TEMPLATE: OfficerTemplate = {
  accountSummaryCollection: { clients: [{ displayName: 'Own Client', loans: [loan(20)] }], groups: [] }
};

describe('BulkLoanReassignmnetComponent', () => {
  let component: BulkLoanReassignmnetComponent;
  let fixture: ComponentFixture<BulkLoanReassignmnetComponent>;
  let organizationService: { [method: string]: jest.Mock<(...args: any[]) => any> };
  let alertService: { alert: jest.Mock };
  let pendingApproval: { notify: jest.Mock };
  let navigate: any;

  const officeTemplate = (officeId: number) => ({
    officeId,
    loanOfficerOptions: [
      { id: officeId * 10, displayName: 'Officer, One' },
      { id: officeId * 10 + 1, displayName: 'Officer, Two' }
    ]
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const listedLoans = () => component.visibleLoans().map((row) => row.id);
  const movingLoans = () => component.moving().map((row) => row.id);

  const pickOffice = (officeId: number) => {
    component.bulkLoanForm.controls.officeId.setValue(officeId);
    component.loadOfficers();
  };
  const pickFrom = (officerId: number) => {
    component.bulkLoanForm.controls.fromLoanOfficerId.setValue(officerId);
    component.loadFromLoans();
  };
  const pickTo = (officerId: number) => {
    component.bulkLoanForm.controls.toLoanOfficerId.setValue(officerId);
    component.loadToLoans();
  };
  const pickAll = () => {
    pickOffice(1);
    pickFrom(10);
    pickTo(11);
  };

  beforeEach(async () => {
    organizationService = {
      getOfficeTemplate: jest.fn((officeId: string) => of(officeTemplate(Number(officeId)))),
      getOfficerTemplate: jest.fn((officerId: string) => of(officerId === '10' ? FROM_TEMPLATE : TO_TEMPLATE)),
      createLoanReassignment: jest.fn(() => of({ commandId: 5 }))
    };
    alertService = { alert: jest.fn() };
    pendingApproval = { notify: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [
        BulkLoanReassignmnetComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([]),
        provideNativeDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              offices: [
                { id: 1, name: 'Head Office' },
                { id: 2, name: 'Branch Office' }
              ]
            })
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: '2',
            businessDate: new Date(2026, 8, 1)
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions: ['BULKREASSIGN_LOAN'] })) }
        }
      ]
    }).compileComponents();

    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(BulkLoanReassignmnetComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should start with the business date and wait for an office before offering officers', () => {
    expect(component.bulkLoanForm.controls.assignmentDate.value).toEqual(new Date(2026, 8, 1));
    expect(component.bulkLoanForm.controls.fromLoanOfficerId.disabled).toBe(true);

    pickOffice(1);

    expect(component.bulkLoanForm.controls.fromLoanOfficerId.enabled).toBe(true);
    expect(component.officers().items).toHaveLength(2);
  });

  it('should list the loans by borrower, each once', () => {
    pickAll();
    fixture.detectChanges();

    expect(listedLoans()).toEqual([
      3,
      4,
      1,
      2
    ]);
    expect(element().querySelectorAll('.handover-loan')).toHaveLength(4);
  });

  it('should clear the officers and loans when the office changes', () => {
    pickAll();
    component.toggleLoan(1);
    organizationService.getOfficeTemplate.mockReturnValueOnce(new Subject<any>());

    pickOffice(2);

    expect(component.bulkLoanForm.controls.fromLoanOfficerId.value).toBeNull();
    expect(component.bulkLoanForm.controls.toLoanOfficerId.value).toBeNull();
    expect(component.officers().items).toEqual([]);
    expect(component.fromLoans().status).toBe('idle');
    expect(component.toLoans().status).toBe('idle');
    expect(movingLoans()).toEqual([]);
  });

  it('should drop the picked loans, and an officer that is now on both sides, when the From officer changes', () => {
    pickAll();
    component.toggleLoan(1);

    pickFrom(11);

    expect(movingLoans()).toEqual([]);
    expect(component.bulkLoanForm.controls.toLoanOfficerId.value).toBeNull();
    expect(component.toOfficers().map((officer) => officer.id)).toEqual([10]);
  });

  it('should ignore responses that arrive late for the previous office', () => {
    const office$ = new Subject<any>();
    const officer$ = new Subject<any>();
    pickOffice(1);
    organizationService.getOfficerTemplate.mockReturnValueOnce(officer$);
    pickFrom(10);
    organizationService.getOfficeTemplate.mockReturnValueOnce(office$);
    pickOffice(1);
    pickOffice(2);

    office$.next(officeTemplate(1));
    officer$.next(FROM_TEMPLATE);

    expect(component.officers().items).toEqual(officeTemplate(2).loanOfficerOptions);
    expect(component.fromLoans().items).toEqual([]);
  });

  it('should show the workload of both officers before and after', () => {
    pickAll();
    component.toggleLoan(2);

    const figures = (workload: ReturnType<typeof component.fromWorkload>) =>
      workload.map(({ before, after }) => [
        before,
        after
      ]);
    expect(figures(component.fromWorkload())).toEqual([
      [
        4,
        3
      ],
      [
        3,
        2
      ],
      [
        1,
        0
      ],
      [
        450.5,
        200
      ]
    ]);
    expect(figures(component.toWorkload())).toEqual([
      [
        1,
        2
      ],
      [
        1,
        2
      ],
      [
        0,
        1
      ],
      [
        100,
        350.5
      ]
    ]);
  });

  it('should select all only among the loans that match, and leave out the blocked ones', () => {
    pickAll();
    component.filterControl.setValue('ACTIVE');
    expect(listedLoans()).toEqual([
      4,
      1,
      2
    ]);

    component.toggleAll();
    expect(movingLoans()).toEqual([
      1,
      2
    ]);
    expect(component.allSelected()).toBe(true);

    component.searchControl.setValue('zoe 002');
    expect(listedLoans()).toEqual([2]);
    component.toggleAll();
    expect(movingLoans()).toEqual([1]);

    component.clearFilters();
    expect(component.someSelected()).toBe(true);
  });

  it('should select All again when the selected filter is clicked', async () => {
    pickAll();
    fixture.detectChanges();
    await fixture.whenStable();
    const chips = () => Array.from(element().querySelectorAll<HTMLElement>('mat-chip-option'));
    const selectedChips = () => chips().map((chip) => chip.classList.contains('mat-mdc-chip-selected'));
    const clickChip = (index: number) => {
      chips()[index].querySelector('button').click();
      fixture.detectChanges();
    };

    clickChip(0);
    expect(component.filterControl.value).toBe('ALL');
    expect(listedLoans()).toHaveLength(4);
    expect(selectedChips()).toEqual([
      true,
      false,
      false
    ]);

    clickChip(2);
    expect(listedLoans()).toEqual([2]);
    clickChip(2);
    expect(listedLoans()).toHaveLength(4);
    expect(selectedChips()).toEqual([
      true,
      false,
      false
    ]);
  });

  it('should leave out picked loans that were submitted after a new assignment date', () => {
    pickAll();
    component.toggleLoan(1);
    component.toggleLoan(4);
    expect(movingLoans()).toEqual([1]);

    component.bulkLoanForm.controls.assignmentDate.setValue(new Date(2026, 0, 1));
    fixture.detectChanges();

    expect(movingLoans()).toEqual([]);
    expect(element().querySelectorAll('.handover-loan-blocked')).toHaveLength(4);
  });

  it('should put a loan back from the receiving side', () => {
    pickAll();
    component.toggleLoan(1);
    fixture.detectChanges();

    element().querySelector<HTMLButtonElement>('.handover-remove').click();

    expect(movingLoans()).toEqual([]);
  });

  it('should submit only once and only with loans picked', () => {
    const submitButton = () => element().querySelector<HTMLButtonElement>('button[type="submit"]');
    pickAll();
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);
    component.submit();
    expect(organizationService.createLoanReassignment).not.toHaveBeenCalled();

    const response$ = new Subject<any>();
    organizationService.createLoanReassignment.mockReturnValueOnce(response$);
    component.toggleLoan(2);
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);
    component.submit();
    component.submit();

    expect(organizationService.createLoanReassignment).toHaveBeenCalledTimes(1);
    expect(organizationService.createLoanReassignment).toHaveBeenCalledWith({
      assignmentDate: '01 September 2026',
      fromLoanOfficerId: 10,
      toLoanOfficerId: 11,
      loans: [2],
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
  });

  it('should keep the user on the page until the request is answered, except to sign out', () => {
    const canLeave = (url: string) =>
      stayWhileSubmittingGuard(
        component,
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        { url } as RouterStateSnapshot
      );
    const unloadIsStopped = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const cancelButton = () => element().querySelector<HTMLButtonElement>('footer button[type="button"]');
    const response$ = new Subject<any>();
    organizationService.createLoanReassignment.mockReturnValueOnce(response$);
    let canLeaveOnNavigate: unknown;
    navigate.mockImplementation(() => {
      canLeaveOnNavigate = canLeave('/organization');
      return Promise.resolve(true);
    });
    pickAll();
    component.toggleLoan(1);
    fixture.detectChanges();
    expect(canLeave('/organization')).toBe(true);
    expect(unloadIsStopped()).toBe(false);
    expect(cancelButton().disabled).toBe(false);

    component.submit();
    fixture.detectChanges();
    expect(canLeave('/organization')).toBe(false);
    expect(canLeave('/login')).toBe(true);
    expect(unloadIsStopped()).toBe(true);
    expect(cancelButton().disabled).toBe(true);

    response$.next({ commandId: 5 });
    expect(canLeaveOnNavigate).toBe(true);
  });

  it('should confirm a batch that ran, although its response has no resource id', () => {
    pickAll();
    component.toggleLoan(1);
    component.submit();

    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    expect(pendingApproval.notify).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalled();
  });

  it('should tell when a checker has to approve the batch', () => {
    organizationService.createLoanReassignment.mockReturnValueOnce(of({ commandId: 5, rollbackTransaction: true }));
    pickAll();
    component.toggleLoan(1);
    component.submit();

    expect(pendingApproval.notify).toHaveBeenCalled();
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('should keep the picked loans when the request fails', () => {
    organizationService.createLoanReassignment.mockReturnValueOnce(throwError(() => new Error('refused')));
    pickAll();
    component.toggleLoan(1);
    component.submit();

    expect(movingLoans()).toEqual([1]);
    expect(component.isSubmitting()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should offer a retry when the loans cannot be loaded', () => {
    pickOffice(1);
    organizationService.getOfficerTemplate.mockReturnValueOnce(throwError(() => new Error('offline')));
    pickFrom(10);
    fixture.detectChanges();

    element().querySelector<HTMLButtonElement>('[role="alert"] button').click();

    expect(component.fromLoans().status).toBe('loaded');
  });
});

describe('loan handover', () => {
  it('should keep balances of different currencies apart', () => {
    const rows = toLoanRows({
      accountSummaryCollection: {
        clients: [
          { displayName: 'A', loans: [
              loan(1),
              loan(2, { currency: { code: 'KES', decimalPlaces: 0 }, loanBalance: 70 })
            ] }
        ]
      }
    });

    const amounts = compareWorkload(rows, [])
      .filter((figure) => figure.currency)
      .map(({ currency, decimals, before, after }) => ({ currency, decimals, before, after }));

    expect(amounts).toEqual([
      { currency: 'KES', decimals: 0, before: 70, after: 0 },
      { currency: 'USD', decimals: 2, before: 100, after: 0 }
    ]);
  });

  it('should allow a loan on the day it was submitted', () => {
    const [row] = toLoanRows({ accountSummaryCollection: { clients: [{ displayName: 'A', loans: [loan(1)] }] } });

    expect(isSubmittedAfter(row, new Date(2026, 0, 5, 15))).toBe(false);
    expect(isSubmittedAfter(row, new Date(2026, 0, 4, 15))).toBe(true);
    expect(isSubmittedAfter(row, null)).toBe(false);
  });
});
