/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoanRatesComponent } from './loan-rates.component';

describe('LoanRatesComponent', () => {
  function open(loanRates: unknown[]) {
    TestBed.configureTestingModule({
      imports: [
        LoanRatesComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { loanRates } } } },
        { provide: SettingsService, useValue: { decimals: '2', language: { code: 'en' } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faPlus);
    const fixture = TestBed.createComponent(LoanRatesComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('says that there are no rates', () => {
    expect(open([]).nativeElement.querySelector('.no-data')).not.toBeNull();
  });

  it('says that no rate matches the filter', () => {
    const fixture = open([{ id: 1, name: 'Base rate', percentage: 1.5, active: true }]);
    expect(fixture.nativeElement.querySelector('.no-data')).toBeNull();

    fixture.componentInstance.applyFilter('risk');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.no-data')).not.toBeNull();
  });
});
