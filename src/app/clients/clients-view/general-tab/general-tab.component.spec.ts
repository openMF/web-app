/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ClientsService } from 'app/clients/clients.service';
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../../environments/environment';
import { GeneralTabComponent } from './general-tab.component';

@Component({ imports: [GeneralTabComponent], template: '<mifosx-general-tab />' })
class HostComponent {}

const saving = (id: number, state = 'submitted.and.pending.approval', depositType = 'Fixed Deposit') => ({
  id,
  accountNo: String(id).padStart(9, '0'),
  productId: 1362,
  productName: 'INVERSION TOTAL',
  depositType: { value: depositType },
  status: {
    code: `savingsAccountStatusType.${state}`,
    value: state,
    submittedAndPendingApproval: state === 'submitted.and.pending.approval',
    active: state === 'active',
    closed: state === 'closed'
  },
  currency: { code: 'USD' },
  timeline: { submittedOnDate: [
      2026,
      10,
      1
    ] }
});

const originalAccounts = () => ({
  savingsAccounts: [
    saving(1, 'active', 'Savings'),
    ...[
      2,
      3,
      4,
      5
    ].map((id) => saving(id))
  ]
});

describe('GeneralTabComponent accounts', () => {
  let fixture: ComponentFixture<HostComponent>;
  let component: GeneralTabComponent;
  let routeData: BehaviorSubject<any>;

  beforeEach(async () => {
    routeData = new BehaviorSubject({ clientAccountsData: originalAccounts() });
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        provideRouter([]),
        DatePipe,
        DecimalPipe,
        { provide: ClientsService, useValue: {} },
        { provide: ReportsService, useValue: {} },
        { provide: AlertService, useValue: {} },
        { provide: SettingsService, useValue: { decimals: 2, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useFactory: (router: Router) => ({
            snapshot: router.routerState.root.snapshot,
            data: routeData,
            parent: { snapshot: { params: { clientId: '42' } } }
          }),
          deps: [Router]
        }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    component = fixture.debugElement.query(By.directive(GeneralTabComponent)).componentInstance;
  });

  const rows = () => Array.from(fixture.nativeElement.querySelectorAll('.account-row')) as HTMLElement[];
  function select(type: string) {
    const index = [
      'all',
      'loan',
      'savings',
      'fixed',
      'recurring',
      'shares'
    ].indexOf(type);
    fixture.nativeElement.querySelectorAll('.at-tab')[index].click();
    fixture.detectChanges();
  }
  function toggleClosed() {
    fixture.nativeElement.querySelector('.toggle-pill').click();
    fixture.detectChanges();
  }
  function load(accounts: any) {
    routeData.next({ clientAccountsData: accounts });
    fixture.detectChanges();
  }
  function count(type: string): number {
    const index = [
      'all',
      'loan',
      'savings',
      'fixed',
      'recurring',
      'shares'
    ].indexOf(type);
    return Number(fixture.nativeElement.querySelectorAll('.at-count')[index].textContent.trim());
  }

  it('renders all five authorized records, including four distinct FD accounts sharing one product', () => {
    expect(count('all')).toBe(5);
    expect(count('savings')).toBe(1);
    expect(count('fixed')).toBe(4);
    select('fixed');
    expect(rows()).toHaveLength(4);
    expect(rows().map((r) => r.querySelector('mifosx-account-number')?.textContent?.trim())).toEqual([
      '000000002',
      '000000003',
      '000000004',
      '000000005'
    ]);
    expect(new Set(component.savingAccounts.map((a) => a.id)).size).toBe(5);
    // Tailwind's global .fixed utility removes rows AND their contents from flow.
    expect(fixture.nativeElement.querySelector('.accounts-card .fixed')).toBeNull();
    expect(rows().every((r) => r.textContent?.includes('INVERSION TOTAL'))).toBe(true);
  });

  it.each([
    0,
    1
  ])('renders exactly %i FD records and the corresponding empty state', (size) => {
    load({ savingsAccounts: [saving(2)].slice(0, size) });
    select('fixed');
    expect(count('fixed')).toBe(size);
    expect(rows()).toHaveLength(size);
    expect(fixture.nativeElement.querySelectorAll('.acc-empty')).toHaveLength(size === 0 ? 1 : 0);
  });

  it('keeps pending, approved, active and matured accounts eligible with their original statuses', () => {
    const accounts = [
      'submitted.and.pending.approval',
      'approved',
      'active',
      'matured'
    ].map((s, i) => saving(i + 2, s));
    load({ savingsAccounts: accounts });
    select('fixed');
    expect(rows()).toHaveLength(4);
    // Labels follow the Fineract status code (WEB-1556), not the English value.
    expect(rows().map((r) => r.querySelector('.status-pill')?.textContent?.trim())).toEqual([
      'labels.status.Submitted and pending approval',
      'labels.status.Approved',
      'labels.status.Active',
      'labels.status.Matured'
    ]);
    expect(component.savingAccounts).toBe(accounts);
  });

  it('switches between non-closed and closed subsets, keeping every counter consistent', () => {
    load({ savingsAccounts: [
        saving(2),
        saving(3, 'approved'),
        saving(4, 'active'),
        saving(5, 'closed')
      ] });
    select('fixed');
    expect(count('fixed')).toBe(3);
    expect(rows()).toHaveLength(3);
    toggleClosed();
    expect(count('all')).toBe(1);
    expect(count('fixed')).toBe(1);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('000000005');
    select('savings');
    expect(count('savings')).toBe(0);
    expect(rows()).toHaveLength(0);
    select('fixed');
    expect(rows()).toHaveLength(1);
    toggleClosed();
    expect(count('fixed')).toBe(3);
    expect(rows()).toHaveLength(3);
  });

  it.each([
    'rejected',
    'withdrawn.by.applicant',
    'pre.mature.closure'
  ])('preserves the existing closed-group treatment of %s', (state) => {
    load({ savingsAccounts: [
        saving(2),
        saving(3, state)
      ] });
    select('fixed');
    expect(count('fixed')).toBe(1);
    expect(rows()).toHaveLength(1);
    toggleClosed();
    expect(count('fixed')).toBe(1);
    expect(rows()[0].textContent).toContain('000000003');
  });

  it('preserves all category tabs and repeated selection without duplicates or stale counts', () => {
    load({
      savingsAccounts: [
        ...originalAccounts().savingsAccounts,
        saving(6, 'active', 'Recurring Deposit')
      ],
      loanAccounts: [{ id: 20, status: { code: 'loanStatusType.active' } }],
      shareAccounts: [{ id: 30, status: { code: 'shareAccountStatusType.active' } }]
    });
    for (const [
      type,
      size
    ] of [
      [
        'all',
        8
      ],
      [
        'loan',
        1
      ],
      [
        'savings',
        1
      ],
      [
        'fixed',
        4
      ],
      [
        'recurring',
        1
      ],
      [
        'shares',
        1
      ],
      [
        'all',
        8
      ],
      [
        'fixed',
        4
      ],
      [
        'savings',
        1
      ],
      [
        'fixed',
        4
      ]
    ] as const) {
      select(type);
      expect(count(type)).toBe(size);
      expect(rows()).toHaveLength(size);
    }
  });

  it('shows the original amount of the most recently submitted loan as Last Loan Amount', () => {
    const loan = (id: number, originalLoan: number, submittedOnDate: number[]) => ({
      id,
      accountNo: String(id).padStart(9, '0'),
      productName: 'Personal Loan',
      status: { value: 'Closed (obligations met)', closed: true },
      currency: { code: 'USD' },
      originalLoan,
      timeline: { submittedOnDate }
    });
    load({
      loanAccounts: [
        loan(
          1,
          1000,
          [
            2025,
            1,
            10
          ]
        ),
        loan(
          2,
          5000,
          [
            2026,
            3,
            5
          ]
        ),
        loan(
          3,
          2500,
          [
            2025,
            11,
            20
          ]
        )
      ]
    });

    expect(component.performanceHistory.lastLoanAmount).toBe(5000);
  });

  it('shows Available Savings per currency and does not add USD and EUR balances together', () => {
    const account = (id: number, code: string, balances = {}) => ({
      ...saving(id, 'active', 'Savings'),
      currency: { code },
      ...balances
    });
    const shown = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.kpi-card.savings .kpi-value')).map((e: any) =>
        e.textContent.trim()
      );
    load({
      savingsAccounts: [
        account(1, 'USD', { accountBalance: 1000, availableBalance: 1000 }),
        account(2, 'EUR', { accountBalance: 500, availableBalance: 500 }),
        // Fineract before 1.15 sends no availableBalance
        account(3, 'USD', { accountBalance: 250 }),
        // all of it on hold
        account(4, 'CHF', { accountBalance: 300, availableBalance: 0 }),
        // empty account, Fineract sends no balance
        account(5, 'GBP')
      ]
    });
    expect(shown()).toEqual([
      '1,250.00 USD',
      '500.00 EUR',
      '0.00 CHF'
    ]);

    load({ savingsAccounts: [] });
    expect(shown()).toEqual(['0.00']);
  });

  describe('overpaid loan Transfer Funds permission', () => {
    let rbacEnabled: boolean;

    beforeEach(() => {
      rbacEnabled = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
    });

    afterEach(() => {
      environment.productionModeEnableRBAC = rbacEnabled;
    });

    it.each([
      [
        'CREATE_ACCOUNTTRANSFER',
        1
      ],
      [
        'DISBURSE_LOAN',
        0
      ]
    ])('with only %s renders %i Transfer Funds buttons', (permission, buttons) => {
      jest
        .spyOn(TestBed.inject(AuthenticationService), 'getCredentials')
        .mockReturnValue({ permissions: [permission] } as any);
      load({ loanAccounts: [{ id: 7, status: { code: 'loanStatusType.overpaid', overpaid: true } }] });

      expect(rows()).toHaveLength(1);
      expect(rows()[0].querySelectorAll('.fa-exchange')).toHaveLength(buttons);
    });
  });

  describe('loan shortcut permissions', () => {
    let rbacEnabled: boolean;

    beforeEach(() => {
      rbacEnabled = environment.productionModeEnableRBAC;
      environment.productionModeEnableRBAC = true;
    });

    afterEach(() => {
      environment.productionModeEnableRBAC = rbacEnabled;
    });

    it.each([
      { permission: 'APPROVE_WORKINGCAPITALLOAN', icon: '.fa-check', product: 'workingCapitalLoanAccounts' },
      { permission: 'DISBURSE_WORKINGCAPITALLOAN', icon: '.fa-flag', product: 'workingCapitalLoanAccounts' },
      { permission: 'APPROVE_LOAN', icon: '.fa-check', product: 'loanAccounts' },
      { permission: 'DISBURSE_LOAN', icon: '.fa-flag', product: 'loanAccounts' }
    ])('offers the $icon shortcut with $permission only on $product', ({ permission, icon, product }) => {
      jest
        .spyOn(TestBed.inject(AuthenticationService), 'getCredentials')
        .mockReturnValue({ permissions: [permission] } as any);
      const status =
        icon === '.fa-check'
          ? { code: 'loanStatusType.submitted.and.pending.approval', pendingApproval: true }
          : { code: 'loanStatusType.approved', waitingForDisbursal: true };

      const shortcuts = (loanProduct: string) => {
        load({ [loanProduct]: [{ id: 7, status }] });
        expect(rows()).toHaveLength(1);
        return rows()[0].querySelectorAll(icon).length;
      };

      expect(shortcuts('loanAccounts')).toBe(product === 'loanAccounts' ? 1 : 0);
      expect(shortcuts('workingCapitalLoanAccounts')).toBe(product === 'workingCapitalLoanAccounts' ? 1 : 0);
    });
  });

  it.each([
    { code: 'loanStatusType.approved', flags: { waitingForDisbursal: true }, closed: false, buttons: 1 },
    { code: 'loanStatusType.transfer.in.progress', flags: {}, closed: false, buttons: 0 },
    { code: 'loanStatusType.transfer.on.hold', flags: {}, closed: false, buttons: 0 },
    { code: 'loanStatusType.withdrawn.by.client', flags: {}, closed: true, buttons: 0 },
    { code: 'loanStatusType.rejected', flags: {}, closed: true, buttons: 0 }
  ])('renders $buttons Disburse buttons for $code', ({ code, flags, closed, buttons }) => {
    load({ loanAccounts: [{ id: 7, status: { code, ...flags } }] });
    if (closed) {
      toggleClosed();
    }

    expect(rows()).toHaveLength(1);
    expect(rows()[0].querySelectorAll('.fa-flag')).toHaveLength(buttons);
  });

  describe('loan repayment progress', () => {
    const loan = (code: string, flags: any, amounts: any) => ({
      id: 7,
      accountNo: '000000007',
      productName: 'Personal Loan',
      status: { code: `loanStatusType.${code}`, ...flags },
      currency: { code: 'USD' },
      originalLoan: 1000,
      ...amounts
    });
    const progress = () => rows()[0].querySelector('.acc-progress-pct').textContent.trim();

    it('is not full while interest is still due after the principal amount is paid', () => {
      load({ loanAccounts: [loan('active', { active: true }, { amountPaid: 1000, loanBalance: 48.08 })] });

      expect(progress()).toBe('95%');
    });

    it('is not shown as 100% while a small balance is still due', () => {
      load({ loanAccounts: [loan('active', { active: true }, { amountPaid: 1044, loanBalance: 4.08 })] });

      expect(progress()).toBe('99%');
    });

    it('is full once the loan is repaid, interest included', () => {
      load({
        loanAccounts: [
          loan('closed.obligations.met', { closed: true, closedObligationsMet: true }, { amountPaid: 1048.08 })
        ]
      });
      toggleClosed();

      expect(progress()).toBe('100%');
    });

    it('keeps a written-off loan measured against its principal', () => {
      load({
        loanAccounts: [loan('closed.written.off', { closed: true, closedWrittenOff: true }, { amountPaid: 290 })]
      });
      toggleClosed();

      expect(progress()).toBe('29%');
    });
  });

  it('skips a newer loan that has no disbursed amount yet for Last Loan Amount', () => {
    load({
      loanAccounts: [
        {
          id: 1,
          accountNo: '000000001',
          productName: 'Personal Loan',
          status: { value: 'Active', active: true },
          currency: { code: 'USD' },
          originalLoan: 5000,
          timeline: { submittedOnDate: [
              2025,
              6,
              1
            ] }
        },
        {
          id: 2,
          accountNo: '000000002',
          productName: 'Personal Loan',
          status: { value: 'Submitted and pending approval', pendingApproval: true },
          currency: { code: 'USD' },
          timeline: { submittedOnDate: [
              2026,
              2,
              1
            ] }
        }
      ]
    });

    expect(component.performanceHistory.lastLoanAmount).toBe(5000);
  });

  it('updates an already checked OnPush child after asynchronous route data arrives', async () => {
    select('fixed');
    await Promise.resolve();
    load({ savingsAccounts: [
        saving(9),
        saving(10)
      ] });
    expect(count('fixed')).toBe(2);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('000000009');
    load({});
    expect(count('all')).toBe(0);
    expect(rows()).toHaveLength(0);
  });

  it('uses each original account ID in its details and approval navigation', () => {
    select('fixed');
    const links = fixture.debugElement.queryAll(By.css('.account-row')).map((r) => r.injector.get(RouterLink));
    for (const [
      index,
      link
    ] of links.entries()) {
      expect(link.urlTree?.toString()).toBe(`/fixed-deposits-accounts/${index + 2}/general`);
    }
    const approval = fixture.debugElement.queryAll(By.css('.row-action')).map((r) => r.injector.get(RouterLink));
    expect(approval[2].urlTree?.toString()).toBe('/fixed-deposits-accounts/4/actions/Approve');
  });

  it.each([
    [
      'active',
      'Make Repayment'
    ],
    [
      'pendingApproval',
      'Approve'
    ],
    [
      'waitingForDisbursal',
      'Disburse'
    ]
  ])('passes the product type of an %s loan to its %s page', (status, action) => {
    // The two loan types have separate id sequences, so the same id can exist in both.
    const loan = { id: 7, status: { code: 'loanStatusType.test', [status]: true } };
    load({ loanAccounts: [loan], workingCapitalLoanAccounts: [loan] });

    const links = fixture.debugElement
      .queryAll(By.css('.row-action.primary'))
      .map((button) => button.injector.get(RouterLink).urlTree);

    expect(links.map((link) => link.queryParams['productType'])).toEqual([
      'loan',
      'working-capital'
    ]);
    expect(links.every((link) => decodeURI(link.toString()).includes(`/loans-accounts/7/actions/${action}`))).toBe(
      true
    );
  });

  it('does not invent balances or records absent from the authorized response', () => {
    load({ savingsAccounts: [saving(123)] });
    select('fixed');
    expect(count('all')).toBe(1);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].querySelector('.acc-balance-value')?.textContent?.trim()).toBe('');
    expect(component.savingAccounts[0].id).toBe(123);
  });
});
