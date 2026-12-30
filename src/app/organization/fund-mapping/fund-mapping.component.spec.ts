/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { OrganizationService } from '../organization.service';
import { FundMappingComponent } from './fund-mapping.component';

describe('FundMappingComponent summary table', () => {
  let fixture: ComponentFixture<FundMappingComponent>;

  const loans = [
    { officeName: 'Kisumu', loanProductName: 'Micro Loan', count: 12, loanOutStanding: 48200, percentage: 61 },
    { officeName: 'Nairobi', loanProductName: 'Solar Loan', count: 4, loanOutStanding: 9100, percentage: 38 },
    { officeName: 'Mombasa', loanProductName: 'Bridging Loan', count: 7, loanOutStanding: 310450, percentage: 45 }
  ];

  beforeEach(() => {
    const response = new Subject<typeof loans>();
    TestBed.configureTestingModule({
      imports: [
        FundMappingComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of({ advanceSearchTemplate: { loanProducts: [], offices: [] } }) }
        },
        { provide: OrganizationService, useValue: { retrieveAdvanceSearchResults: () => response } },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 0, 31), language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '2026-01-01' } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(FundMappingComponent);
    fixture.detectChanges();

    const form = fixture.componentInstance.fundMappingForm;
    form.patchValue({
      loanDateOption: 'approvalDate',
      loanFromDate: new Date(2026, 0, 1),
      loanToDate: new Date(2026, 0, 31),
      includeOutStandingAmountPercentage: false,
      includeOutstandingAmount: false
    });
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    // The API answers once the table is on the page.
    response.next(loans);
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  });

  function sortBy(column: string): string[] {
    fixture.nativeElement.querySelector(`th.mat-column-${column}`).click();
    fixture.detectChanges();
    return Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)).map((cell) =>
      cell.textContent.trim()
    );
  }

  it('sorts by product name', () => {
    expect(sortBy('productName')).toEqual([
      'Bridging Loan',
      'Micro Loan',
      'Solar Loan'
    ]);
  });

  it('sorts by outstanding amount', () => {
    expect(sortBy('outstanding')).toEqual([
      '9100',
      '48200',
      '310450'
    ]);
  });
});
