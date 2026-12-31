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
  const createComponent = (overdueCharges: any[]) => {
    TestBed.configureTestingModule({
      imports: [
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        DecimalPipe,
        { provide: SettingsService, useValue: { decimals: '2' } },
        { provide: ActivatedRoute, useValue: { parent: { data: of({ loanDetailsData: { overdueCharges } }) } } }
      ]
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: { catalogs: { Flat: 'Flat', '% Amount': '% Amount', 'Overdue Fees': 'Overdue Fees', Penalty: 'Penalty' } }
    });
    // In Spanish both columns are in the opposite order.
    translate.setTranslation('es', {
      labels: { catalogs: { Flat: 'A fijo', '% Amount': 'B monto', 'Overdue Fees': 'Z vencida', Penalty: 'Multa' } }
    });
    translate.use('en');
    const fixture = TestBed.createComponent(OverdueChargesTabComponent);
    fixture.detectChanges();
    return { fixture, translate };
  };

  const charge = (name: string, type: string, collectedOn: string) => ({
    name,
    currency: { displaySymbol: '$' },
    amount: 5,
    chargeCalculationType: { value: type },
    chargeTimeType: { value: collectedOn }
  });

  const shown = (fixture: any, column: string) =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)).map((cell) =>
      cell.textContent.trim()
    );

  it.each([
    [
      'type',
      [
        '% Amount',
        'Flat'
      ]
    ],
    [
      'collectedon',
      [
        'Overdue Fees',
        'Penalty'
      ]
    ]
  ])('sorts the %s column by the text it shows', (column, ascending) => {
    const { fixture } = createComponent([
      charge('First', 'Flat', 'Penalty'),
      charge('Second', '% Amount', 'Overdue Fees')
    ]);
    const header = fixture.nativeElement.querySelector(`th.mat-column-${column}`);

    header.click();
    fixture.detectChanges();
    expect(shown(fixture, column)).toEqual(ascending);

    header.click();
    fixture.detectChanges();
    expect(shown(fixture, column)).toEqual([...ascending].reverse());
  });

  it('sorts the rows again when the language changes', () => {
    const { fixture, translate } = createComponent([
      charge('First', '% Amount', 'Overdue Fees'),
      charge('Second', 'Flat', 'Penalty')
    ]);
    fixture.nativeElement.querySelector('th.mat-column-type').click();
    fixture.detectChanges();

    translate.use('es');
    fixture.detectChanges();

    expect(shown(fixture, 'type')).toEqual([
      'A fijo',
      'B monto'
    ]);
  });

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
