/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, ActivatedRouteSnapshot, RouterStateSnapshot, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AlertService } from 'app/core/alert/alert.service';
import { SettingsService } from 'app/settings/settings.service';
import { GlimAccountActionComponent } from './glim-account-action/glim-account-action.component';
import { GlimAccountComponent } from './glim-account.component';
import {
  GlimAccount,
  GlimCommand,
  GlimLoanStatus,
  GlimMemberResponse,
  GlimSummaryResponse
} from './glim-account.model';
import { GlimAccountService } from './glim-account.service';
import { stayWhileSubmittingGuard } from './stay-while-submitting.guard';

const PENDING: GlimLoanStatus = {
  id: 100,
  code: 'loanStatusType.submitted.and.pending.approval',
  value: 'Submitted and pending approval',
  pendingApproval: true
};
const APPROVED: GlimLoanStatus = {
  id: 200,
  code: 'loanStatusType.approved',
  value: 'Approved',
  waitingForDisbursal: true
};
const ACTIVE: GlimLoanStatus = { id: 300, code: 'loanStatusType.active', value: 'Active', active: true };
const REJECTED: GlimLoanStatus = { id: 500, code: 'loanStatusType.rejected', value: 'Rejected' };

const NAMES = [
  'Amina',
  'Grace',
  'Daniel'
];
const PRINCIPALS = [
  500,
  700,
  300
];

/** The rows of GET /loans/glimAccount/7, which have no status. */
const memberRows: GlimMemberResponse[] = NAMES.map((clientName, index) => ({
  glimId: 7,
  groupId: 3,
  clientId: index + 1,
  clientName,
  childLoanId: index + 11,
  childLoanAccountNo: `00${index + 11}`,
  childPrincipalAmount: PRINCIPALS[index],
  parentAccountNo: '000000007',
  parentPrincipalAmount: 1500
}));

/** GET /groups/3/glimaccounts with another GLIM account first, and the loans in another order than the rows. */
function summaries(statuses: GlimLoanStatus[]): GlimSummaryResponse[] {
  const loans = statuses.map((status, index) => ({
    id: index + 11,
    accountNo: `00${index + 11}`,
    productName: 'Group Loan',
    status,
    currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
    ...(status.active ? { loanBalance: PRINCIPALS[index] + 0.1, amountPaid: 10 } : {}),
    timeline: {
      submittedOnDate: [
        2026,
        12,
        10 + index
      ],
      approvedOnDate: [
        2026,
        12,
        15
      ],
      expectedDisbursementDate: [
        2026,
        12,
        28
      ],
      actualDisbursementDate: [
        2026,
        12,
        16
      ]
    }
  }));
  return [
    { glimId: 6, accountNumber: '000000006', childGLIMAccounts: [{ id: 99, accountNo: '0099', status: REJECTED }] },
    { glimId: 7, accountNumber: '000000007', childGLIMAccounts: loans.reverse() }
  ];
}

