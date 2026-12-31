/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import { SettingsService } from 'app/settings/settings.service';
import { LoanRatesListComponent } from './loan-rates-list.component';

describe('LoanRatesListComponent', () => {
  const RATES = [
    { id: 1, name: 'Base rate', percentage: 1.5, active: true },
    { id: 2, name: 'Risk premium', percentage: 0.75, active: true }
  ];

  function note(interestRate: number | null): string | undefined {
    TestBed.configureTestingModule({
      imports: [
        LoanRatesListComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        { provide: SettingsService, useValue: { decimals: '2', language: { code: 'en' } } }
      ]
    });
    const fixture = TestBed.createComponent(LoanRatesListComponent);
    fixture.componentRef.setInput('rates', RATES);
    fixture.componentRef.setInput('interestRate', interestRate);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('li').length).toBe(2);
    return fixture.nativeElement.querySelector('.loan-rates-note')?.textContent;
  }

  it('says when the rates no longer add up to the interest rate of the loan', () => {
    expect(note(2)).toContain('labels.text.Loan rates not applied');
  });

  it.each([
    2.25,
    null
  ])('shows no note for an interest rate of %s', (interestRate) => {
    expect(note(interestRate)).toBeUndefined();
  });
});
