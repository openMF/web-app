/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { CashInventoryComponent } from './cash-inventory.component';
import { CashInventoryContext, CashInventoryRow, CashInventoryService } from './cash-inventory.service';

describe('CashInventoryComponent', () => {
  let fixture: ComponentFixture<CashInventoryComponent>;
  let component: CashInventoryComponent;
  let service: jest.Mocked<CashInventoryService>;
  let authenticationService: { getCredentials: jest.Mock };

  const context: CashInventoryContext = {
    custodians: [
      { key: 'TELLER:10', type: 'TELLER', resourceId: 10, code: 'ada', name: 'Ada Teller' },
      { key: 'VAULT:1', type: 'VAULT', resourceId: 1, code: '1', name: 'Safe/Vault - Head Office' }
    ],
    transactionTypes: [
      { code: 'CASH', name: 'Cash' },
      { code: 'CHECK', name: 'Check' }
    ],
    currencies: [
      { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 },
      { code: 'USD', name: 'US Dollar', decimalPlaces: 2 }
    ]
  };
  const rows: CashInventoryRow[] = [
    {
      custodianKey: 'TELLER:10',
      custodianType: 'TELLER',
      resourceId: 10,
      userId: 7,
      userCode: 'ada',
      name: 'Ada Teller',
      inventoryType: 'CASH',
      currencyCode: 'MXN',
      decimalPlaces: 2,
      initialBalance: 50000,
      accumulatedInflows: 20000,
      accumulatedOutflows: 15000,
      cutOffs: 10000,
      balance: 45000,
      lastCutOffAt: '2026-10-06T08:00:00Z',
      lastCutOffAmount: 10000,
      asOf: '2026-10-06T09:00:00Z'
    },
    {
      custodianKey: 'TELLER:10',
      custodianType: 'TELLER',
      resourceId: 10,
      userId: 7,
      userCode: 'ada',
      name: 'Ada Teller',
      inventoryType: 'CHECK',
      currencyCode: 'USD',
      decimalPlaces: 2,
      initialBalance: 100,
      accumulatedInflows: 50,
      accumulatedOutflows: 25,
      cutOffs: 10,
      balance: 115,
      lastCutOffAt: null,
      lastCutOffAmount: null,
      asOf: '2026-10-06T09:00:00Z'
    }
  ];

  beforeEach(async () => {
    environment.productionModeEnableRBAC = true;
    service = {
      getContext: jest.fn(() => of(context)),
      getInventory: jest.fn(() => of(rows))
    } as unknown as jest.Mocked<CashInventoryService>;
    authenticationService = {
      getCredentials: jest.fn(() => ({ permissions: ['READ_BASE_TELLER_CASH_INVENTORY'] }))
    };

    await TestBed.configureTestingModule({
      imports: [
        CashInventoryComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: CashInventoryService, useValue: service },
        { provide: AuthenticationService, useValue: authenticationService },
        provideNoopAnimations()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CashInventoryComponent);
    component = fixture.componentInstance;
  });

  it('loads context options and the unfiltered inventory', () => {
    fixture.detectChanges();
    fixture.detectChanges();

    expect(service.getContext).toHaveBeenCalledTimes(1);
    expect(service.getInventory).toHaveBeenCalledWith({
      custodianKey: null,
      transactionType: null,
      currencyCode: null,
      showLastCutOff: false
    });
    expect(fixture.nativeElement.textContent).toContain('Ada Teller');
    expect(component.context?.currencies).toEqual(context.currencies);
    expect(component.context?.transactionTypes).toEqual(context.transactionTypes);
  });

  it('uses null for All and sends selected context values', () => {
    fixture.detectChanges();
    component.filterForm.setValue({
      custodianKey: 'VAULT:1',
      transactionType: 'CHECK',
      currencyCode: 'USD',
      showLastCutOff: true
    });
    component.applyFilters();

    expect(service.getInventory).toHaveBeenLastCalledWith({
      custodianKey: 'VAULT:1',
      transactionType: 'CHECK',
      currencyCode: 'USD',
      showLastCutOff: true
    });
    component.filterForm.reset({
      custodianKey: null,
      transactionType: null,
      currencyCode: null,
      showLastCutOff: false
    });
    component.applyFilters();
    expect(service.getInventory).toHaveBeenLastCalledWith({
      custodianKey: null,
      transactionType: null,
      currencyCode: null,
      showLastCutOff: false
    });
  });

  it('renders separate cash and check rows, currencies, all movements, backend balance, and as-of time', () => {
    fixture.detectChanges();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent.replace(/\s+/g, ' ');

    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).toHaveLength(2);
    expect(text).toContain('cashInventory.types.CASH');
    expect(text).toContain('cashInventory.types.CHECK');
    expect(text).toContain('MXN');
    expect(text).toContain('USD');
    expect(text).toContain('50,000.00');
    expect(text).toContain('20,000.00');
    expect(text).toContain('15,000.00');
    expect(text).toContain('10,000.00');
    expect(text).toContain('45,000.00');
    expect(text).toContain('cashInventory.lastUpdated');
  });

  /** The visible text of each cell, one array per data row. */
  const cellTexts = (): string[][] =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row:not(.mat-mdc-no-data-row)')).map(
      (row) =>
        Array.from<HTMLElement>(row.querySelectorAll('td.mat-mdc-cell')).map((cell) =>
          cell.textContent.replace(/\s+/g, ' ').trim()
        )
    );

  it('shows the currency code only in the Currency column, not beside each amount', () => {
    fixture.detectChanges();
    fixture.detectChanges();

    expect(cellTexts()).toEqual([
      [
        'ada',
        'Ada Teller',
        'cashInventory.types.CASH',
        'MXN',
        '50,000.00',
        '20,000.00',
        '15,000.00',
        '10,000.00',
        '45,000.00'
      ],
      [
        'ada',
        'Ada Teller',
        'cashInventory.types.CHECK',
        'USD',
        '100.00',
        '50.00',
        '25.00',
        '10.00',
        '115.00'
      ]
    ]);
    expect(fixture.nativeElement.querySelector('.balance-cell strong').textContent.trim()).toBe('45,000.00');
  });

  it('shows the last cut-off amount without a currency code', () => {
    component.filterForm.controls.showLastCutOff.setValue(true);
    fixture.detectChanges();
    fixture.detectChanges();
    const cutOff: HTMLElement = fixture.nativeElement.querySelector('.balance-cell small');

    expect(cutOff.textContent.replace(/\s+/g, ' ')).toMatch(/· 10,000\.00 $/);
    expect(cutOff.textContent).not.toContain('MXN');
  });

  it('formats zero, negative, large and string amounts at each currency precision', () => {
    service.getInventory.mockReturnValue(
      of([
        {
          ...rows[0],
          initialBalance: 0,
          accumulatedInflows: -1500.5,
          accumulatedOutflows: 1234567890.12,
          cutOffs: '8000.00',
          balance: -1234567890.5
        },
        {
          ...rows[1],
          inventoryType: 'CASH',
          currencyCode: 'JPY',
          decimalPlaces: 0,
          initialBalance: 10000,
          accumulatedInflows: 0,
          accumulatedOutflows: -250,
          cutOffs: '1500',
          balance: 9750
        },
        {
          ...rows[1],
          inventoryType: 'CASH',
          currencyCode: 'BHD',
          decimalPlaces: 3,
          initialBalance: 1.5,
          accumulatedInflows: 0,
          accumulatedOutflows: -0.125,
          cutOffs: '2.000',
          balance: 1.375
        }
      ])
    );
    fixture.detectChanges();
    fixture.detectChanges();

    expect(cellTexts().map((cells) => cells.slice(3))).toEqual([
      [
        'MXN',
        '0.00',
        '-1,500.50',
        '1,234,567,890.12',
        '8,000.00',
        '-1,234,567,890.50'
      ],
      [
        'JPY',
        '10,000',
        '0',
        '-250',
        '1,500',
        '9,750'
      ],
      [
        'BHD',
        '1.500',
        '0.000',
        '-0.125',
        '2.000',
        '1.375'
      ]
    ]);
  });

  it('labels the user filter and column as User in English and Spanish', () => {
    const catalog = (code: string) =>
      JSON.parse(readFileSync(join(__dirname, `../../../../assets/translations/${code}.json`), 'utf8')).cashInventory;
    const english = catalog('en-US');
    const spanish = catalog('es-MX');

    expect(english.filters.custodian).toBe('User');
    expect(english.columns.user).toBe('User');
    expect(spanish.filters.custodian).toBe('Usuario');
    expect(spanish.columns.user).toBe('Usuario');
    expect(catalog('es-CL').columns.user).toBe('Usuario');
    // The keys keep their custodian names; only the visible text changes.
    const values = (node: unknown): string[] =>
      typeof node === 'string' ? [node] : Object.values(node as object).flatMap(values);
    expect(
      values([
        english,
        spanish
      ]).filter((text) => /custodian|custodio\b/i.test(text))
    ).toEqual([]);
  });

  it('keeps the loading state separate from the empty state', () => {
    const pending = new Subject<CashInventoryRow[]>();
    service.getInventory.mockReturnValue(pending);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.states.loadingInventory');
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.states.empty');

    pending.next([]);
    pending.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.states.empty');
  });

  it('keeps the table headings and explains the inventory scope when the API returns an empty array', () => {
    service.getInventory.mockReturnValue(of([]));
    fixture.detectChanges();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const text = element.textContent.replace(/\s+/g, ' ');

    expect(element.querySelectorAll('th.mat-mdc-header-cell')).toHaveLength(component.displayedColumns.length);
    expect(text).toContain('cashInventory.columns.user');
    expect(text).toContain('cashInventory.columns.balance');
    expect(element.querySelector('td.empty-cell')?.getAttribute('colspan')).toBe(
      String(component.displayedColumns.length)
    );
    expect(text).toContain('cashInventory.states.empty');
    expect(text).toContain('cashInventory.states.emptyScope');
    expect(text).not.toContain('cashInventory.states.emptyFiltered');
    expect(text).not.toContain('cashInventory.lastUpdated');
  });

  it('suggests widening the filters only when the applied request narrowed the result', () => {
    service.getInventory.mockReturnValue(of([]));
    fixture.detectChanges();
    component.filterForm.setValue({
      custodianKey: 'TELLER:10',
      transactionType: 'CASH',
      currencyCode: 'MXN',
      showLastCutOff: true
    });
    component.applyFilters();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.states.emptyFiltered');

    component.filterForm.setValue({
      custodianKey: null,
      transactionType: null,
      currencyCode: null,
      showLastCutOff: true
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.states.emptyFiltered');

    component.applyFilters();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.states.emptyFiltered');
    expect(fixture.nativeElement.textContent).toContain('cashInventory.states.emptyScope');
  });

  it('disables filters while context is loading', () => {
    const pending = new Subject<CashInventoryContext>();
    service.getContext.mockReturnValue(pending);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(component.filterForm.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('cashInventory.states.loadingFilters');
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.states.empty');

    pending.next(context);
    pending.complete();
    fixture.detectChanges();
    expect(component.filterForm.enabled).toBe(true);
  });

  it('shows backend last-cutoff metadata only when requested', () => {
    fixture.detectChanges();
    component.filterForm.controls.showLastCutOff.setValue(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('cashInventory.lastCutOff');
    expect(fixture.nativeElement.textContent).toContain('10,000.00');
  });

  it('shows a cut-off time without an amount separator when the API sends no cut-off amount', () => {
    service.getInventory.mockReturnValue(
      of([
        { ...rows[0], lastCutOffAmount: null },
        { ...rows[1], lastCutOffAt: null, lastCutOffAmount: 0 }
      ])
    );
    component.filterForm.controls.showLastCutOff.setValue(true);
    fixture.detectChanges();
    fixture.detectChanges();
    const cutOffs: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.balance-cell small'));

    expect(cutOffs).toHaveLength(1);
    expect(cutOffs[0].textContent).toContain('cashInventory.lastCutOff');
    expect(cutOffs[0].textContent).not.toContain('·');
    expect(fixture.nativeElement.textContent).toContain('45,000.00');
  });

  it('shows an inventory error and retries with the selected filters', () => {
    service.getInventory.mockReturnValueOnce(throwError(() => new Error('server details'))).mockReturnValue(of(rows));
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.errors.inventory');
    expect(fixture.nativeElement.textContent).not.toContain('server details');

    component.retryInventory();
    fixture.detectChanges();
    expect(service.getInventory).toHaveBeenCalledTimes(2);
    expect(component.rows).toEqual(rows);
  });

  it('shows a context error and retries context loading', () => {
    service.getContext.mockReturnValueOnce(throwError(() => new Error('failure'))).mockReturnValue(of(context));
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.errors.context');

    component.loadContext();
    expect(service.getContext).toHaveBeenCalledTimes(2);
    expect(service.getInventory).toHaveBeenCalledTimes(1);
  });

  it('handles backend 403 separately from an empty result', () => {
    service.getInventory.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 403, error: { developerMessage: 'sensitive' } }))
    );
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.errors.forbidden');
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.states.empty');
    expect(fixture.nativeElement.textContent).not.toContain('sensitive');
  });

  /** HTTP 403 bodies as Fineract sends them: an envelope code and the specific code in errors[0]. */
  const forbidden = (envelopeCode: string, code: string) =>
    new HttpErrorResponse({
      status: 403,
      error: {
        userMessageGlobalisationCode: envelopeCode,
        errors: [{ userMessageGlobalisationCode: code, defaultUserMessage: 'server details' }]
      }
    });

  it.each([
    [
      'custodian.forbidden',
      'cashInventory.errors.custodianUnavailable'
    ],
    [
      'currency.unsupported',
      'cashInventory.errors.currencyUnsupported'
    ],
    [
      'transaction.type.invalid',
      'cashInventory.errors.transactionTypeInvalid'
    ],
    [
      'show.last.cutoff.invalid',
      'cashInventory.errors.invalidFilters'
    ]
  ])('reports the rejected %s filter instead of a permission failure', (code, expectedKey) => {
    service.getInventory.mockReturnValue(
      throwError(() =>
        forbidden('validation.msg.domain.rule.violation', `error.msg.base.teller.cash.inventory.${code}`)
      )
    );
    fixture.detectChanges();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;

    expect(component.inventoryError).toBe(expectedKey);
    expect(text).toContain(expectedKey);
    expect(text).not.toContain('cashInventory.errors.forbidden');
    expect(text).not.toContain('cashInventory.retry');
    expect(text).not.toContain('cashInventory.states.empty');
    expect(text).not.toContain('server details');
  });

  it('reports a missing permission only for the Fineract authorization code', () => {
    service.getInventory.mockReturnValue(
      throwError(() => forbidden('error.msg.not.authorized', 'error.msg.not.authorized'))
    );
    fixture.detectChanges();
    fixture.detectChanges();

    expect(component.inventoryError).toBe('cashInventory.errors.forbidden');
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.retry');
  });

  it('reports an expired session without offering a retry', () => {
    service.getInventory.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    fixture.detectChanges();
    fixture.detectChanges();

    expect(component.inventoryError).toBe('errors.error.auth.sessionExpired.message');
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.retry');
  });

  it('reports a context permission failure without offering a retry', () => {
    service.getContext.mockReturnValue(
      throwError(() => forbidden('error.msg.not.authorized', 'error.msg.not.authorized'))
    );
    fixture.detectChanges();
    fixture.detectChanges();

    expect(component.contextError).toBe('cashInventory.errors.forbidden');
    expect(fixture.nativeElement.textContent).not.toContain('cashInventory.retry');
    expect(service.getInventory).not.toHaveBeenCalled();
  });

  it('does not load backend data without the required permission', () => {
    authenticationService.getCredentials.mockReturnValue({ permissions: ['READ_TELLER'] });
    fixture.detectChanges();

    expect(service.getContext).not.toHaveBeenCalled();
    expect(service.getInventory).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('cashInventory.errors.forbidden');
  });
});
