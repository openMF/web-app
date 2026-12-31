/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ErrorHandler } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEye, faTableCells } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { TransactionsTabComponent } from './transactions-tab.component';

describe('Recurring deposit transactions tab filters', () => {
  const deposit = {
    id: 1,
    date: [
      2026,
      1,
      1
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 12500.5,
    reversed: false
  };
  const reversed = {
    id: 2,
    date: [
      2026,
      1,
      5
    ],
    transactionType: {
      value: 'Deposit',
      deposit: true,
      accrual: false
    },
    amount: 100,
    reversed: true
  };
  const accrual = {
    id: 3,
    date: [
      2026,
      1,
      10
    ],
    transactionType: {
      value: 'Interest Posting',
      deposit: false,
      accrual: true
    },
    amount: 20,
    reversed: false
  };

  let fixture: ComponentFixture<TransactionsTabComponent>;
  let component: TransactionsTabComponent;

  /** Clicks the real checkbox, the same way a user would. */
  function toggle(label: 'reversed' | 'accruals'): void {
    const boxes = fixture.nativeElement.querySelectorAll('mat-checkbox input');
    boxes[label === 'reversed' ? 0 : 1].click();
    fixture.detectChanges();
  }

  function shownIds(): number[] {
    return component.dataSource.data.map((transaction: any) => transaction.id);
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        TransactionsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        Dates,
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                recurringDepositsAccountData: {
                  transactions: [
                    deposit,
                    reversed,
                    accrual
                  ],
                  status: { value: 'Active' }
                }
              }),
              snapshot: { params: { clientId: '1', recurringDepositAccountId: '3' } }
            }
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', decimals: 2, language: { code: 'en' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEye, faTableCells);
    fixture = TestBed.createComponent(TransactionsTabComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows every transaction before any box is ticked', () => {
    expect(shownIds()).toEqual([
      1,
      2,
      3
    ]);
  });

  it('hides the reversed transaction when Hide Reversed is ticked', () => {
    toggle('reversed');
    expect(shownIds()).toEqual([
      1,
      3
    ]);
  });

  it('brings the reversed transaction back when Hide Reversed is unticked', () => {
    toggle('reversed');
    toggle('reversed');
    expect(shownIds()).toEqual([
      1,
      2,
      3
    ]);
  });

  it('hides the accrual transaction when Hide Accruals is ticked', () => {
    toggle('accruals');
    expect(shownIds()).toEqual([
      1,
      2
    ]);
  });

  it('hides both when the two boxes are ticked', () => {
    toggle('reversed');
    toggle('accruals');
    expect(shownIds()).toEqual([1]);
  });

  it('keeps hiding the accrual row when Hide Reversed is unticked again', () => {
    toggle('reversed');
    toggle('accruals');
    toggle('reversed');
    expect(shownIds()).toEqual([
      1,
      2
    ]);
  });

  const cell = (column: string): string =>
    fixture.nativeElement.querySelector(`td.mat-column-${column}`).textContent.trim();

  it('formats the debit and credit amounts like the balance', () => {
    expect(cell('credit')).toBe('12,500.50');
    expect(cell('debit')).toBe('N/A');

    component.dataSource.data = [
      { ...deposit, transactionType: { value: 'Withdrawal', withdrawal: true, accrual: false } }
    ];
    fixture.detectChanges();

    expect(cell('debit')).toBe('12,500.50');
    expect(cell('credit')).toBe('N/A');
  });

  it('shows the transaction type in Spanish', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', { labels: { catalogs: { Deposit: 'Depósito' } } });
    translate.use('es');
    fixture.detectChanges();

    expect(cell('transactionType')).toBe('Depósito');
  });

  it('opens the journal entries without an error', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const handleError = jest.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => {});

    fixture.nativeElement.querySelector('td.mat-column-actions button').click();
    fixture.detectChanges();
    document.querySelectorAll<HTMLButtonElement>('.mat-mdc-menu-item')[1].click();

    expect(navigate.mock.calls[0][0].toString()).toBe('/accounting/journal-entry/view/S1');
    expect(handleError).not.toHaveBeenCalled();
  });
});
