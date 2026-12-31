/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AccountingService } from '../accounting.service';
import { FrequentPostingsComponent } from './frequent-postings.component';

describe('FrequentPostingsComponent', () => {
  const rentRule = {
    id: 7,
    name: 'Pay office rent',
    allowMultipleDebitEntries: false,
    allowMultipleCreditEntries: false,
    debitAccounts: [{ id: 4, name: 'Office rent' }],
    creditAccounts: [{ id: 3, name: 'Petty cash' }]
  };
  const postingDate = new Date(2026, 0, 1);
  let fixture: ComponentFixture<FrequentPostingsComponent>;
  let createJournalEntry: jest.Mock;
  let navigate: jest.SpyInstance;

  beforeEach(async () => {
    createJournalEntry = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        FrequentPostingsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              offices: [{ id: 1, name: 'Head Office' }],
              accountingRules: [rentRule],
              currencies: { selectedCurrencyOptions: [{ code: 'USD', displayLabel: 'US Dollar ($)' }] },
              paymentTypes: []
            })
          }
        },
        { provide: AccountingService, useValue: { createJournalEntry } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: SettingsService,
          useValue: { businessDate: postingDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '01 January 2026' } }
      ]
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(FrequentPostingsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.frequentPostingsForm.patchValue({
      officeId: 1,
      accountingRule: rentRule,
      currencyCode: 'USD',
      transactionDate: postingDate
    });
    component.debits.at(0).patchValue({ glAccountId: 4, amount: 500 });
    component.credits.at(0).patchValue({ glAccountId: 3, amount: 500 });
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  });

  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

  const clickSubmit = () => {
    submitButton().click();
    fixture.detectChanges();
  };

  it('posts the entry with the id of the accounting rule and opens it', () => {
    createJournalEntry.mockReturnValue(of({ transactionId: 'abc123' }));

    clickSubmit();

    expect(createJournalEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        accountingRule: 7,
        debits: [{ glAccountId: 4, amount: 500 }],
        credits: [{ glAccountId: 3, amount: 500 }],
        transactionDate: '01 January 2026'
      })
    );
    expect(navigate).toHaveBeenCalledWith(
      [
        '../transactions/view',
        'abc123'
      ],
      expect.anything()
    );
  });

  it('posts the entry once when Submit is clicked again before the entry opens', () => {
    const posted = new Subject<any>();
    createJournalEntry.mockReturnValue(posted);

    submitButton().click();
    submitButton().click();
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);

    posted.next({ transactionId: 'abc123' });
    clickSubmit();

    expect(createJournalEntry).toHaveBeenCalledTimes(1);
  });

  it('sends the same accounting rule each time after a refused request', () => {
    const posted = new Subject<any>();
    createJournalEntry.mockReturnValue(posted);

    clickSubmit();
    posted.error(new Error('Refused'));
    fixture.detectChanges();
    clickSubmit();
    clickSubmit();

    expect(createJournalEntry.mock.calls.map(([entry]) => entry.accountingRule)).toEqual([
      7,
      7,
      7
    ]);
  });
});
