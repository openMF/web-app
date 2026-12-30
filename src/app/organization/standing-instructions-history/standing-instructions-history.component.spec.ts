/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideNativeDateAdapter } from '@angular/material/core';
import { of } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from '../organization.service';
import { StandingInstructionsHistoryComponent } from './standing-instructions-history.component';

describe('StandingInstructionsHistoryComponent', () => {
  let component: StandingInstructionsHistoryComponent;
  let fixture: ComponentFixture<StandingInstructionsHistoryComponent>;

  const sampleInstructions = [
    {
      fromClient: { id: 3, displayName: 'Zara Khan' },
      fromAccount: { id: 103, productName: 'Regular Savings' },
      toClient: { id: 203, displayName: 'Charlie Brown' },
      toAccount: { id: 303, productName: 'Recurring Deposit' },
      executionTime: [
        2026,
        2,
        1
      ],
      amount: 500,
      status: 'success',
      errorLog: ''
    },
    {
      fromClient: { id: 1, displayName: 'alice Smith' },
      fromAccount: { id: 101, productName: 'Basic Savings' },
      toClient: { id: 201, displayName: 'Alice Receiver' },
      toAccount: { id: 301, productName: 'Auto Loan' },
      executionTime: [
        2026,
        1,
        15
      ],
      amount: 50,
      status: 'failed',
      errorLog: 'Insufficient funds'
    },
    {
      fromClient: { id: 2, displayName: 'Bob Patel' },
      fromAccount: { id: 102, productName: 'Gold Savings' },
      toClient: { id: 202, displayName: 'Bob Receiver' },
      toAccount: { id: 302, productName: 'Home Loan' },
      executionTime: [
        2026,
        1,
        9
      ],
      amount: 1200,
      status: 'success',
      errorLog: ''
    },
    {
      fromClient: { id: 4, displayName: 'Maya Verma' },
      fromAccount: { id: 104, productName: 'Silver Savings' },
      toClient: { id: 204, displayName: 'David Lee' },
      toAccount: { id: 304, productName: 'Personal Loan' },
      executionTime: [
        2026,
        12,
        1
      ],
      amount: 300,
      status: 'success',
      errorLog: ''
    }
  ];

  const mockTemplate: { transferTypeOptions: unknown[]; fromAccountTypeOptions: unknown[] } = {
    transferTypeOptions: [],
    fromAccountTypeOptions: []
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        StandingInstructionsHistoryComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        DecimalPipe,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ standingInstructionsTemplate: mockTemplate })
          }
        },
        {
          provide: OrganizationService,
          useValue: {
            getStandingInstructions: jest.fn(() => of({ pageItems: sampleInstructions }))
          }
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2025, 0, 1),
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: 2
          }
        },
        {
          provide: Dates,
          useValue: {
            formatDate: jest.fn((d: Date) => d.toISOString().slice(0, 10)),
            angularToMomentFormat: () => 'DD MMMM YYYY',
            getMomentLocale: () => 'en'
          }
        },
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] })
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(StandingInstructionsHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('attaches paginator and sort when search reveals the deferred table', () => {
    component.search();
    fixture.detectChanges();

    expect(component.isCollapsed).toBe(true);
    expect(component.dataSource.paginator).toBeDefined();
    expect(component.dataSource.sort).toBeDefined();
  });

  it('shows the execution time as a date', () => {
    component.search();
    fixture.detectChanges();

    const cells = fixture.nativeElement.querySelectorAll('td.mat-column-executionTime');
    expect([...cells].map((cell: HTMLElement) => cell.textContent.trim())).toEqual([
      '01 February 2026',
      '15 January 2026',
      '09 January 2026',
      '01 December 2026'
    ]);
  });

  it('sorts rows by nested fromClient, fromAccount, toClient, toAccount, executionTime, and amount', () => {
    component.search();
    fixture.detectChanges();

    const sort = component.dataSource.sort;

    sort.sort({ id: 'fromClient', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.fromClient.displayName)).toEqual(
      [
        'alice Smith',
        'Bob Patel',
        'Maya Verma',
        'Zara Khan'
      ]
    );

    sort.sort({ id: 'fromAccount', start: 'asc', disableClear: false });
    expect(
      component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.fromAccount.productName)
    ).toEqual([
      'Basic Savings',
      'Gold Savings',
      'Regular Savings',
      'Silver Savings'
    ]);

    sort.sort({ id: 'toClient', start: 'desc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.toClient.displayName)).toEqual([
      'David Lee',
      'Charlie Brown',
      'Bob Receiver',
      'Alice Receiver'
    ]);

    sort.sort({ id: 'toAccount', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.toAccount.productName)).toEqual([
      'Auto Loan',
      'Home Loan',
      'Personal Loan',
      'Recurring Deposit'
    ]);

    sort.sort({ id: 'executionTime', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.executionTime)).toEqual([
      [
        2026,
        1,
        9
      ],
      [
        2026,
        1,
        15
      ],
      [
        2026,
        2,
        1
      ],
      [
        2026,
        12,
        1
      ]
    ]);

    sort.sort({ id: 'amount', start: 'asc', disableClear: false });
    expect(component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.amount)).toEqual([
      50,
      300,
      500,
      1200
    ]);
  });

  it('handles rows with missing nested fields safely during sorting', () => {
    component.search();
    fixture.detectChanges();

    expect(component.dataSource.sortingDataAccessor({}, 'fromClient')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'fromAccount')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'toClient')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'toAccount')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'executionTime')).toBe(0);
    expect(component.dataSource.sortingDataAccessor({}, 'amount')).toBe(0);
    expect(component.dataSource.sortingDataAccessor({}, 'status')).toBe('');
    expect(component.dataSource.sortingDataAccessor({}, 'errorLog')).toBe('');
  });

  it('shows a translated status for full, partial and failed runs, with the amount collected', () => {
    const [run] = sampleInstructions;
    component.search();
    component.setInstructions([
      { ...run, status: 'success', amount: 256.28 },
      { ...run, status: 'partial', amount: 150 },
      { ...run, status: 'failed', amount: null },
      { ...run, status: 'other' }
    ]);
    fixture.detectChanges();

    const text = (column: string) =>
      [...fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)].map((cell: HTMLElement) =>
        cell.textContent.trim()
      );
    expect(text('status')).toEqual([
      'labels.catalogs.Succeeded',
      'labels.catalogs.Partial',
      'labels.catalogs.Failed',
      'other'
    ]);
    expect(text('amount').slice(0, 2)).toEqual([
      '256.28',
      '150.00'
    ]);
    expect(fixture.nativeElement.querySelector('.run-status-partial').textContent.trim()).toBe(
      'labels.catalogs.Partial'
    );
  });

  it('sorts by status', () => {
    const [run] = sampleInstructions;
    component.search();
    component.setInstructions(
      [
        'success',
        'failed',
        'partial'
      ].map((status) => ({ ...run, status }))
    );
    fixture.detectChanges();

    const sort = component.dataSource.sort;
    sort.sort({ id: 'status', start: 'asc', disableClear: false });

    expect(component.dataSource.sortData(component.dataSource.data, sort).map((i) => i.status)).toEqual([
      'failed',
      'partial',
      'success'
    ]);
  });
});
