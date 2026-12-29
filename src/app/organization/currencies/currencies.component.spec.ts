/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NEVER, Subject, of } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { OrganizationService } from '../organization.service';
import { CurrenciesComponent, ITEMS_SHOWN_PER_KIND, SEARCH_DEBOUNCE_MS } from './currencies.component';
import { buildUsageIndex } from './currency-presentation';
import { CurrencyUsageService, CurrencyUsageSnapshot } from './currency-usage.service';

describe('CurrenciesComponent', () => {
  let fixture: ComponentFixture<CurrenciesComponent>;
  let component: CurrenciesComponent;
  let organizationService: { updateCurrencies: jest.Mock };
  let usageService: { load: jest.Mock };
  let dialog: { open: jest.Mock };

  const usd = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' };
  const eur = { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€' };
  const kes = { code: 'KES', name: 'Kenyan Shilling', decimalPlaces: 2 };
  const jpy = { code: 'JPY', name: 'Japanese Yen', decimalPlaces: 0 };

  const loans = Array.from({ length: 7 }, (_, index) => ({
    id: index + 1,
    name: `Loan ${index + 1}`,
    productType: 'loan',
    currency: { code: 'USD' }
  }));

  const snapshot: CurrencyUsageSnapshot = {
    index: buildUsageIndex([
      { kind: 'LOAN', records: loans },
      { kind: 'SAVINGS', records: [{ id: 20, name: 'Wallet', currency: { code: 'KES' } }] },
      { kind: 'CHARGE', records: [{ id: 30, name: 'Old fee', active: false, currency: { code: 'USD' } }] }
    ]),
    failedKinds: []
  };

  function setUp(usage$ = of(snapshot)) {
    organizationService = { updateCurrencies: jest.fn().mockReturnValue(of({})) };
    usageService = { load: jest.fn().mockReturnValue(usage$) };
    dialog = { open: jest.fn() };

    TestBed.configureTestingModule({
      imports: [
        CurrenciesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              currencies: {
                selectedCurrencyOptions: [
                  usd,
                  eur,
                  kes,
                  jpy
                ],
                currencyOptions: [
                  usd,
                  eur,
                  kes,
                  jpy
                ]
              }
            })
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        { provide: CurrencyUsageService, useValue: usageService },
        { provide: MatDialog, useValue: dialog },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn().mockReturnValue(false) } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(CurrenciesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const codes = () => component.cards().map((card) => card.currency.code);
  const element = () => fixture.nativeElement as HTMLElement;

  it('shows a card per currency, most used first', () => {
    setUp();
    expect(codes()).toEqual([
      'USD',
      'KES',
      'EUR',
      'JPY'
    ]);
    expect(element().querySelectorAll('.currency-card').length).toBe(4);
  });

  it('writes a sample amount with the decimal places of each currency', () => {
    setUp();
    const byCode = new Map(
      component.cards().map((card) => [
        card.currency.code,
        card
      ])
    );
    expect(byCode.get('USD')?.sample).toEqual({ symbol: '$', number: '1,234.50' });
    expect(byCode.get('JPY')?.sample.number).toBe('1,235');
  });

  it('counts currencies, used ones, unused ones and what uses them', () => {
    setUp();
    expect(component.totals()).toEqual({ currencies: 4, inUse: 2, notUsed: 2, products: 9 });
  });

  it('sorts by name and by code', () => {
    setUp();
    component.sortControl.setValue('CODE');
    expect(codes()).toEqual([
      'EUR',
      'JPY',
      'KES',
      'USD'
    ]);
    component.sortControl.setValue('NAME');
    expect(codes()).toEqual([
      'EUR',
      'JPY',
      'KES',
      'USD'
    ]);
  });

  it('filters by whether the currency is used, and counts each filter', () => {
    setUp();
    component.filterControl.setValue('NOT_USED');
    expect(codes()).toEqual([
      'EUR',
      'JPY'
    ]);
    expect(component.filterCounts()).toEqual({ ALL: 4, IN_USE: 2, NOT_USED: 2 });
    component.filterControl.setValue('IN_USE');
    expect(codes()).toEqual([
      'USD',
      'KES'
    ]);
  });

  it('searches by code, name and symbol after a pause', fakeAsync(() => {
    setUp();
    component.searchControl.setValue('€');
    tick(SEARCH_DEBOUNCE_MS);
    expect(codes()).toEqual(['EUR']);
    component.searchControl.setValue('shilling');
    tick(SEARCH_DEBOUNCE_MS);
    expect(codes()).toEqual(['KES']);
    expect(component.hasFilters()).toBe(true);
  }));

  it('offers to clear the filters when nothing matches', fakeAsync(() => {
    setUp();
    component.searchControl.setValue('nothing like this');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(element().querySelector('.currencies-message')).not.toBeNull();

    component.clearFilters();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(codes().length).toBe(4);
  }));

  it('ignores the usage filter until the usage is read', () => {
    setUp(NEVER);
    component.filterControl.setValue('IN_USE');
    expect(component.usageKnown()).toBe(false);
    expect(codes().length).toBe(4);
    fixture.detectChanges();
    expect(element().querySelectorAll('.usage-bar-loading').length).toBe(4);
  });

  it('opens the details of a card and closes them on a second click', () => {
    setUp();
    component.toggleDetails('USD');
    fixture.detectChanges();
    expect(component.selectedCard()?.currency.code).toBe('USD');
    expect(element().querySelector('.currencies-detail')).not.toBeNull();
    expect(element().querySelector('.currency-card-selected')).not.toBeNull();

    component.toggleDetails('USD');
    fixture.detectChanges();
    expect(element().querySelector('.currencies-detail')).toBeNull();
  });

  it('lists the first few products of a kind, then all of them', () => {
    setUp();
    component.toggleDetails('USD');
    const card = component.selectedCard()!;
    expect(component.selectedKinds()).toEqual([
      { kind: 'LOAN', count: 7 },
      { kind: 'CHARGE', count: 1 }
    ]);
    expect(component.itemsOf(card, 'LOAN').length).toBe(ITEMS_SHOWN_PER_KIND);

    component.toggleKind('LOAN');
    expect(component.itemsOf(card, 'LOAN').length).toBe(7);
    component.toggleKind('LOAN');
    expect(component.itemsOf(card, 'LOAN').length).toBe(ITEMS_SHOWN_PER_KIND);
  });

  it('links each product to its page and counts the inactive ones', () => {
    setUp();
    component.toggleDetails('USD');
    fixture.detectChanges();
    const links = Array.from(element().querySelectorAll<HTMLAnchorElement>('.currencies-item'));
    expect(links.length).toBe(ITEMS_SHOWN_PER_KIND + 1);
    expect(links[0].getAttribute('href')).toBe('/products/loan-products/1');
    expect(component.selectedInactive()).toBe(1);
  });

  it('shows the sample amounts of the selected currency', () => {
    setUp();
    component.toggleDetails('EUR');
    fixture.detectChanges();
    const samples = Array.from(element().querySelectorAll('.currencies-sample-number')).map((node) =>
      node.textContent?.trim()
    );
    expect(samples).toEqual([
      '1.00',
      '1,234.50',
      '1,000,000.00'
    ]);
  });

  it('removes a currency through the dialog, closes its details and offers to undo', () => {
    setUp();
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });
    component.toggleDetails('EUR');
    fixture.detectChanges();

    component.remove(component.selectedCard()!);
    fixture.detectChanges();

    expect(organizationService.updateCurrencies).toHaveBeenCalledWith([
      'USD',
      'KES',
      'JPY'
    ]);
    expect(component.selectedCard()).toBeNull();
    expect(codes()).not.toContain('EUR');
    expect(element().querySelector('.currencies-notice')?.textContent).toContain('EUR');

    component.editor.undo();
    fixture.detectChanges();
    expect(organizationService.updateCurrencies).toHaveBeenLastCalledWith([
      'USD',
      'EUR',
      'KES',
      'JPY'
    ]);
    expect(codes()).toContain('EUR');
    expect(element().querySelector('.currencies-notice')).toBeNull();
  });

  it('warns about lists it could not read and reads them again', () => {
    setUp(of({ ...snapshot, failedKinds: ['CHARGE'] }));
    fixture.detectChanges();
    expect(element().querySelector('.currencies-notice-warning')).not.toBeNull();

    usageService.load.mockReturnValue(of(snapshot));
    component.editor.loadUsage();
    fixture.detectChanges();
    expect(usageService.load).toHaveBeenCalledTimes(2);
    expect(element().querySelector('.currencies-notice-warning')).toBeNull();
  });

  it('selects All again when the selected filter chip is clicked', () => {
    setUp();
    const chips = () => Array.from(element().querySelectorAll<HTMLElement>('mat-chip-option'));
    const clickChip = (index: number) => {
      chips()[index].querySelector('button')!.click();
      fixture.detectChanges();
    };
    clickChip(0);
    expect(component.filterControl.value).toBe('ALL');
    expect(component.hasFilters()).toBe(false);
    clickChip(1);
    clickChip(1);
    expect(component.filterControl.value).toBe('ALL');
    expect(codes().length).toBe(4);
    expect(chips().map((chip) => chip.classList.contains('mat-mdc-chip-selected'))).toEqual([
      true,
      false,
      false
    ]);
  });

  it('does not call a currency unused while some lists are missing', () => {
    setUp(of({ ...snapshot, failedKinds: ['SHARE'] }));
    const badges = Array.from(element().querySelectorAll('.currency-card .currencies-badge')).map((badge) =>
      badge.textContent?.trim()
    );
    expect(badges).toEqual([
      'labels.text.In use',
      'labels.text.In use',
      'labels.inputs.Unknown',
      'labels.inputs.Unknown'
    ]);
    expect(element().querySelector('.currency-card-unused')).toBeNull();

    component.filterControl.setValue('NOT_USED');
    expect(codes().length).toBe(4);
    component.filterControl.setValue('IN_USE');
    expect(codes()).toEqual([
      'USD',
      'KES'
    ]);

    component.toggleDetails('EUR');
    fixture.detectChanges();
    expect(element().querySelector('.currencies-unused')).toBeNull();
  });

  it('marks the count on a card as partial only while some lists are missing', () => {
    setUp(of({ ...snapshot, failedKinds: ['SHARE'] }));
    const count = () => element().querySelector('.currency-card-usage-text strong')?.textContent?.trim();
    expect(count()).toBe('8+');

    usageService.load.mockReturnValue(of(snapshot));
    component.editor.loadUsage();
    fixture.detectChanges();
    expect(count()).toBe('8');
  });

  it('writes names and amounts in the new language after a change of language', () => {
    setUp();
    TestBed.inject(TranslateService).use('de-DE');
    const card = component.cards().find((candidate) => candidate.currency.code === 'USD');
    expect(card?.name).toBe('US-Dollar');
    expect(card?.sample.number).toBe('1.234,50');
  });

  it('keeps the user on the page while a change is saved', () => {
    setUp();
    const response$ = new Subject<unknown>();
    organizationService.updateCurrencies.mockReturnValue(response$);
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });
    component.remove(component.cards()[0]);
    expect(component.isCommandRunning()).toBe(true);
    response$.next({});
    response$.complete();
    expect(component.isCommandRunning()).toBe(false);
  });

  it('goes on to the catalog from the setup wizard', () => {
    setUp();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
    component.nextStep();
    expect(navigate).toHaveBeenCalledWith(['/organization/currencies/manage']);
  });
});
