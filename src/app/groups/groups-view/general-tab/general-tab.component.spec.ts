/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { By } from '@angular/platform-browser';
import { TranslateModule } from '@ngx-translate/core';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { of } from 'rxjs';
import { GroupsService } from '../../groups.service';
import { GeneralTabComponent } from './general-tab.component';

describe('GeneralTabComponent - JLG loan application', () => {
  let component: GeneralTabComponent;
  let router: { navigate: jest.Mock };
  let route: any;

  const setUp = (groupActive: boolean) => {
    router = { navigate: jest.fn() };
    route = {
      data: of({
        groupAccountsData: { loanAccounts: [], savingsAccounts: [] },
        groupSummary: [{}],
        glimData: [],
        gsimData: []
      }),
      parent: { data: of({ groupViewData: { id: 2, active: groupActive, clientMembers: [] } }) }
    };
    TestBed.configureTestingModule({
      imports: [GeneralTabComponent],
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: GroupsService, useValue: {} }
      ]
    }).overrideTemplate(GeneralTabComponent, '');
    component = TestBed.createComponent(GeneralTabComponent).componentInstance;
  };

  it('allows an application for an active member of an active group', () => {
    setUp(true);
    expect(component.canApplyForJlgLoan({ id: 1, active: true })).toBe(true);
  });

  it('blocks it for a member who is not active yet', () => {
    setUp(true);
    expect(component.canApplyForJlgLoan({ id: 1, active: false })).toBe(false);
  });

  it('blocks it while the group is not active', () => {
    setUp(false);
    expect(component.canApplyForJlgLoan({ id: 1, active: true })).toBe(false);
  });

  it('opens the loan application for the member without opening the client page', () => {
    setUp(true);
    const event = { stopPropagation: jest.fn() } as unknown as MouseEvent;

    component.applyForJlgLoan({ id: 7, active: true }, event);

    expect(event.stopPropagation).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../loans-accounts',
        'create'
      ],
      { relativeTo: route, queryParams: { clientId: 7 } }
    );
  });
});

describe('GeneralTabComponent - deposit accounts', () => {
  const originalRbacEnabled = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbacEnabled;
  });

  const account = (id: number, depositType: string, code: string, flags: Record<string, boolean>) => ({
    id,
    accountNo: `00${id}`,
    productName: `Product ${id}`,
    depositType: { value: depositType },
    status: { id: 300, code: `savingsAccountStatusType.${code}`, value: code, ...flags },
    currency: { code: 'USD' },
    timeline: {}
  });
  const accounts = [
    account(41, 'Savings', 'active', { active: true }),
    account(42, 'Fixed Deposit', 'active', { active: true }),
    account(43, 'Recurring Deposit', 'active', { active: true }),
    account(44, 'Fixed Deposit', 'submitted.and.pending.approval', { submittedAndPendingApproval: true }),
    account(45, 'Recurring Deposit', 'approved', { approved: true }),
    account(46, 'Fixed Deposit', 'pre.mature.closure', { prematureClosed: true })
  ];

  /** Shows the tab with the accounts of the group. */
  async function render(savingsAccounts: unknown[], permissions = ['ALL_FUNCTIONS']) {
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        GeneralTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([
          {
            path: 'groups/13',
            data: { groupViewData: { id: 13, active: true } },
            children: [
              {
                path: 'general',
                component: GeneralTabComponent,
                data: { groupAccountsData: { savingsAccounts }, groupSummary: [{}] }
              }
            ]
          }
        ]),
        { provide: GroupsService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        Dates,
        DatePipe,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    const harness = await RouterTestingHarness.create('/groups/13/general');
    return harness.fixture;
  }

  /** The account ids of every table, by the heading above it. */
  function tables(fixture: ComponentFixture<unknown>): Record<string, string[]> {
    const shown: Record<string, string[]> = {};
    fixture.nativeElement.querySelectorAll('table').forEach((table: HTMLElement) => {
      const heading = table.parentElement.querySelector('h3').textContent.trim().replace('labels.heading.', '');
      shown[heading] = Array.from(table.querySelectorAll('td.mat-column-Account-No')).map((cell) =>
        cell.textContent.trim()
      );
    });
    return shown;
  }

  /** The links of the action buttons in the tables. */
  function actionLinks(fixture: ComponentFixture<unknown>): string[] {
    return fixture.debugElement
      .queryAll(By.css('button.account-action-button'))
      .map((button) => decodeURIComponent(button.injector.get(RouterLink).urlTree.toString()));
  }

  it('lists savings, fixed deposits and recurring deposits in their own tables', async () => {
    expect(tables(await render(accounts))).toEqual({
      'Saving Accounts': ['0041'],
      'Fixed Deposit Accounts': [
        '0042',
        '0044'
      ],
      'Recurring Deposit Accounts': [
        '0043',
        '0045'
      ]
    });
  });

  it.each([
    { currency: { code: 'USD', decimalPlaces: 2 }, accountBalance: 1000, shown: '$1,000.00' },
    { currency: { code: 'KWD', decimalPlaces: 3 }, accountBalance: 10.125, shown: 'KWD10.125' },
    { currency: { code: 'JPY', decimalPlaces: 0 }, accountBalance: 1500, shown: '¥1,500' }
  ])('shows a balance with the decimals of its currency: $shown', async ({ currency, accountBalance, shown }) => {
    const fixture = await render([{ ...accounts[1], currency, accountBalance }]);

    expect(fixture.nativeElement.querySelector('td.mat-column-Balance').textContent.trim()).toBe(shown);
  });

  it('leaves out the tables the group has no accounts for', async () => {
    expect(tables(await render([accounts[1]]))).toEqual({ 'Fixed Deposit Accounts': ['0042'] });
  });

  it('shows the closed deposits of one table only', async () => {
    const fixture = await render(accounts);

    fixture.debugElement
      .queryAll(By.css('.action-button button'))
      .find((button) => button.nativeElement.textContent.includes('View Closed Accounts'))
      .nativeElement.click();
    fixture.detectChanges();

    expect(tables(fixture)).toEqual({
      'Saving Accounts': ['0041'],
      'Fixed Deposit Accounts': ['0046'],
      'Recurring Deposit Accounts': [
        '0043',
        '0045'
      ]
    });
  });

  it('offers the actions of each deposit and no Deposit or Withdraw on a fixed deposit', async () => {
    const links = actionLinks(await render(accounts.slice(1)));

    expect(links).toEqual([
      '/groups/13/fixed-deposits-accounts/44/actions/Approve',
      '/groups/13/recurring-deposits-accounts/43/actions/Deposit',
      '/groups/13/recurring-deposits-accounts/45/actions/Undo Approval',
      '/groups/13/recurring-deposits-accounts/45/actions/Activate'
    ]);
  });

  it('shows only the actions the user has permission for', async () => {
    expect(actionLinks(await render(accounts.slice(1), ['APPROVE_FIXEDDEPOSITACCOUNT']))).toHaveLength(1);
  });
});
