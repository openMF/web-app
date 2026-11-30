/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { ChargesTabComponent } from './charges-tab.component';

describe('Recurring Deposits ChargesTabComponent template', () => {
  /**
   * Renders the charges table in Spanish and returns the Fee/Penalty cell text.
   * @param penalty Whether the recurring deposit account charge is a penalty.
   */
  async function renderInSpanish(penalty: boolean): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: {} },
        { provide: SavingsService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                recurringDepositsAccountData: {
                  status: { value: 'Closed' },
                  charges: [
                    {
                      id: 1,
                      name: 'Late Deposit Fee',
                      penalty,
                      isActive: true,
                      amountOutstanding: 0,
                      currency: { code: 'USD' },
                      chargeTimeType: { value: 'Specified due date' },
                      chargeCalculationType: { value: 'Flat' }
                    }
                  ]
                }
              })
            }
          }
        }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', { labels: { catalogs: { Penalty: 'Penalización', Fee: 'Comisión' } } });
    translate.use('es');

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('td.mat-column-feeOrPenalty').textContent.trim();
  }

  it('translates the fee type', async () => {
    expect(await renderInSpanish(false)).toBe('Comisión');
  });

  it('translates the penalty type', async () => {
    expect(await renderInSpanish(true)).toBe('Penalización');
  });
});
