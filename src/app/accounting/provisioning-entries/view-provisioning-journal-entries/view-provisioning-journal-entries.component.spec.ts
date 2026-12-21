/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { ViewProvisioningJournalEntriesComponent } from './view-provisioning-journal-entries.component';

describe('ViewProvisioningJournalEntriesComponent', () => {
  let fixture: ComponentFixture<ViewProvisioningJournalEntriesComponent>;

  const journalEntry = {
    id: 41,
    officeName: 'Head Office',
    transactionDate: [
      2026,
      12,
      5
    ],
    transactionId: 'P1',
    glAccountType: { value: 'EXPENSE' },
    createdByUserName: 'mifos',
    glAccountCode: '5001',
    glAccountName: 'Loan loss expense',
    entryType: { value: 'DEBIT' },
    currency: { code: 'USD', displaySymbol: '$' },
    amount: 250
  };

  const text = (selector: string) => fixture.nativeElement.querySelector(selector).textContent.trim();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewProvisioningJournalEntriesComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { name: 'English', code: 'en' } }
        },
        {
          provide: ActivatedRoute,
          useValue: { data: of({ provisioningJournalEntries: { pageItems: [journalEntry] } }) }
        }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { labels: { inputs: { Type: 'Type', 'Created By': 'Created By' } } });
    translate.use('en');

    fixture = TestBed.createComponent(ViewProvisioningJournalEntriesComponent);
    fixture.detectChanges();
  });

  it('should list the journal entries resolved by the route', () => {
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).toHaveLength(1);
    expect(text('td.mat-column-id')).toBe('41');
  });

  it('should title the user name column "Created By"', () => {
    expect(text('th.mat-column-createdByUserName')).toBe('Created By');
    expect(text('td.mat-column-createdByUserName')).toBe('mifos');
  });

  it('should keep the "Type" title on the account type column', () => {
    expect(text('th.mat-column-glAccountType')).toBe('Type');
    expect(text('td.mat-column-glAccountType')).toBe('EXPENSE');
  });

  it('should show the transaction date in the selected date format', () => {
    expect(text('td.mat-column-transactionDate')).toBe('05 December 2026');
  });
});
