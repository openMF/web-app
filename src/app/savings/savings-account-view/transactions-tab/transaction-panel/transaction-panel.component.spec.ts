/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowRight, faCopy, faEye, faTimes } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { TransactionPanelComponent } from './transaction-panel.component';

describe('TransactionPanelComponent', () => {
  const withdrawal = {
    id: 7,
    date: [
      2026,
      6,
      23
    ],
    transactionType: { id: 2, value: 'Withdrawal', withdrawal: true },
    amount: 50,
    runningBalance: 45,
    reversed: false,
    submittedByUsername: 'teller'
  };
  const details = {
    note: 'Paid at the counter',
    paymentDetailData: { paymentType: { name: 'Money Transfer' }, receiptNumber: 'R-9', checkNumber: '' }
  };

  function createPanel(transaction: object = withdrawal, response = of<object>(details)) {
    const getSavingsAccountTransaction = jest.fn(() => response);
    TestBed.configureTestingModule({
      imports: [
        TransactionPanelComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        Dates,
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: SavingsService, useValue: { getSavingsAccountTransaction } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowRight, faCopy, faEye, faTimes);
    const fixture = TestBed.createComponent(TransactionPanelComponent);
    fixture.componentRef.setInput('accountId', '1');
    fixture.componentRef.setInput('transaction', transaction);
    fixture.detectChanges();
    fixture.detectChanges();
    const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    return { fixture, text, getSavingsAccountTransaction };
  }

  it('shows the balance before and after the transaction', () => {
    const { text } = createPanel();

    expect(text()).toContain('−$50.00');
    expect(text()).toMatch(/\$95\.00\s+\$45\.00/);
    expect(text()).toContain('teller');
  });

  it('adds the note and the payment details that are filled in', () => {
    const { text, getSavingsAccountTransaction } = createPanel();

    expect(getSavingsAccountTransaction).toHaveBeenCalledWith('1', '7', true);
    expect(text()).toContain('Paid at the counter');
    expect(text()).toContain('Money Transfer');
    expect(text()).toContain('R-9');
    expect(text()).not.toContain('Cheque Number');
  });

  it('keeps the rest when the payment details cannot be read', () => {
    const { text } = createPanel(
      withdrawal,
      throwError(() => new Error('API error'))
    );

    expect(text()).toContain('$45.00');
    expect(text()).not.toContain('labels.inputs.Payment Type');
  });

  it('reads the details of the next transaction, and not again when only its external id arrives', () => {
    const { fixture, getSavingsAccountTransaction } = createPanel();

    fixture.componentRef.setInput('transaction', { ...withdrawal, externalId: 'EXT-1' });
    fixture.detectChanges();
    expect(getSavingsAccountTransaction).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('transaction', { ...withdrawal, id: 8 });
    fixture.detectChanges();
    expect(getSavingsAccountTransaction).toHaveBeenLastCalledWith('1', '8', true);
  });

  it('shows no balance for a reversed transaction', () => {
    const { text } = createPanel({ ...withdrawal, reversed: true, runningBalance: 0 });

    expect(text()).toContain('labels.inputs.Reversed');
    expect(text()).not.toContain('$0.00');
  });
});
