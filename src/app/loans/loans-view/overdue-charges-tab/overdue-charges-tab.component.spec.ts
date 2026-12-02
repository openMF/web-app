/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';

import { OverdueChargesTabComponent } from './overdue-charges-tab.component';

describe('OverdueChargesTabComponent', () => {
  it('shows the charge calculation type and time type in Spanish', () => {
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        DecimalPipe,
        { provide: SettingsService, useValue: { decimals: '2' } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                loanDetailsData: {
                  overdueCharges: [
                    {
                      name: 'Late Fee',
                      currency: { displaySymbol: '$' },
                      amount: 5,
                      chargeCalculationType: { value: 'Flat' },
                      chargeTimeType: { value: 'Overdue Fees' }
                    }
                  ]
                }
              })
            }
          }
        }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: { catalogs: { Flat: 'Monto fijo', 'Overdue Fees': 'Cuotas vencidas' } }
    });
    translate.use('es');
    const fixture = TestBed.createComponent(OverdueChargesTabComponent);
    fixture.detectChanges();

    const cell = (column: string) => fixture.nativeElement.querySelector(`td.mat-column-${column}`).textContent.trim();
    expect(cell('type')).toBe('Monto fijo');
    expect(cell('collectedon')).toBe('Cuotas vencidas');
  });
});
