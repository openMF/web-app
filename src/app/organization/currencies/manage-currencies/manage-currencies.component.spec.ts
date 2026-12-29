/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { ContinueSetupDialogComponent } from '../../../configuration-wizard/continue-setup-dialog/continue-setup-dialog.component';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { OrganizationService } from '../../organization.service';
import { buildUsageIndex } from '../currency-presentation';
import { CurrencyUsageService, CurrencyUsageSnapshot } from '../currency-usage.service';
import { RemoveCurrencyDialogComponent } from '../remove-currency-dialog/remove-currency-dialog.component';
import { CATALOG_SEARCH_DEBOUNCE_MS, ManageCurrenciesComponent } from './manage-currencies.component';

describe('ManageCurrenciesComponent', () => {
  let component: ManageCurrenciesComponent;
  let fixture: ComponentFixture<ManageCurrenciesComponent>;
  let organizationService: { updateCurrencies: jest.Mock };
  let dialog: { open: jest.Mock };
  let usageService: { load: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  let wizard: { showCurrencyForm: boolean; showCreateHoliday?: boolean; showCurrencyList?: boolean };
  let currencies: { selectedCurrencyOptions: any[]; currencyOptions: any[] };

  const usd = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$', nameCode: 'currency.USD' };
  const eur = { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€', nameCode: 'currency.EUR' };
  const jpy = { code: 'JPY', name: 'Japanese Yen', decimalPlaces: 0, nameCode: 'currency.JPY' };
  const bhd = { code: 'BHD', name: 'Bahraini Dinar', decimalPlaces: 3, nameCode: 'currency.BHD' };

  const snapshot: CurrencyUsageSnapshot = {
    index: buildUsageIndex([{ kind: 'SAVINGS', records: [{ id: 1, name: 'Wallet', currency: { code: 'USD' } }] }]),
    failedKinds: []
  };

  beforeEach(async () => {
    organizationService = {
      updateCurrencies: jest.fn().mockReturnValue(of({}))
    };
    dialog = {
      open: jest.fn()
    };
    usageService = { load: jest.fn().mockReturnValue(of(snapshot)) };
    pendingApproval = {
      handle: jest.fn().mockReturnValue(false)
    };
    wizard = { showCurrencyForm: false };
    // Like the server, the options leave out the currencies the organization already has.
    currencies = {
      selectedCurrencyOptions: [usd],
      currencyOptions: [
        eur,
        jpy,
        bhd
      ]
    };

    await TestBed.configureTestingModule({
      imports: [
        ManageCurrenciesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({ currencies })
            }
          }
        },
        { provide: OrganizationService, useValue: organizationService },
        { provide: CurrencyUsageService, useValue: usageService },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: MatDialog, useValue: dialog },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: PendingApprovalService, useValue: pendingApproval },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ]
    }).compileComponents();

    const iconLibrary = TestBed.inject(FaIconLibrary);
    iconLibrary.addIconPacks(fas);

    fixture = TestBed.createComponent(ManageCurrenciesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const shownCodes = () => component.groups().flatMap((group) => group.tiles.map((tile) => tile.currency.code));
  const element = () => fixture.nativeElement as HTMLElement;

  it('groups the catalog by the first letter of the name', () => {
    expect(component.groups().map((group) => group.letter)).toEqual([
      'B',
      'E',
      'J',
      'U'
    ]);
    expect(element().querySelectorAll('.catalog-tile').length).toBe(4);
  });

  it('groups by code when asked', () => {
    component.groupingControl.setValue('CODE');
    expect(shownCodes()).toEqual([
      'BHD',
      'EUR',
      'JPY',
      'USD'
    ]);
  });

  it('enables only the letters that have currencies in the index', () => {
    const present = component
      .letters()
      .filter((entry) => entry.present)
      .map((entry) => entry.letter);
    expect(present).toEqual([
      'B',
      'E',
      'J',
      'U'
    ]);
    expect(component.letters().length).toBe(26);
  });

  it('marks the organization currencies and how much each is used', () => {
    const tiles = new Map(
      component.groups().flatMap((group) =>
        group.tiles.map((tile) => [
          tile.currency.code,
          tile
        ])
      )
    );
    expect(tiles.get('USD')?.selected).toBe(true);
    expect(tiles.get('USD')?.usageTotal).toBe(1);
    expect(tiles.get('EUR')?.selected).toBe(false);
    expect(element().querySelector('.catalog-tile-selected .catalog-tile-used')?.textContent?.trim()).toBe('1');
  });

  it('filters the organization currencies and the ones it can add, and counts both', () => {
    component.filterControl.setValue('SELECTED');
    expect(shownCodes()).toEqual(['USD']);
    component.filterControl.setValue('AVAILABLE');
    expect(shownCodes()).toEqual([
      'BHD',
      'EUR',
      'JPY'
    ]);
    expect(component.filterCounts()).toEqual({ ALL: 4, SELECTED: 1, AVAILABLE: 3 });
  });

  it('filters by decimal places, listing the settings found', () => {
    expect(component.placesOptions()).toEqual([
      0,
      2,
      3
    ]);
    component.placesControl.setValue(3);
    expect(shownCodes()).toEqual(['BHD']);
    component.placesControl.setValue(0);
    expect(shownCodes()).toEqual(['JPY']);
  });

  it('searches after a pause and clears every filter', fakeAsync(() => {
    component.searchControl.setValue('yen');
    tick(CATALOG_SEARCH_DEBOUNCE_MS);
    expect(shownCodes()).toEqual(['JPY']);

    component.searchControl.setValue('none like this');
    tick(CATALOG_SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(element().querySelector('.catalog-message')).not.toBeNull();

    component.placesControl.setValue(2);
    component.clearFilters();
    tick(CATALOG_SEARCH_DEBOUNCE_MS);
    expect(shownCodes().length).toBe(4);
    expect(component.hasFilters()).toBe(false);
  }));

  it('adds a currency in place to preserve the shared resolver array and guards duplicate submits', () => {
    const response$ = new Subject<any>();
    const sharedRef = currencies.selectedCurrencyOptions;
    organizationService.updateCurrencies.mockReturnValue(response$);

    component.add(eur);
    component.add(eur);

    expect(organizationService.updateCurrencies).toHaveBeenCalledTimes(1);
    expect(organizationService.updateCurrencies).toHaveBeenCalledWith([
      'USD',
      'EUR'
    ]);
    expect(component.editor.submitting()).toBe(true);
    expect(component.isCommandRunning()).toBe(true);

    response$.next({});
    response$.complete();

    expect(component.editor.submitting()).toBe(false);
    expect(component.isCommandRunning()).toBe(false);
    expect(currencies.selectedCurrencyOptions).toBe(sharedRef);
    expect(currencies.selectedCurrencyOptions).toEqual([
      usd,
      eur
    ]);
  });

  it('adds a currency from its tile and lists it beside the catalog', () => {
    const tile = component.groups()[1].tiles[0];
    component.toggle(tile);
    fixture.detectChanges();

    expect(component.selectedTiles().map((selected) => selected.currency.code)).toEqual([
      'USD',
      'EUR'
    ]);
    expect(element().querySelectorAll('.catalog-selected-item').length).toBe(2);
    expect(element().querySelector('.catalog-notice')?.textContent).toContain('EUR');
  });

  it('does not mutate the selected currencies when adding is queued for maker-checker approval', () => {
    pendingApproval.handle.mockReturnValue(true);

    component.add(eur);

    expect(currencies.selectedCurrencyOptions).toEqual([usd]);
    expect(component.editor.lastChange()).toBeNull();
  });

  it('removes a currency from its tile only after the dialog confirms it', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });
    const usdTile = component.groups()[3].tiles[0];

    component.toggle(usdTile);

    expect(dialog.open).toHaveBeenCalledWith(RemoveCurrencyDialogComponent, expect.anything());
    expect(organizationService.updateCurrencies).not.toHaveBeenCalled();

    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });
    component.toggle(usdTile);

    expect(organizationService.updateCurrencies).toHaveBeenCalledWith([]);
    expect(currencies.selectedCurrencyOptions).toEqual([]);
  });

  it('removes the matching currency by code', () => {
    currencies.selectedCurrencyOptions.push(eur);
    component.editor.attach(currencies);
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });

    component.remove(usd);

    expect(organizationService.updateCurrencies).toHaveBeenCalledWith(['EUR']);
    expect(currencies.selectedCurrencyOptions).toEqual([eur]);
  });

  it('opens the next setup step after adding a currency from the wizard', () => {
    wizard.showCurrencyForm = true;
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.add(eur);

    expect(wizard.showCurrencyForm).toBe(false);
    expect(dialog.open).toHaveBeenCalledWith(ContinueSetupDialogComponent, expect.anything());
  });

  it('does not throw when the setup dialog is dismissed', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });
    expect(() => component.openDialog()).not.toThrow();
    expect(organizationService.updateCurrencies).not.toHaveBeenCalled();
  });

  it('goes on to holidays from the wizard', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.nextStep();
    expect(wizard.showCreateHoliday).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/organization']);
  });

  it('selects All again when the selected filter chip is clicked', () => {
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
    expect(shownCodes().length).toBe(4);
    expect(chips().map((chip) => chip.classList.contains('mat-mdc-chip-selected'))).toEqual([
      true,
      false,
      false
    ]);
  });

  it('does not call a currency unused while some lists are missing, and reads them again', () => {
    const meta = () => element().querySelector('.catalog-selected-meta')?.textContent;
    usageService.load.mockReturnValue(of({ index: new Map(), failedKinds: ['SAVINGS'] }));
    component.editor.loadUsage();
    fixture.detectChanges();
    expect(meta()).toContain('labels.inputs.Unknown');
    expect(meta()).not.toContain('labels.text.Not used');

    usageService.load.mockReturnValue(of(snapshot));
    element().querySelector<HTMLButtonElement>('.catalog-notice-warning button')!.click();
    fixture.detectChanges();
    expect(element().querySelector('.catalog-notice-warning')).toBeNull();
    expect(meta()).toContain('labels.text.Used by 1');
  });

  it('marks the counts as partial only while some lists are missing', () => {
    const tileCount = () => element().querySelector('.catalog-tile-used')?.textContent?.trim();
    const tileTooltip = () => fixture.debugElement.query(By.css('.catalog-tile-used')).injector.get(MatTooltip).message;
    const listed = () => element().querySelector('.catalog-selected-meta')?.textContent?.trim();
    expect(tileCount()).toBe('1');
    expect(tileTooltip()).toBe('labels.text.Used by: 1');
    expect(listed()).toMatch(/labels\.text\.Used by 1$/);

    usageService.load.mockReturnValue(of({ ...snapshot, failedKinds: ['SHARE'] }));
    component.editor.loadUsage();
    fixture.detectChanges();
    expect(tileCount()).toBe('1+');
    expect(tileTooltip()).toBe('labels.text.Used by: 1+');
    expect(listed()).toMatch(/labels\.text\.Used by 1\+$/);
  });

  it('names the catalog in the new language after a change of language', () => {
    TestBed.inject(TranslateService).use('de-DE');
    const tiles = component.groups().flatMap((group) => group.tiles);
    expect(tiles.find((tile) => tile.currency.code === 'USD')?.name).toBe('US-Dollar');
  });

  it('scrolls the catalog to a letter', () => {
    const heading = element().querySelector<HTMLElement>('#catalog-letter-J')!;
    heading.scrollIntoView = jest.fn();

    component.jumpTo('J');

    expect(heading.scrollIntoView).toHaveBeenCalled();
  });

  it('lists names in another script under # in the index, and scrolls to them', () => {
    TestBed.inject(TranslateService).use('ko-KO');
    fixture.detectChanges();
    expect(
      component
        .letters()
        .filter((entry) => entry.present)
        .map((entry) => entry.letter)
    ).toEqual(['#']);
    const heading = element().querySelector<HTMLElement>('[id="catalog-letter-#"]')!;
    heading.scrollIntoView = jest.fn();

    const buttons = element().querySelectorAll<HTMLButtonElement>('.catalog-letter');
    buttons[buttons.length - 1].click();

    expect(heading.scrollIntoView).toHaveBeenCalled();
  });
});
