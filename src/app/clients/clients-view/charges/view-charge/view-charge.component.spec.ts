/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDollarSign, faTrash } from '@fortawesome/free-solid-svg-icons';
import { ClientsService } from 'app/clients/clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { ViewChargeComponent } from './view-charge.component';

describe('ViewChargeComponent template', () => {
  it('translates the charge time type, calculation type and transaction type', async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        { provide: ClientsService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { decimals: 2 } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              clientChargeData: {
                id: 1,
                clientId: 1,
                name: 'Client Fee',
                currency: { name: 'US Dollar' },
                chargeTimeType: { value: 'Specified due date' },
                chargeCalculationType: { value: 'Flat' },
                clientTransactionDatas: [
                  { id: 5, officeName: 'Head Office', type: { value: 'PAY_CHARGE' }, amount: 10, reversed: false }
                ]
              }
            })
          }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDollarSign, faTrash);

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('es', {
      labels: {
        catalogs: { 'Specified due date': 'Fecha de Vencimiento', Flat: 'Monto fijo', PAY_CHARGE: 'Pagar Comisión' }
      }
    });
    translate.use('es');

    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Fecha de Vencimiento');
    expect(text).toContain('Monto fijo');
    expect(text).not.toContain('Specified due date');
    expect(text).toContain('Pagar Comisión');
    expect(text).not.toContain('PAY_CHARGE');
  });
});

describe('ViewChargeComponent refresh', () => {
  const charge = (amountWaived: number, amountOutstanding: number) => ({
    id: 1,
    clientId: 1,
    name: 'Client Fee',
    currency: { name: 'US Dollar' },
    chargeTimeType: { value: 'Specified due date' },
    chargeCalculationType: { value: 'Flat' },
    amountWaived,
    amountOutstanding,
    clientTransactionDatas: [
      { id: 5, officeName: 'Head Office', type: { value: 'PAY_CHARGE' }, amount: 10, reversed: false }
    ]
  });
  let reloadedCharge: Subject<any>;

  beforeEach(async () => {
    reloadedCharge = new Subject();
    await TestBed.configureTestingModule({
      imports: [
        ViewChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DecimalPipe,
        provideRouter([]),
        {
          provide: ClientsService,
          useValue: {
            waiveClientCharge: () => of({}),
            undoTransaction: () => of({}),
            getSelectedChargeData: () => reloadedCharge
          }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { decimals: 2 } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '' } },
        { provide: ActivatedRoute, useValue: { data: of({ clientChargeData: charge(0, 100) }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDollarSign, faTrash);
  });

  function clickAndReload(isTarget: (button: HTMLButtonElement) => boolean) {
    const fixture = TestBed.createComponent(ViewChargeComponent);
    fixture.detectChanges();
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    buttons.find(isTarget).click();
    fixture.detectChanges();
    // The reloaded charge arrives after the click, like a real HTTP response.
    reloadedCharge.next(charge(100, 0));
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  it('shows the waived and outstanding amounts after waiving the charge', () => {
    const text = clickAndReload((button) => button.textContent.includes('Waive Charge'));
    expect(text).toContain('labels.inputs.Waived100');
    expect(text).toContain('labels.inputs.Outstanding0');
  });

  it('shows the reloaded charge after undoing a transaction', () => {
    const text = clickAndReload((button) => button.classList.contains('del-btn'));
    expect(text).toContain('labels.inputs.Waived100');
    expect(text).toContain('labels.inputs.Outstanding0');
  });
});
