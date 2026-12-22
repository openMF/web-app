/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { OrganizationService } from '../../organization.service';
import { ManageCurrenciesComponent } from './manage-currencies.component';

describe('ManageCurrenciesComponent', () => {
  let component: ManageCurrenciesComponent;
  let fixture: ComponentFixture<ManageCurrenciesComponent>;
  let organizationService: { updateCurrencies: jest.Mock };
  let dialog: { open: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  const usd = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$', nameCode: 'currency.USD' };
  const eur = { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€', nameCode: 'currency.EUR' };

  beforeEach(async () => {
    organizationService = {
      updateCurrencies: jest.fn().mockReturnValue(of({}))
    };
    dialog = {
      open: jest.fn()
    };
    pendingApproval = {
      handle: jest.fn().mockReturnValue(false)
    };

    await TestBed.configureTestingModule({
      imports: [
        ManageCurrenciesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                currencies: {
                  selectedCurrencyOptions: [usd],
                  currencyOptions: [
                    usd,
                    eur
                  ]
                }
              })
            }
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: MatDialog, useValue: dialog },
        {
          provide: Router,
          useValue: { navigate: jest.fn(), routeReuseStrategy: {}, onSameUrlNavigation: 'reload' }
        },
        { provide: ConfigurationWizardService, useValue: { showCurrencyForm: false } },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: PendingApprovalService, useValue: pendingApproval },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    const iconLibrary = TestBed.inject(FaIconLibrary);
    iconLibrary.addIconPacks(fas);

    fixture = TestBed.createComponent(ManageCurrenciesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.formRef = { resetForm: jest.fn() };
  });

  it('adds a currency in place to preserve the shared resolver array and guards duplicate submits', () => {
    const response$ = new Subject<any>();
    const sharedRef = component.selectedCurrencies;
    organizationService.updateCurrencies.mockReturnValue(response$);

    component.currencyForm.setValue({ currency: eur });
    component.addCurrency();
    component.addCurrency();

    expect(organizationService.updateCurrencies).toHaveBeenCalledTimes(1);
    expect(organizationService.updateCurrencies).toHaveBeenCalledWith([
      'USD',
      'EUR'
    ]);
    expect(component.isSubmitting).toBe(true);

    response$.next({});
    response$.complete();

    expect(component.isSubmitting).toBe(false);
    expect(component.selectedCurrencies).toBe(sharedRef);
    expect(component.selectedCurrencies).toEqual([
      usd,
      eur
    ]);
  });

  it('does not mutate selectedCurrencies when addCurrency is queued for maker-checker approval', () => {
    pendingApproval.handle.mockReturnValue(true);
    component.currencyForm.setValue({ currency: eur });

    component.addCurrency();

    expect(component.selectedCurrencies).toEqual([usd]);
  });

  it('does not throw when delete or setup dialogs are dismissed with undefined', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    expect(() => component.deleteCurrency('USD', 0)).not.toThrow();
    expect(() => component.openDialog()).not.toThrow();
    expect(organizationService.updateCurrencies).not.toHaveBeenCalled();
  });

  it('deletes the matching currency by code even if index is stale', () => {
    component.selectedCurrencies = [
      usd,
      eur
    ];
    dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

    component.deleteCurrency('USD', 99);

    expect(organizationService.updateCurrencies).toHaveBeenCalledWith(['EUR']);
    expect(component.selectedCurrencies).toEqual([eur]);
  });
});
