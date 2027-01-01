/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';

import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { DatetimeFormatPipe } from '../../../pipes/datetime-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { ViewJournalEntryComponent } from './view-journal-entry.component';

@Pipe({ name: 'dateFormat' })
class MockDateFormatPipe implements PipeTransform {
  transform(value: unknown): string {
    return String(value ?? '');
  }
}

@Pipe({ name: 'datetimeFormat' })
class MockDatetimeFormatPipe implements PipeTransform {
  transform(value: unknown): string {
    return String(value ?? '');
  }
}

@Pipe({ name: 'formatNumber' })
class MockFormatNumberPipe implements PipeTransform {
  transform(value: unknown): string {
    return String(value ?? '');
  }
}

describe('ViewJournalEntryComponent', () => {
  let fixture: ComponentFixture<ViewJournalEntryComponent>;

  const mockJournalEntry = {
    id: 4167,
    transactionId: 'P159',
    transactionDate: [
      2026,
      11,
      29
    ],
    submittedOnDate: [
      2026,
      11,
      29
    ],
    createdByUserName: 'system',
    officeName: 'BRANCH Office',
    glAccountId: 1,
    glAccountCode: '210090',
    glAccountName: 'Test 001',
    glAccountType: { value: 'LIABILITY' },
    entryType: { value: 'CREDIT' },
    amount: 5005.24,
    currency: {
      code: 'USD',
      name: 'US Dollar',
      displaySymbol: '$'
    }
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewJournalEntryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: MatDialogRef, useValue: { close: jest.fn() } },
        { provide: MAT_DIALOG_DATA, useValue: { journalEntry: mockJournalEntry } }
      ]
    })
      .overrideComponent(ViewJournalEntryComponent, {
        remove: {
          imports: [
            DateFormatPipe,
            DatetimeFormatPipe,
            FormatNumberPipe
          ]
        },
        add: {
          imports: [
            MockDateFormatPipe,
            MockDatetimeFormatPipe,
            MockFormatNumberPipe
          ]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(ViewJournalEntryComponent);
    fixture.detectChanges();
  });

  it('displays glAccountCode instead of glAccountId under Account Code', () => {
    const rows = Array.from(fixture.nativeElement.querySelectorAll('.field-row')) as HTMLElement[];
    const accountCodeRow = rows.find((row) =>
      row.querySelector('.field-label')?.textContent?.includes('labels.inputs.Account Code')
    );
    const accountCodeValue = accountCodeRow?.querySelector('.field-value')?.textContent?.trim();

    expect(accountCodeValue).toBe('210090');
    expect(accountCodeValue).not.toBe('1');
  });
});
