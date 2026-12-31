/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { BaseTellerService, DenominationCatalogEntry } from '../base-teller.service';
import { DenominationCatalogComponent } from './denomination-catalog.component';
import { DenominationRegistrationDialogComponent } from './denomination-registration-dialog.component';

const CURRENCIES = [
  { code: 'SYN', name: 'Synthetic Peso', decimalPlaces: 2 },
  { code: 'SYZ', name: 'Synthetic Yen', decimalPlaces: 0 }
];

function row(
  id: number,
  identifier: string,
  value: number | string,
  active: boolean,
  extra = {}
): DenominationCatalogEntry {
  return { id, identifier, currencyCode: 'SYN', value, denominationType: 'BANKNOTE', active, ...extra };
}

describe('DenominationCatalogComponent', () => {
  let fixture: ComponentFixture<DenominationCatalogComponent>;
  let component: DenominationCatalogComponent;
  let service: {
    getDenominationCatalog: jest.Mock;
    getServicePaymentCurrencies: jest.Mock;
    activateDenomination: jest.Mock;
  };
  let dialog: { open: jest.Mock };
  let dialogResult: Subject<unknown>;
  let catalog: DenominationCatalogEntry[];

  async function create(permissions: string[], query: Record<string, string> = {}): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [
        DenominationCatalogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideAnimationsAsync(),
        { provide: BaseTellerService, useValue: service },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } }
      ]
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
    fixture = TestBed.createComponent(DenominationCatalogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function testId(id: string): HTMLElement | null {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`);
  }

  beforeEach(() => {
    catalog = [
      row(1, 'SYN-B500', 500, true),
      row(2, 'SYN-B100', 100.5, false),
      row(3, 'SYN-C1', 1, true, { denominationType: 'COIN' }),
      row(4, 'OLD-B20', 20, true, { currencyCode: 'OLD', denominationType: 'BILL' })
    ];
    service = {
      getDenominationCatalog: jest.fn(() => of(catalog)),
      getServicePaymentCurrencies: jest.fn(() => of({ selectedCurrencyOptions: CURRENCIES })),
      activateDenomination: jest.fn(() => of({ ...catalog[1], active: true }))
    };
    dialogResult = new Subject();
    dialog = { open: jest.fn(() => ({ afterClosed: () => dialogResult })) };
  });

  it('groups the whole catalog by currency, including enabled currencies without denominations', async () => {
    await create(['ALL_FUNCTIONS']);

    expect(
      component.groups.map((group) => [
        group.code,
        group.total,
        group.activeCount,
        group.enabled
      ])
    ).toEqual([
      [
        'OLD',
        1,
        1,
        false
      ],
      [
        'SYN',
        3,
        2,
        true
      ],
      [
        'SYZ',
        0,
        0,
        true
      ]
    ]);
    expect(component.formatValue(catalog[1], component.groups[1])).toBe('100.50');
    expect(component.typeKey('BILL')).toBe('denominationCatalog.types.BANKNOTE');
    expect(component.typeKey('COIN')).toBe('denominationCatalog.types.COIN');
    expect(testId('denomination-empty-SYZ')).not.toBeNull();
    expect(text()).toContain('SYN-B500');
  });

  it('filters by currency and status without another request', async () => {
    await create(['ALL_FUNCTIONS']);

    component.filters.setValue({ currencyCode: 'SYN', status: 'INACTIVE' });

    expect(component.groups.map((group) => group.code)).toEqual(['SYN']);
    expect(component.groups[0].entries.map((entry) => entry.identifier)).toEqual(['SYN-B100']);
    component.filters.controls.status.setValue('ACTIVE');
    expect(component.groups[0].entries.map((entry) => entry.identifier)).toEqual([
      'SYN-B500',
      'SYN-C1'
    ]);
    expect(service.getDenominationCatalog).toHaveBeenCalledTimes(1);
  });

  it('opens on the currency from the Cash Drawer Opening link, even when it has no rows', async () => {
    catalog = [];
    service.getDenominationCatalog.mockReturnValue(of([]));
    await create(['ALL_FUNCTIONS'], { currencyCode: 'syz', from: 'cash-allocation' });

    expect(component.filters.controls.currencyCode.value).toBe('SYZ');
    expect(component.groups.map((group) => group.code)).toEqual(['SYZ']);
    expect(testId('denomination-return-to-opening')?.getAttribute('href')).toBe(
      '/organization/base-teller/cash-allocations?currencyCode=SYZ'
    );

    component.filters.controls.currencyCode.setValue('SYN');
    fixture.detectChanges();
    expect(testId('denomination-return-to-opening')?.getAttribute('href')).toBe(
      '/organization/base-teller/cash-allocations?currencyCode=SYN'
    );
    component.filters.controls.currencyCode.setValue(null);
    fixture.detectChanges();
    expect(testId('denomination-return-to-opening')?.getAttribute('href')).toBe(
      '/organization/base-teller/cash-allocations?currencyCode=SYZ'
    );
  });

  it('shows the catalog read-only to users without create or activate permissions', async () => {
    await create(['ALL_FUNCTIONS_READ']);

    expect(component.canCreate).toBe(false);
    expect(component.canActivate).toBe(false);
    expect(component.displayedColumns).not.toContain('actions');
    expect(testId('denomination-register')).toBeNull();
    expect(testId('denomination-activate-SYN-B100')).toBeNull();
    component.openRegistration();
    component.activate(catalog[1], component.groups[1]);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('separates create and activate permissions', async () => {
    await create([
      'READ_BASE_TELLER_DENOMINATION_CATALOG',
      'ACTIVATE_BASE_TELLER_DENOMINATION_CATALOG'
    ]);

    expect(testId('denomination-register')).toBeNull();
    expect(testId('denomination-activate-SYN-B100')).not.toBeNull();
    expect(testId('denomination-activate-SYN-B500')).toBeNull();
  });

  it('activates after confirmation and reloads the authoritative catalog', async () => {
    await create(['ALL_FUNCTIONS']);
    const refreshed = catalog.map((entry) => (entry.id === 2 ? { ...entry, active: true } : entry));
    service.getDenominationCatalog.mockReturnValue(of(refreshed));

    component.activate(catalog[1], component.groups[1]);
    expect(dialog.open.mock.calls[0][0]).toBe(ConfirmationDialogComponent);
    expect(service.activateDenomination).not.toHaveBeenCalled();
    dialogResult.next({ confirm: true });
    dialogResult.complete();

    expect(service.activateDenomination).toHaveBeenCalledWith(2);
    expect(service.getDenominationCatalog).toHaveBeenCalledTimes(2);
    expect(component.groups[1].activeCount).toBe(3);
    expect(component.notice).toEqual(
      expect.objectContaining({ key: 'denominationCatalog.notices.activated', tone: 'success' })
    );
    expect(component.activatingId).toBeUndefined();
  });

  it('formats face values from their decimal text without floating-point rounding', async () => {
    await create(['ALL_FUNCTIONS']);
    const [
      ,
      syn,
      syz
    ] = component.groups;

    expect(component.formatValue(row(5, 'BIG', '1234567890123.123456', true), syn)).toBe('1,234,567,890,123.123456');
    expect(component.formatValue(row(6, 'SCALED', '100.500000', true), syn)).toBe('100.50');
    expect(component.formatValue(row(7, 'WHOLE', '500.000000', true), syn)).toBe('500.00');
    expect(component.formatValue(row(8, 'YEN', 10000, true), syz)).toBe('10,000');
    expect(component.formatValue(row(9, 'ODD', 'n/a', true), syn)).toBe('n/a');
  });

  it('reloads again after an activation that commits while an earlier read is still in flight', async () => {
    await create(['ALL_FUNCTIONS']);
    const stale = new Subject<DenominationCatalogEntry[]>();
    const refreshed = catalog.map((entry) => (entry.id === 2 ? { ...entry, active: true } : entry));
    service.getDenominationCatalog.mockReturnValueOnce(stale).mockReturnValue(of(refreshed));
    component.activate(catalog[1], component.groups[1]);
    component.refresh();
    expect(component.isLoading).toBe(true);

    dialogResult.next({ confirm: true });
    dialogResult.complete();
    expect(service.activateDenomination).toHaveBeenCalledWith(2);
    stale.next(catalog);
    stale.complete();

    expect(service.getDenominationCatalog).toHaveBeenCalledTimes(3);
    expect(component.isLoading).toBe(false);
    expect(component.groups[1].activeCount).toBe(3);
    expect(component.notice).toEqual(
      expect.objectContaining({ key: 'denominationCatalog.notices.activated', tone: 'success' })
    );
  });

  it('does nothing when the activation is cancelled', async () => {
    await create(['ALL_FUNCTIONS']);

    component.activate(catalog[1], component.groups[1]);
    dialogResult.next(undefined);
    dialogResult.complete();

    expect(service.activateDenomination).not.toHaveBeenCalled();
  });

  it('explains structured activation errors and refreshes after an unknown outcome', async () => {
    await create(['ALL_FUNCTIONS']);
    service.activateDenomination.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              errors: [
                { userMessageGlobalisationCode: 'validation.msg.baseTeller.denominationCatalog.identifier.duplicate' }
              ]
            }
          })
      )
    );
    component.activate(catalog[1], component.groups[1]);
    dialogResult.next({ confirm: true });

    expect(component.notice).toEqual(
      expect.objectContaining({
        key: 'denominationCatalog.errors.activationFailed',
        detail: 'denominationCatalog.errors.activationDuplicate',
        tone: 'error'
      })
    );
    expect(service.getDenominationCatalog).toHaveBeenCalledTimes(1);

    dialogResult = new Subject();
    service.activateDenomination.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
    component.activate(catalog[1], component.groups[1]);
    dialogResult.next({ confirm: true });

    expect(component.notice?.key).toBe('denominationCatalog.errors.activationUncertain');
    expect(service.getDenominationCatalog).toHaveBeenCalledTimes(2);
  });

  it('refreshes and shows the registered currency after a confirmed registration', async () => {
    await create(['ALL_FUNCTIONS'], { currencyCode: 'SYZ' });
    const registered = { ...row(9, 'SYN-B200', 200, false) };
    service.getDenominationCatalog.mockReturnValue(
      of([
        ...catalog,
        registered
      ])
    );

    component.filters.controls.status.setValue('ACTIVE');
    component.openRegistration();
    expect(dialog.open.mock.calls[0][0]).toBe(DenominationRegistrationDialogComponent);
    expect(dialog.open.mock.calls[0][1]).toEqual(
      expect.objectContaining({ data: { currencies: CURRENCIES, currencyCode: 'SYZ', currencyLookupFailed: false } })
    );
    dialogResult.next({ registration: registered });

    expect(component.filters.getRawValue()).toEqual({ currencyCode: 'SYN', status: 'ALL' });
    expect(component.groups[0].entries.map((entry) => entry.identifier)).toContain('SYN-B200');
    expect(component.notice?.key).toBe('denominationCatalog.notices.registeredInactive');
  });

  it('keeps the catalog usable when organization currencies cannot be read', async () => {
    service.getServicePaymentCurrencies.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    await create(['READ_BASE_TELLER_DENOMINATION_CATALOG']);

    expect(component.currenciesUnavailable).toBe(true);
    expect(
      component.groups.map((group) => [
        group.code,
        group.enabled
      ])
    ).toEqual([
      [
        'OLD',
        null
      ],
      [
        'SYN',
        null
      ]
    ]);
  });

  it('removes the rows on screen and shows a localized error when a refresh is refused', async () => {
    // Arrange: the populated catalog is on screen.
    await create(['READ_BASE_TELLER_DENOMINATION_CATALOG']);
    expect(testId('denomination-table-SYN')?.textContent).toContain('SYN-B500');
    service.getDenominationCatalog.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

    // Act
    component.refresh();

    // Assert
    expect(testId('denomination-load-error')?.textContent).toContain('denominationCatalog.errors.readForbidden');
    expect(testId('denomination-table-SYN')).toBeNull();
    expect(text()).not.toContain('SYN-B500');
    expect(component.hasLoaded).toBe(false);
  });

  it('registers only against a loaded catalog, and again after a successful retry', async () => {
    await create(['ALL_FUNCTIONS']);
    service.getDenominationCatalog.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    component.refresh();
    const register = (): HTMLButtonElement => testId('denomination-register') as HTMLButtonElement;

    expect(register().disabled).toBe(true);
    component.openRegistration();
    expect(dialog.open).not.toHaveBeenCalled();

    component.refresh();
    expect(register().disabled).toBe(false);
    component.openRegistration();
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });

  it('lets the dialog take a typed currency code when organization currencies cannot be read', async () => {
    service.getServicePaymentCurrencies.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    await create([
      'READ_BASE_TELLER_DENOMINATION_CATALOG',
      'CREATE_BASE_TELLER_DENOMINATION_CATALOG'
    ]);

    component.openRegistration('SYN');

    expect(dialog.open.mock.calls[0][1]).toEqual(
      expect.objectContaining({ data: { currencies: [], currencyCode: 'SYN', currencyLookupFailed: true } })
    );
  });
});
