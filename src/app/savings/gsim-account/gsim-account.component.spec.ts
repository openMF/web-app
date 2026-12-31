/**
 * Copyright since 2026 Mifos Initiative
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
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { AlertService } from 'app/core/alert/alert.service';
import { SettingsService } from 'app/settings/settings.service';
import { GsimAccountActionComponent } from './gsim-account-action/gsim-account-action.component';
import { GsimAccountComponent } from './gsim-account.component';
import { GsimAccount, GsimCommand, GsimSavingsStatus } from './gsim-account.model';
import { GsimAccountService } from './gsim-account.service';

const PENDING: GsimSavingsStatus = {
  id: 100,
  code: 'savingsAccountStatusType.submitted.and.pending.approval',
  value: 'Submitted and pending approval',
  submittedAndPendingApproval: true,
  approved: false,
  active: false,
  closed: false
};
const APPROVED: GsimSavingsStatus = {
  id: 200,
  code: 'savingsAccountStatusType.approved',
  value: 'Approved',
  submittedAndPendingApproval: false,
  approved: true,
  active: false,
  closed: false
};
const ACTIVE: GsimSavingsStatus = {
  id: 300,
  code: 'savingsAccountStatusType.active',
  value: 'Active',
  submittedAndPendingApproval: false,
  approved: true,
  active: true,
  closed: false
};
const CLOSED: GsimSavingsStatus = {
  id: 600,
  code: 'savingsAccountStatusType.closed',
  value: 'Closed',
  submittedAndPendingApproval: false,
  approved: false,
  active: false,
  closed: true
};

const CURRENCY = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, inMultiplesOf: 0, displaySymbol: '$' };
const NAMES = [
  'Asha',
  'Bina',
  'Chandra'
];

describe('GSIM account', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<GsimAccountComponent>;
  let permissions: string[];
  let routeData: BehaviorSubject<{ gsimData: GsimAccount }>;

  const element = () => fixture.nativeElement as HTMLElement;
  const groupActions = () =>
    Array.from(element().querySelectorAll<HTMLButtonElement>('.group-actions button')).map((button) =>
      button.textContent.trim()
    );
  const notice = () => element().querySelector('.notice')?.textContent.replace(/\s+/g, ' ').trim();
  const form = () =>
    fixture.debugElement.query(By.directive(GsimAccountActionComponent))?.componentInstance as
      GsimAccountActionComponent | undefined;

  beforeEach(() => (permissions = ['ALL_FUNCTIONS']));

  afterEach(() => http.verify());

  /** Answers the requests that make up the account: the GSIM list, the group and each member account. */
  function answerAccount(statuses: GsimSavingsStatus[], balances: (number | null)[] = statuses.map(() => 0)) {
    http.expectOne('/groups/3/gsimaccounts?parentGSIMAccountNo=000000007').flush([
      { gsimId: 9, groupId: 3, accountNumber: '000000006', childGSIMAccounts: [] },
      {
        gsimId: 7,
        groupId: 3,
        accountNumber: '000000007',
        childGSIMAccounts: statuses.map((status, index) => ({
          id: index + 11,
          displayName: `(${index + 1}) ${NAMES[index]}`,
          accountNo: `00000000${index + 71}`,
          productName: 'Group Savings',
          currency: CURRENCY,
          status
        }))
      }
    ]);
    http.expectOne('/groups/3').flush({ name: 'Sunrise Savers' });
    statuses.forEach((status, index) => {
      const request = http.expectOne(`/savingsaccounts/${index + 11}`);
      if (balances[index] === null) {
        request.flush(null, { status: 500, statusText: 'Server Error' });
      } else {
        request.flush({
          id: index + 11,
          clientId: index + 1,
          clientName: NAMES[index],
          status,
          summary: { accountBalance: balances[index] },
          timeline: { submittedOnDate: [
              2026,
              12,
              10
            ], approvedOnDate: [
              2026,
              12,
              11
            ], activatedOnDate: [
              2026,
              12,
              12
            ] }
        });
      }
    });
  }

  function render(statuses: GsimSavingsStatus[], balances?: (number | null)[]) {
    TestBed.configureTestingModule({
      imports: [
        GsimAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNativeDateAdapter(),
        DatePipe,
        DecimalPipe,
        { provide: AlertService, useValue: { alert: jest.fn() } },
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
    let account: GsimAccount;
    TestBed.inject(GsimAccountService)
      .getAccount('000000007', '3')
      .subscribe((loaded) => (account = loaded));
    answerAccount(statuses, balances);
    routeData = new BehaviorSubject({ gsimData: account });
    fixture = TestBed.createComponent(GsimAccountComponent);
    fixture.detectChanges();
    return account;
  }

  function open(command: GsimCommand): GsimAccountActionComponent {
    fixture.componentInstance.activeCommand.set(command);
    fixture.detectChanges();
    if (command === 'gsimDeposit' || command === 'close') {
      http.expectOne('/paymenttypes').flush([{ id: 4, name: 'Cash' }]);
    }
    return form();
  }

  function submit(url: string): TestRequest {
    form().submit();
    fixture.detectChanges();
    return http.expectOne(url);
  }

  const command = (name: GsimCommand) => `/savingsaccounts/gsimcommands/7?command=${name}`;

  describe('account', () => {
    it('shows the group, the GSIM account number and the balance of every member', () => {
      const account = render(
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          100,
          0.1,
          0.2
        ]
      );

      expect(account.groupName).toBe('Sunrise Savers');
      expect(account.accountNo).toBe('000000007');
      expect(
        account.members.map(({ clientName, balance }) => [
          clientName,
          balance
        ])
      ).toEqual([
        [
          'Asha',
          100
        ],
        [
          'Bina',
          0.1
        ],
        [
          'Chandra',
          0.2
        ]
      ]);
      expect(fixture.componentInstance.totalBalance()).toBe(100.3);
      expect(element().querySelector('.summary').textContent).toContain('000000007');
    });

    it('locks the actions when a member account can not be read', () => {
      const account = render(
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          100,
          null,
          0
        ]
      );

      expect(account.incomplete).toBe(true);
      expect(account.members[1].balance).toBeUndefined();
      // The client is still taken from the display name "(2) Bina".
      expect(account.members[1].clientId).toBe(2);

      // The member is listed as active, but its transactions page could not read the account either.
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.componentInstance.onRowClick(account.members[1]);
      expect(navigate).toHaveBeenCalledWith([
        '/clients',
        2
      ]);
      expect(groupActions()).toEqual([]);
      expect(notice()).toContain('labels.text.GSIM account not fully loaded');
    });

    it('opens the transactions of an active member account under the group', () => {
      render([
        ACTIVE,
        PENDING,
        PENDING
      ]);
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      fixture.componentInstance.onRowClick(fixture.componentInstance.account().members[0]);
      fixture.componentInstance.onRowClick(fixture.componentInstance.account().members[1]);

      expect(navigate.mock.calls).toEqual([
        [[
            '/groups',
            3,
            'savings-accounts',
            11,
            'transactions'
          ]],
        [[
            '/clients',
            2
          ]]
      ]);
    });

    it('keeps the member actions, under the group where the savings routes live', () => {
      render([
        ACTIVE,
        PENDING,
        APPROVED
      ]);
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      for (const icon of [
        'fa-arrow-up',
        'fa-check',
        'fa-check-circle',
        'fa-undo'
      ]) {
        element().querySelector<HTMLButtonElement>(`button:has(i.${icon})`).click();
      }

      expect(navigate.mock.calls.map(([route]) => route.join('/'))).toEqual([
        '/groups/3/savings-accounts/11/actions/Deposit',
        '/groups/3/savings-accounts/12/actions/Approve',
        '/groups/3/savings-accounts/13/actions/Activate',
        '/groups/3/savings-accounts/13/actions/Undo Approval'
      ]);
    });
  });

  describe('group actions', () => {
    it.each([
      [
        [
          PENDING,
          PENDING,
          PENDING
        ],
        [
          'labels.menus.Approve',
          'labels.menus.Reject'
        ]
      ],
      [
        [
          APPROVED,
          APPROVED,
          APPROVED
        ],
        [
          'labels.menus.Activate',
          'labels.menus.Undo Approval'
        ]
      ],
      [
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          'labels.menus.Deposit',
          'labels.menus.Close'
        ]
      ],
      [
        [
          CLOSED,
          CLOSED,
          CLOSED
        ],
        []
      ]
    ])('offers the actions every member account is ready for', (statuses, actions) => {
      render(statuses);

      expect(groupActions()).toEqual(actions);
    });

    it('offers only the deposit when some member accounts are not active, and says why', () => {
      render([
        ACTIVE,
        ACTIVE,
        PENDING
      ]);

      expect(groupActions()).toEqual(['labels.menus.Deposit']);
      expect(notice()).toContain('labels.text.GSIM members have different statuses');
    });

    it('closes the form on Cancel without sending anything', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('approve');

      element()
        .querySelector<HTMLButtonElement>('mifosx-gsim-account-action mat-card-actions button[type="button"]')
        .click();
      fixture.detectChanges();

      expect(form()).toBeUndefined();
      expect(groupActions()).toEqual([
        'labels.menus.Approve',
        'labels.menus.Reject'
      ]);
    });
  });

  describe('requests', () => {
    it('approves on the date entered', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('approve').form.patchValue({ note: ' ok ' });

      expect(submit(command('approve')).request.body).toEqual({
        approvedOnDate: '20 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        note: 'ok'
      });
    });

    it('activates without a note, which Fineract does not read', () => {
      render([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
      open('activate');

      expect(submit(command('activate')).request.body).toEqual({
        activatedOnDate: '20 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
    });

    it('undoes an approval without a date', () => {
      render([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
      open('undoapproval');

      expect(submit(command('undoapproval')).request.body).toEqual({});
    });

    it('takes the earliest deposit date from the members who pay something', () => {
      render([
        ACTIVE,
        ACTIVE
      ]);
      fixture.componentInstance.account().members[1].timeline = { activatedOnDate: [
          2026,
          12,
          20
        ] };
      const action = open('gsimDeposit');
      expect(action.minDate()).toEqual(new Date(2026, 11, 20));

      action.form.controls.amounts.setValue([
        10,
        null
      ]);
      expect(action.minDate()).toEqual(new Date(2026, 11, 12));

      action.form.controls.amounts.setValue([
        10,
        5
      ]);
      expect(action.minDate()).toEqual(new Date(2026, 11, 20));
    });

    it('shows the total with the decimal places of the currency', () => {
      render([
        ACTIVE,
        ACTIVE
      ]);
      fixture.componentInstance.account.set({
        ...fixture.componentInstance.account(),
        currency: { ...CURRENCY, decimalPlaces: 3 }
      });
      const action = open('gsimDeposit');
      action.form.controls.amounts.setValue([
        0.001,
        null
      ]);
      fixture.detectChanges();

      const total = Array.from(element().querySelectorAll('strong')).find((node) => node.textContent.includes('USD'));
      expect(total.textContent).toContain('USD 0.001');
    });

    it('deposits what each member pays, leaves out members at 0 and adds up the total', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);
      const action = open('gsimDeposit');
      action.form.patchValue({ paymentTypeId: 4 });
      action.form.controls.amounts.setValue([
        100,
        0,
        50.25
      ]);

      expect(action.total).toBe(150.25);
      expect(submit('/savingsaccounts/11/transactions?command=gsimDeposit').request.body).toEqual({
        savingsArray: [
          11,
          13
        ].map((childAccountId, index) => ({
          transactionDate: '20 December 2026',
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
          paymentTypeId: 4,
          childAccountId,
          transactionAmount: [
            100,
            50.25
          ][index]
        }))
      });
    });

    it('needs a payment type and an amount for a deposit, as Fineract refuses one without them', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);
      const action = open('gsimDeposit');

      action.form.controls.amounts.setValue([
        10,
        null,
        null
      ]);
      expect(action.canSubmit).toBe(false);
      action.form.patchValue({ paymentTypeId: 4 });
      expect(action.canSubmit).toBe(true);
      action.form.controls.amounts.setValue([
        0,
        null,
        null
      ]);
      expect(action.canSubmit).toBe(false);
      action.form.controls.amounts.setValue([
        1.005,
        null,
        null
      ]);
      expect(action.canSubmit).toBe(false);
    });

    it('closes without the balance, or withdraws it with a payment type', () => {
      render([
        ACTIVE,
        ACTIVE,
        ACTIVE
      ]);
      const action = open('close');

      expect(action.canSubmit).toBe(true);
      action.form.controls.withdrawBalance.setValue(true);
      expect(action.canSubmit).toBe(false);
      action.form.patchValue({ paymentTypeId: 4 });

      expect(submit(command('close')).request.body).toEqual({
        closedOnDate: '20 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
        paymentTypeId: 4,
        withdrawBalance: true
      });
    });
  });

  describe('after an action', () => {
    it('reads the accounts again and offers the next actions', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('approve');
      submit(command('approve')).flush({ resourceId: 13 });
      answerAccount([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
      fixture.detectChanges();

      expect(groupActions()).toEqual([
        'labels.menus.Activate',
        'labels.menus.Undo Approval'
      ]);
      expect(notice()).toBeUndefined();
    });

    it('names the members the action did not change, as Fineract only answers for the last one', () => {
      render([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
      open('activate');
      submit(command('activate')).flush({ resourceId: 13 });
      answerAccount([
        ACTIVE,
        APPROVED,
        ACTIVE
      ]);
      fixture.detectChanges();

      expect(notice()).toContain('labels.text.GSIM members not changed Bina');
    });

    it('names the members whose deposit is missing from their balance', () => {
      render(
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          5,
          5,
          5
        ]
      );
      const action = open('gsimDeposit');
      action.form.patchValue({ paymentTypeId: 4 });
      action.form.controls.amounts.setValue([
        10,
        null,
        20
      ]);
      submit('/savingsaccounts/11/transactions?command=gsimDeposit').flush({ resourceId: 13 });
      answerAccount(
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          15,
          5,
          5
        ]
      );
      fixture.detectChanges();

      expect(notice()).toContain('labels.text.GSIM members not changed Chandra');
      expect(notice()).not.toContain('Bina');
    });

    it('does not name a member whose balance moved by another amount, and checks again after an incomplete read', () => {
      render(
        [
          ACTIVE,
          ACTIVE
        ],
        [
          100,
          100
        ]
      );
      const action = open('gsimDeposit');
      action.form.patchValue({ paymentTypeId: 4 });
      action.form.controls.amounts.setValue([
        10,
        10
      ]);
      submit('/savingsaccounts/11/transactions?command=gsimDeposit').flush({ resourceId: 13 });
      answerAccount(
        [
          ACTIVE,
          ACTIVE
        ],
        [
          105,
          null
        ]
      );
      fixture.detectChanges();
      expect(notice()).toContain('labels.text.GSIM account not fully loaded');

      fixture.componentInstance.reload();
      answerAccount(
        [
          ACTIVE,
          ACTIVE
        ],
        [
          105,
          100
        ]
      );
      fixture.detectChanges();

      expect(notice()).toContain('labels.text.GSIM members not changed Bina');
      expect(notice()).not.toContain('Asha');
    });

    it('says the action was sent for approval when maker-checker holds it, and offers nothing else', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('approve');
      submit(command('approve')).flush({ commandId: 42, rollbackTransaction: false });
      fixture.detectChanges();

      expect(notice()).toContain('labels.text.Sent for approval');
      expect(groupActions()).toEqual([]);
    });

    it('keeps the form open when Fineract refuses the action', () => {
      render(
        [
          ACTIVE,
          ACTIVE,
          ACTIVE
        ],
        [
          10,
          0,
          0
        ]
      );
      open('close');
      submit(command('close')).flush({ errors: [] }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();

      expect(form()?.form.enabled).toBe(true);
    });

    it('says why Fineract refused a deposit, and clears it on the next try', () => {
      render([
        ACTIVE,
        ACTIVE
      ]);
      const action = open('gsimDeposit');
      action.form.patchValue({ paymentTypeId: 4 });
      action.form.controls.amounts.setValue([
        10,
        null
      ]);
      submit('/savingsaccounts/11/transactions?command=gsimDeposit').flush(
        { userMessageGlobalisationCode: 'error.msg.savings.product.transaction.deposits.disabled' },
        { status: 403, statusText: 'Forbidden' }
      );
      fixture.detectChanges();

      expect(element().querySelector('[role="alert"]')?.textContent).toContain(
        'FinancialControls.Errors.deposits.disabled'
      );
      expect(action.form.enabled).toBe(true);

      const retry = submit('/savingsaccounts/11/transactions?command=gsimDeposit');
      fixture.detectChanges();
      expect(element().querySelector('[role="alert"]')).toBeNull();
      retry.flush({ errors: [] }, { status: 400, statusText: 'Bad Request' });
    });

    it('locks the actions when the answer is lost, as the action may have run', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('reject');
      submit(command('reject')).flush(null, { status: 502, statusText: 'Bad Gateway' });
      fixture.detectChanges();

      expect(form()).toBeUndefined();
      expect(groupActions()).toEqual([]);
      expect(notice()).toContain('labels.text.GSIM action may have been applied');
    });

    it('keeps the user on the page while an action is running', () => {
      render([
        PENDING,
        PENDING,
        PENDING
      ]);
      open('approve');
      form().submit();
      const request = http.expectOne(command('approve'));

      expect(fixture.componentInstance.isCommandRunning()).toBe(true);
      request.flush({ resourceId: 13 });
      expect(fixture.componentInstance.isCommandRunning()).toBe(false);
      answerAccount([
        APPROVED,
        APPROVED,
        APPROVED
      ]);
    });
  });
});
