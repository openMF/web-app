/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ChargesTabComponent } from './charges-tab.component';

describe('Shares ChargesTabComponent template', () => {
  /**
   * Renders the charges table in Spanish and returns the Fee/Penalty cell text.
   * @param penalty Whether the shares account charge is a penalty.
   */
  async function renderInSpanish(penalty: boolean): Promise<string> {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                sharesAccountData: {
                  status: { value: 'Closed' },
                  charges: [
                    {
                      id: 1,
                      name: 'Share Fee',
                      penalty,
                      isActive: true,
                      currency: { code: 'USD' },
                      chargeTimeType: { value: 'Share Account Activate' },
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

  // Fineract has no API to edit, delete, pay or waive one charge of a share account.
  it.each([
    'Submitted and pending approval',
    'Active'
  ])('shows no action buttons when the account is "%s"', async (status) => {
    await TestBed.configureTestingModule({
      imports: [
        ChargesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                sharesAccountData: {
                  status: { value: status },
                  charges: [
                    {
                      id: 1,
                      name: 'Share Fee',
                      penalty: false,
                      isActive: true,
                      currency: { code: 'USD' },
                      amount: 15,
                      chargeTimeType: { value: 'Share Account Activate' },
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

    const fixture = TestBed.createComponent(ChargesTabComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;

    expect(page.querySelector('td.mat-column-name').textContent.trim()).toBe('Share Fee');
    expect(page.querySelectorAll('button')).toHaveLength(0);
    expect(page.querySelector('th.mat-column-actions')).toBeNull();
  });
});