describe('GLIM account', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<GlimAccountComponent>;
  let permissions: string[];
  let alert: jest.Mock;
  let routeData: BehaviorSubject<{ glimData: GlimAccount }>;

  const element = () => fixture.nativeElement as HTMLElement;
  const buttons = (selector: string) =>
    Array.from(element().querySelectorAll<HTMLButtonElement>(selector)).map((button) => button.textContent.trim());
  const groupActions = () => buttons('.group-actions button');
  const form = () =>
    fixture.debugElement.query(By.directive(GlimAccountActionComponent))?.componentInstance as
      GlimAccountActionComponent | undefined;

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    alert = jest.fn();
  });

  afterEach(() => http.verify());

  /** Answers the two requests that make up the account. */
  function answerAccount(statuses: GlimLoanStatus[]) {
    http.expectOne('/loans/glimAccount/7').flush(memberRows);
    http.expectOne('/groups/3/glimaccounts').flush(summaries(statuses));
  }

  /** Shows the page, without statuses and balances when those can't be read (`null`). */
  function render(statuses: GlimLoanStatus[] | null) {
    TestBed.configureTestingModule({
      imports: [
        GlimAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNativeDateAdapter(),
        DatePipe,
        DecimalPipe,
        { provide: AlertService, useValue: { alert } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 20),
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: '2'
          }
        },
        { provide: ActivatedRoute, useFactory: () => ({ data: routeData }) }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    let account: GlimAccount;
    TestBed.inject(GlimAccountService)
      .getAccount('7', '3')
      .subscribe((loaded) => (account = loaded));
    if (statuses) {
      answerAccount(statuses);
    } else {
      http.expectOne('/loans/glimAccount/7').flush(memberRows);
      http.expectOne('/groups/3/glimaccounts').flush(null, { status: 500, statusText: 'Server Error' });
    }
    routeData = new BehaviorSubject({ glimData: account });
    fixture = TestBed.createComponent(GlimAccountComponent);
    fixture.detectChanges();
    return account;
  }

  function open(command: GlimCommand): GlimAccountActionComponent {
    fixture.componentInstance.activeCommand.set(command);
    fixture.detectChanges();
    if (command === 'disburse' || command === 'glimrepayment') {
      http.expectOne('/paymenttypes').flush([{ id: 4, name: 'Cash' }]);
    }
    return form();
  }

  function openRepayment(due: (number | null)[]): GlimAccountActionComponent {
    const action = open('glimrepayment');
    due.forEach((amount, index) => {
      const request = http.expectOne(`/loans/${index + 11}/transactions/template?command=repayment`);
      if (amount === null) {
        request.flush(null, { status: 500, statusText: 'Server Error' });
      } else {
        request.flush({ amount });
      }
    });
    fixture.detectChanges();
    return action;
  }

  function submit(command: GlimCommand): TestRequest {
    form().submit();
    fixture.detectChanges();
    return http.expectOne(`/loans/glimAccount/7?command=${command}`);
  }

  describe('member loans', () => {
    it('joins the clients with the status and balance of their loans', () => {
      const account = render([
        ACTIVE,
        PENDING,
        ACTIVE
      ]);

      expect(account.accountNo).toBe('000000007');
      expect(
        account.members.map(({ clientName, status }) => [
          clientName,
          status.value
        ])
      ).toEqual([
        [
          'Amina',
          'Active'
        ],
        [
          'Grace',
          'Submitted and pending approval'
        ],
        [
          'Daniel',
          'Active'
        ]
      ]);
      expect(account.members[0].loanBalance).toBe(500.1);
      expect(element().querySelectorAll('tr[mat-row]')[1].textContent).toContain(
        'labels.status.Submitted and pending approval'
      );
    });

    it('adds up the balances of the group without float noise', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);

      expect(fixture.componentInstance.totals()).toEqual({ principal: 1500, loanBalance: 1500.3, amountPaid: 30 });
    });

    it('shows the principal of the members, not the total Fineract keeps after an approval is undone', () => {
      memberRows.forEach((row) => (row.parentPrincipalAmount = 1450));
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      memberRows.forEach((row) => (row.parentPrincipalAmount = 1500));

      expect(element().querySelector('.summary').textContent).toContain('1,500.00');
    });

    it('still lists the members when their statuses can not be read, and offers the actions once they can', () => {
      render(null);

      expect(element().querySelectorAll('tr[mat-row]')).toHaveLength(3);
      expect(element().querySelector('[role=alert]').textContent).toContain('creditPayment.errors.loanDetails');
      expect(element().querySelector('.summary').textContent).not.toContain('labels.inputs.Loan Balance');
      expect(groupActions()).toEqual([]);

      element().querySelector<HTMLButtonElement>('[role=alert] button').click();
      answerAccount([
        PENDING,
        PENDING,
        PENDING
      ]);
      fixture.detectChanges();

      expect(element().querySelector('[role=alert]')).toBeNull();
      expect(groupActions()).toHaveLength(2);
    });

    it('offers Approve on a pending member loan', () => {
      render([
        PENDING,
        APPROVED,
        ACTIVE
      ]);

      expect(buttons('tr[mat-row] button')).toEqual([
        'labels.buttons.Approve',
        'labels.menus.Disburse'
      ]);
    });
  });

  describe('group actions', () => {
    const offered: [
      string,
      GlimLoanStatus[],
      string[]
    ][] = [
      [
        'all pending',
        [
          PENDING,
          PENDING,
          PENDING
        ],
        [
          'Approve',
          'Reject'
        ]
      ],
      [
        'all approved',
        [
          APPROVED,
          APPROVED,
          APPROVED
        ],
        [
          'Disburse',
          'Undo Approval'
        ]
      ],
      [
        'all active',
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          'Make Repayment',
          'Undo Disbursal'
        ]
      ],
      [
        'partly approved',
        [
          PENDING,
          APPROVED,
          APPROVED
        ],
        ['Approve']
      ],
      [
        'partly active',
        [
          ACTIVE,
          REJECTED,
          ACTIVE
        ],
        ['Make Repayment']
      ],
      [
        'all rejected',
        [
          REJECTED,
          REJECTED,
          REJECTED
        ],
        []
      ]
    ];
    it.each(offered)('offers what Fineract accepts when the loans are %s', (_name, statuses, labels) => {
      render(statuses);

      expect(groupActions()).toEqual(labels.map((label) => `labels.menus.${label}`));
    });

    it('explains why actions are missing when the loans have different statuses', () => {
      render([
        PENDING,
        APPROVED,
        APPROVED
      ]);

      expect(element().querySelector('.notice').textContent).toContain(
        'labels.text.GLIM members have different statuses'
      );
    });

    it('closes the form on Cancel without sending anything', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('reject');
      expect(groupActions()).toEqual([]);

      element().querySelector<HTMLButtonElement>('.glim-action button[type=button].mat-mdc-raised-button').click();
      fixture.detectChanges();

      expect(form()).toBeUndefined();
      expect(groupActions()).toHaveLength(2);
    });
  });

  describe('requests', () => {
    it('approves each member for the amount entered', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      const action = open('approve');
      expect(action.form.controls.amounts.value).toEqual(PRINCIPALS);
      action.form.controls.amounts.at(1).setValue(650);
      action.form.controls.note.setValue('  agreed  ');

      const { body } = submit('approve').request;

      const common = {
        approvedOnDate: '20 December 2026',
        expectedDisbursementDate: '28 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        note: 'agreed'
      };
      expect(body).toEqual({
        approvalFormData: [
          { ...common, loanId: 11, approvedLoanAmount: 500 },
          { ...common, loanId: 12, approvedLoanAmount: 650 },
          { ...common, loanId: 13, approvedLoanAmount: 300 }
        ],
        glimPrincipal: 1450,
        locale: 'en'
      });
    });

    it('approves only the pending members and keeps the others in the group principal', () => {
      render([
        PENDING,
        APPROVED,
        APPROVED
      ]);
      open('approve').form.controls.amounts.at(0).setValue(400);

      const { body } = submit('approve').request;

      expect(body.approvalFormData.map(({ loanId }: { loanId: number }) => loanId)).toEqual([11]);
      expect(body.glimPrincipal).toBe(1400);
    });

    it('sends the group principal without float noise', () => {
      render([
        PENDING,
        APPROVED,
        APPROVED
      ]);
      const { account } = fixture.componentInstance;
      account.update((glim) => ({
        ...glim,
        members: glim.members.map((member, index) => ({ ...member, principal: index === 1 ? 0.2 : 0 }))
      }));
      open('approve').form.controls.amounts.at(0).setValue(0.1);

      expect(submit('approve').request.body.glimPrincipal).toBe(0.3);
    });

    it('disburses without an amount, which Fineract would give to every member', () => {
      render([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
      open('disburse').form.controls.paymentTypeId.setValue(4);

      expect(submit('disburse').request.body).toEqual({
        actualDisbursementDate: '20 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        paymentTypeId: 4
      });
    });

    it('rejects on the date entered', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('reject').form.controls.date.setValue(new Date(2026, 11, 19));

      expect(submit('reject').request.body).toEqual({
        rejectedOnDate: '19 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
    });

    const undoCommands: [
      GlimCommand,
      GlimLoanStatus
    ][] = [
      [
        'undoapproval',
        APPROVED
      ],
      [
        'undodisbursal',
        ACTIVE
      ]
    ];
    it.each(undoCommands)('sends only the note with %s', (command, status) => {
      render([
        status,
        status,
        status
      ]);
      open(command).form.controls.note.setValue('wrong group');

      expect(submit(command).request.body).toEqual({ note: 'wrong group' });
    });

    it('repays what each member owes and leaves out members who pay nothing', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);
      const action = openRepayment([
        86.3,
        120.8,
        51.8
      ]);
      expect(action.form.controls.amounts.value).toEqual([
        86.3,
        120.8,
        51.8
      ]);
      action.form.controls.amounts.at(1).setValue(0);

      const common = { transactionDate: '20 December 2026', dateFormat: 'dd MMMM yyyy', locale: 'en' };
      expect(submit('glimrepayment').request.body).toEqual({
        formDataArray: [
          { ...common, loanId: 11, transactionAmount: 86.3 },
          { ...common, loanId: 13, transactionAmount: 51.8 }
        ],
        locale: 'en'
      });
    });
  });

  describe('validation', () => {
    it('needs an amount above zero for every member it approves', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      const action = open('approve');
      for (const amount of [
        null,
        0,
        -5
      ]) {
        action.form.controls.amounts.at(0).setValue(amount);
        expect(action.canSubmit).toBe(false);
      }
      action.submit();
      http.expectNone('/loans/glimAccount/7?command=approve');
    });

    it.each([
      [
        3,
        0.001,
        0.0001
      ],
      [
        2,
        0.01,
        1.014
      ],
      [
        0,
        1,
        0.5
      ]
    ])('approves amounts the currency can hold (%s decimals)', (decimalPlaces, allowed, refused) => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      const { account } = fixture.componentInstance;
      account.update((glim) => ({ ...glim, currency: { ...glim.currency, decimalPlaces } }));
      const action = open('approve');
      const amount = action.form.controls.amounts.at(0);

      amount.setValue(allowed);
      expect(action.canSubmit).toBe(true);

      amount.setValue(refused);
      amount.markAsTouched();
      fixture.detectChanges();
      expect(action.canSubmit).toBe(false);
      expect(element().querySelector('mat-error').textContent).toContain('errors.validation.maxDecimals');
    });

    it('asks for the amount of a member whose dues can not be read instead of skipping the loan', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);
      const action = openRepayment([
        50,
        null,
        30
      ]);

      expect(action.canSubmit).toBe(false);
      expect(element().querySelectorAll('mat-error')).toHaveLength(1);
      expect(element().querySelector('mat-error').textContent).toContain('labels.commons.required');

      action.form.controls.amounts.at(1).setValue(0);
      expect(action.canSubmit).toBe(true);
    });

    it('needs a repayment from at least one member and no negative amount', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);
      const action = openRepayment([
        0,
        0,
        0
      ]);
      expect(action.canSubmit).toBe(false);

      action.form.controls.amounts.at(0).setValue(20);
      expect(action.canSubmit).toBe(true);
      action.form.controls.amounts.at(2).setValue(-1);
      expect(action.canSubmit).toBe(false);
    });

    it('takes no date before the last member applied', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);

      expect(open('reject').minDate).toEqual(new Date(2026, 11, 12));
    });
  });

  describe('outcome', () => {
    const allPending = [
      PENDING,
      PENDING,
      PENDING
    ];

    it('sends the command once on a double click and shows the new statuses', () => {
      render(allPending);
      open('approve');
      const request = submit('approve');
      form().submit();
      expect(form().form.disabled).toBe(true);

      request.flush({ loanId: 13, resourceId: 13 });
      answerAccount([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
      fixture.detectChanges();

      expect(form()).toBeUndefined();
      expect(groupActions()).toEqual([
        'labels.menus.Disburse',
        'labels.menus.Undo Approval'
      ]);
    });

    it('keeps the entries when Fineract rejects the command', () => {
      render(allPending);
      open('approve').form.controls.amounts.at(0).setValue(450);

      submit('approve').flush({}, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(form().form.controls.amounts.at(0).value).toBe(450);
      expect(form().canSubmit).toBe(true);
    });

    it.each([
      0,
      200,
      504
    ])('offers no action after an unclear failure (status %s) until the loans are refreshed', (status) => {
      render(allPending);
      open('approve');

      const request = submit('approve');
      if (status === 0) {
        request.error(new ProgressEvent('error'));
      } else if (status === 200) {
        // What Angular reports when the body of a success is not JSON.
        request.error(new ProgressEvent('error'), { status, statusText: 'OK' });
      } else {
        request.flush(null, { status, statusText: 'Gateway Timeout' });
      }
      fixture.detectChanges();

      expect(element().querySelector('[role=alert]').textContent).toContain(
        'labels.text.GLIM action may have been applied'
      );
      expect(groupActions()).toEqual([]);
      expect(buttons('tr[mat-row] button')).toEqual([]);

      element().querySelector<HTMLButtonElement>('[role=alert] button').click();
      answerAccount(allPending);
      fixture.detectChanges();

      expect(element().querySelector('[role=alert]')).toBeNull();
      expect(groupActions()).toHaveLength(2);
    });

    it('keeps the user on the page while the command runs, except to sign out', () => {
      render(allPending);
      const canLeave = (url: string) =>
        stayWhileSubmittingGuard(
          fixture.componentInstance,
          {} as ActivatedRouteSnapshot,
          {} as RouterStateSnapshot,
          { url } as RouterStateSnapshot
        );
      const unload = () => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      open('approve');
      expect(canLeave('/clients')).toBe(true);
      expect(unload()).toBe(false);

      const request = submit('approve');
      expect(canLeave('/clients')).toBe(false);
      expect(canLeave('/login')).toBe(true);
      expect(unload()).toBe(true);
      const credentials = jest.spyOn(TestBed.inject(AuthenticationService), 'getCredentials').mockReturnValue(null);
      expect(unload()).toBe(false);
      credentials.mockRestore();

      request.flush({}, { status: 403, statusText: 'Forbidden' });
      expect(canLeave('/clients')).toBe(true);
      expect(unload()).toBe(false);
    });

    it('does not offer the same action again when the loans can not be reloaded', () => {
      render(allPending);
      open('approve');
      submit('approve').flush({ loanId: 13, resourceId: 13 });
      http.expectOne('/groups/3/glimaccounts');
      http.expectOne('/loans/glimAccount/7').flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(element().querySelector('[role=alert]').textContent).toContain('labels.text.GLIM account not reloaded');
      expect(groupActions()).toEqual([]);
    });

    it('does not offer the same action again when the new statuses can not be read', () => {
      render(allPending);
      open('approve');
      submit('approve').flush({ loanId: 13, resourceId: 13 });
      http.expectOne('/loans/glimAccount/7').flush(memberRows);
      http.expectOne('/groups/3/glimaccounts').flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(element().querySelector('[role=alert]').textContent).toContain('labels.text.GLIM account not reloaded');
      expect(groupActions()).toEqual([]);
    });

    it('keeps the account of the route when an earlier reload is still running', () => {
      const account = render(allPending);
      open('approve');
      submit('approve').flush({ loanId: 13, resourceId: 13 });
      const members = http.expectOne('/loans/glimAccount/7');
      const loans = http.expectOne('/groups/3/glimaccounts');

      routeData.next({ glimData: { ...account, glimId: 8, accountNo: '000000008' } });
      fixture.detectChanges();

      expect(members.cancelled).toBe(true);
      expect(loans.cancelled).toBe(true);
      expect(element().querySelector('.summary').textContent).toContain('000000008');
      expect(element().querySelector('[role=alert]')).toBeNull();
      expect(groupActions()).toHaveLength(2);
    });

    it('says the action waits for approval when maker-checker holds it', () => {
      render(allPending);
      open('approve');
      submit('approve').flush({ commandId: 21, rollbackTransaction: true });
      fixture.detectChanges();

      expect(alert).toHaveBeenCalledTimes(1);
      expect(element().querySelector('.notice').textContent).toContain('labels.text.Sent for approval');
      expect(groupActions()).toEqual([]);
    });
  });
});
