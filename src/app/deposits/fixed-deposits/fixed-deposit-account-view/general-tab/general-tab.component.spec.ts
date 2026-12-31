/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { Component, input, model, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { environment } from 'environments/environment';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { EarlyClosureComponent } from './early-closure/early-closure.component';
import { GeneralTabComponent } from './general-tab.component';
import { GrowthChartComponent } from './growth-chart/growth-chart.component';

@Component({ selector: 'mifosx-growth-chart', template: '' })
class GrowthChartStubComponent {
  readonly growth = input<any>();
  readonly currencyCode = input<string>();
  readonly closeDate = input<Date>();
  readonly canPick = input<boolean>();
  readonly picked = output<Date>();
}

@Component({ selector: 'mifosx-early-closure', template: '' })
class EarlyClosureStubComponent {
  readonly growth = input<any>();
  readonly currencyCode = input<string>();
  readonly maturityAmount = input<number>();
  readonly from = input<Date>();
  readonly until = input<Date>();
  readonly date = model<Date>();
  readonly closeAccount = output<void>();
}

const ACTIVE = {
  id: 21,
  status: { value: 'Active', active: true } as Record<string, unknown>,
  timeline: { activatedOnDate: [
      2026,
      7,
      22
    ] } as Record<string, number[]>,
  currency: { code: 'USD' },
  depositAmount: 5000,
  maturityAmount: 5256.32,
  maturityDate: [
    2027,
    7,
    22
  ],
  summary: { accountBalance: 5119.73, totalInterestPosted: 119.73 },
  transactions: [{ id: 1, date: [
        2026,
        7,
        22
      ], runningBalance: 5000 }]
};

describe('FixedDeposit GeneralTabComponent', () => {
  let permissions: string[];
  let data: BehaviorSubject<any>;
  const navigate = jest.fn();
  const route: any = {};

  const rbacEnabled = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = ['ALL_FUNCTIONS'];
    navigate.mockClear();
  });

  async function create(account: any): Promise<ComponentFixture<GeneralTabComponent>> {
    data = new BehaviorSubject({ fixedDepositsAccountData: account });
    route.parent = { data };
    await TestBed.configureTestingModule({
      imports: [
        GeneralTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 31, 15, 30),
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
        }
      ]
    })
      .overrideComponent(GeneralTabComponent, {
        remove: {
          imports: [
            EarlyClosureComponent,
            GrowthChartComponent
          ]
        },
        add: {
          imports: [
            EarlyClosureStubComponent,
            GrowthChartStubComponent
          ]
        }
      })
      .compileComponents();
    const fixture = TestBed.createComponent(GeneralTabComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('offers early closure from today until the day before maturity', async () => {
    const fixture = await create(ACTIVE);

    expect(fixture.componentInstance.earlyRange()).toEqual({
      from: new Date(2026, 11, 31),
      until: new Date(2027, 6, 21)
    });
    expect(fixture.nativeElement.querySelector('mifosx-early-closure')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('$5,256.32');
  });

  it('hides early closure from users who may not close early', async () => {
    permissions = ['READ_FIXEDDEPOSITACCOUNT'];
    const fixture = await create(ACTIVE);

    expect(fixture.nativeElement.querySelector('mifosx-early-closure')).toBeNull();
    const chart = fixture.debugElement.query(By.directive(GrowthChartStubComponent)).componentInstance;
    expect(chart.growth()).not.toBeNull();
    expect(chart.closeDate()).toBeNull();
    expect(chart.canPick()).toBe(false);
  });

  it('offers early closure to users with only that permission', async () => {
    permissions = ['PREMATURECLOSE_FIXEDDEPOSITACCOUNT'];
    const fixture = await create(ACTIVE);

    const chart = fixture.debugElement.query(By.directive(GrowthChartStubComponent)).componentInstance;
    expect(chart.canPick()).toBe(true);
    expect(fixture.nativeElement.querySelector('mifosx-early-closure')).not.toBeNull();
  });

  it.each([
    { transferInterestToSavings: true },
    { maturityAmount: undefined }
  ])('leaves out early closure when there is no estimate: %j', async (changes) => {
    const fixture = await create({ ...ACTIVE, ...changes });

    const chart = fixture.debugElement.query(By.directive(GrowthChartStubComponent)).componentInstance;
    expect(chart.growth().expected).toBeNull();
    expect(chart.closeDate()).toBeNull();
    expect(chart.canPick()).toBe(false);
    expect(fixture.nativeElement.querySelector('mifosx-early-closure')).toBeNull();
  });

  it.each([
    { value: 'Rejected', closed: true, rejected: true },
    { value: 'Withdrawn by applicant', closed: true, withdrawnByApplicant: true }
  ])('does not show a $value application as a closed deposit', async (status) => {
    const fixture = await create({
      ...ACTIVE,
      status,
      timeline: { submittedOnDate: [
          2026,
          7,
          20
        ], closedOnDate: [
          2026,
          7,
          25
        ] },
      transactions: undefined
    });

    expect(fixture.nativeElement.querySelector('.state').textContent).toContain('labels.status.' + status.value);
    expect(fixture.nativeElement.textContent).not.toContain('depositGrowth.paidOut');
    expect(fixture.nativeElement.textContent).not.toContain('depositGrowth.daysHeld');
    expect(fixture.nativeElement.querySelector('mifosx-growth-chart')).toBeNull();
  });

  it('takes only days that can still be closed early from the chart', async () => {
    const tab = (await create(ACTIVE)).componentInstance;

    tab.pickCloseDate(new Date(2027, 2, 15));
    expect(tab.closeDate()).toEqual(new Date(2027, 2, 15));
    tab.pickCloseDate(new Date(2026, 8, 1));
    tab.pickCloseDate(new Date(2027, 6, 22));
    expect(tab.closeDate()).toEqual(new Date(2027, 2, 15));
  });

  it('follows the account when it is loaded again', async () => {
    const fixture = await create(ACTIVE);
    fixture.componentInstance.pickCloseDate(new Date(2027, 2, 15));

    data.next({ fixedDepositsAccountData: { ...ACTIVE, id: 22, depositAmount: 7000 } });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('$7,000.00');
    expect(fixture.componentInstance.closeDate()).toEqual(new Date(2026, 11, 31));
  });

  it('opens the next step of a matured deposit', async () => {
    const fixture = await create({
      ...ACTIVE,
      status: { value: 'Matured', matured: true },
      maturityDate: [
        2026,
        12,
        1
      ],
      summary: { accountBalance: 4898.18, totalInterestPosted: 0.18 }
    });

    // Charges can leave less to pay out than the maturity amount.
    expect(fixture.nativeElement.querySelector('.balance').textContent).toContain('$4,898.18');

    expect(fixture.nativeElement.querySelector('mifosx-early-closure')).toBeNull();
    fixture.nativeElement.querySelector('.head button').click();
    expect(navigate).toHaveBeenCalledWith(
      [
        '../actions',
        'Close'
      ],
      { relativeTo: route }
    );
  });

  it('shows an application without a summary or transactions', async () => {
    const fixture = await create({
      ...ACTIVE,
      status: { value: 'Submitted and pending approval', submittedAndPendingApproval: true },
      timeline: { submittedOnDate: [
          2026,
          12,
          1
        ] },
      summary: undefined,
      transactions: undefined
    });

    expect(fixture.nativeElement.textContent).toContain('depositGrowth.waitingApproval');
    expect(fixture.nativeElement.textContent).toContain('depositGrowth.plan');
    expect(fixture.nativeElement.textContent).not.toContain('depositGrowth.interestSoFar');
  });

  it('shows what was paid out of a closed deposit', async () => {
    const fixture = await create({
      ...ACTIVE,
      status: { value: 'Premature Closed', prematureClosed: true },
      timeline: { activatedOnDate: [
          2026,
          7,
          22
        ], closedOnDate: [
          2026,
          8,
          1
        ] },
      maturityDate: [
        2026,
        8,
        1
      ],
      summary: { totalWithdrawals: 5013.7, accountBalance: 0 }
    });

    expect(fixture.nativeElement.textContent).toContain('$5,013.70');
    expect(fixture.nativeElement.textContent).toContain('depositGrowth.closedEarly');
    expect(fixture.componentInstance.daysHeld()).toBe(10);
    // The maturity amount moves from the figures to the interest details.
    expect(fixture.nativeElement.textContent).toContain('$5,256.32');
  });
});
