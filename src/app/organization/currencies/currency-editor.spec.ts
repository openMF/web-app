/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../organization.service';
import { CurrencyEditor, CurrenciesData, catalogOf } from './currency-editor';
import { OrganizationCurrency, buildUsageIndex } from './currency-presentation';
import { CurrencyUsageService, CurrencyUsageSnapshot } from './currency-usage.service';
import {
  RemoveCurrencyDialogComponent,
  RemoveCurrencyDialogData
} from './remove-currency-dialog/remove-currency-dialog.component';

// Permissions only count when role based access is on.
jest.mock('../../../environments/environment', () => {
  const actual = jest.requireActual('../../../environments/environment');
  return { ...actual, environment: { ...actual.environment, productionModeEnableRBAC: true } };
});

describe('CurrencyEditor', () => {
  let editor: CurrencyEditor;
  let organizationService: { updateCurrencies: jest.Mock };
  let usageService: { load: jest.Mock };
  let dialog: { open: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  let alertService: { alert: jest.Mock };
  let data: CurrenciesData;

  const usd: OrganizationCurrency = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' };
  const eur: OrganizationCurrency = { code: 'EUR', name: 'Euro', decimalPlaces: 2, displaySymbol: '€' };
  const kes: OrganizationCurrency = { code: 'KES', name: 'Kenyan Shilling', decimalPlaces: 2 };

  const snapshot: CurrencyUsageSnapshot = {
    index: buildUsageIndex([{ kind: 'SAVINGS', records: [{ id: 1, name: 'Wallet', currency: { code: 'USD' } }] }]),
    failedKinds: []
  };

  function createEditor(permissions: string[] = ['ALL_FUNCTIONS']): CurrencyEditor {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        CurrencyEditor,
        { provide: OrganizationService, useValue: organizationService },
        { provide: CurrencyUsageService, useValue: usageService },
        { provide: MatDialog, useValue: dialog },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AlertService, useValue: alertService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    const created = TestBed.inject(CurrencyEditor);
    created.attach(data);
    return created;
  }

  beforeEach(() => {
    organizationService = { updateCurrencies: jest.fn().mockReturnValue(of({})) };
    usageService = { load: jest.fn().mockReturnValue(of(snapshot)) };
    dialog = { open: jest.fn() };
    pendingApproval = { handle: jest.fn().mockReturnValue(false) };
    alertService = { alert: jest.fn() };
    data = {
      selectedCurrencyOptions: [usd],
      currencyOptions: [
        usd,
        eur,
        kes
      ]
    };
    editor = createEditor();
  });

  it('takes the currencies of the route', () => {
    expect(editor.selected()).toEqual([usd]);
    expect(editor.catalog().length).toBe(3);
    expect(editor.isSelected('USD')).toBe(true);
    expect(editor.isSelected('EUR')).toBe(false);
  });

  it("adds the organization's currencies to the catalog, which the server leaves them out of", () => {
    expect(
      catalogOf({
        selectedCurrencyOptions: [
          usd,
          kes
        ],
        currencyOptions: [
          eur,
          usd
        ]
      }).map((currency) => currency.code)
    ).toEqual([
      'EUR',
      'USD',
      'KES'
    ]);
  });

  it('reads what uses each currency', () => {
    editor.loadUsage();
    expect(editor.usageLoading()).toBe(false);
    expect(editor.usageOf('USD').total).toBe(1);
    expect(editor.usageOf('EUR').total).toBe(0);
  });

  it('adds a currency in the shared list and offers to undo it', () => {
    const shared = data.selectedCurrencyOptions;
    const onAdded = jest.fn();

    editor.add(eur, onAdded);

    expect(organizationService.updateCurrencies).toHaveBeenCalledWith([
      'USD',
      'EUR'
    ]);
    expect(data.selectedCurrencyOptions).toBe(shared);
    expect(shared).toEqual([
      usd,
      eur
    ]);
    expect(editor.selected()).toEqual([
      usd,
      eur
    ]);
    expect(editor.lastChange()).toEqual({ type: 'ADDED', currency: eur, previousCodes: ['USD'] });
    expect(onAdded).toHaveBeenCalled();
  });

  it('sends one change at a time', () => {
    const response$ = new Subject<unknown>();
    organizationService.updateCurrencies.mockReturnValue(response$);

    editor.add(eur);
    editor.add(kes);

    expect(organizationService.updateCurrencies).toHaveBeenCalledTimes(1);
    expect(editor.submitting()).toBe(true);
    response$.next({});
    response$.complete();
    expect(editor.submitting()).toBe(false);
  });

  it('tells the user when a currency is already in the list', () => {
    editor.add(usd);
    expect(organizationService.updateCurrencies).not.toHaveBeenCalled();
    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });

  it('leaves the list as it was when the change waits for a checker', () => {
    pendingApproval.handle.mockReturnValue(true);
    const onAdded = jest.fn();

    editor.add(eur, onAdded);

    expect(editor.selected()).toEqual([usd]);
    expect(data.selectedCurrencyOptions).toEqual([usd]);
    expect(editor.lastChange()).toBeNull();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('leaves the list as it was when saving fails', () => {
    organizationService.updateCurrencies.mockReturnValue(throwError(() => new Error('failed')));

    editor.add(eur);

    expect(editor.selected()).toEqual([usd]);
    expect(editor.submitting()).toBe(false);
  });

  it('shows the dialog with what uses the currency before removing it', () => {
    editor.loadUsage();
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });

    editor.remove(usd);

    expect(dialog.open).toHaveBeenCalledWith(
      RemoveCurrencyDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({ currency: usd, symbol: '$' })
      })
    );
    const shown: RemoveCurrencyDialogData = dialog.open.mock.calls[0][1].data;
    expect(shown.usage().total).toBe(1);
    expect(shown.failedKinds()).toEqual([]);
    expect(shown.loading()).toBe(false);
    expect(organizationService.updateCurrencies).toHaveBeenCalledWith([]);
    expect(editor.selected()).toEqual([]);
    expect(editor.lastChange()?.type).toBe('REMOVED');
  });

  it('fills in the dialog when the usage arrives after it opened', () => {
    const usage$ = new Subject<CurrencyUsageSnapshot>();
    usageService.load.mockReturnValue(usage$);
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });
    editor.loadUsage();
    editor.remove(usd);
    const shown: RemoveCurrencyDialogData = dialog.open.mock.calls[0][1].data;
    expect(shown.loading()).toBe(true);

    usage$.next(snapshot);

    expect(shown.loading()).toBe(false);
    expect(shown.usage().total).toBe(1);
  });

  it('does not take a currency for unused while some lists are missing', () => {
    usageService.load.mockReturnValue(of({ ...snapshot, failedKinds: ['CHARGE'] }));
    expect(editor.usageComplete()).toBe(false);
    editor.loadUsage();
    expect(editor.usageComplete()).toBe(false);
    expect(editor.isUsageUnknown(0)).toBe(true);
    expect(editor.isUsageUnknown(1)).toBe(false);

    usageService.load.mockReturnValue(of(snapshot));
    editor.loadUsage();
    expect(editor.usageComplete()).toBe(true);
    expect(editor.isUsageUnknown(0)).toBe(false);
  });

  it('names currencies in the new language after a change of language', () => {
    const name = computed(() => editor.nameOf(usd));
    TestBed.inject(TranslateService).use('en-US');
    expect(name()).toBe('US Dollar');
    TestBed.inject(TranslateService).use('de-DE');
    expect(name()).toBe('US-Dollar');
  });

  it('keeps the currency when the dialog is dismissed', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    editor.remove(usd);

    expect(organizationService.updateCurrencies).not.toHaveBeenCalled();
    expect(editor.selected()).toEqual([usd]);
  });

  it('does not ask to remove a currency the organization does not have', () => {
    editor.remove(eur);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('undoes the last change by sending the earlier list', () => {
    editor.add(eur);
    organizationService.updateCurrencies.mockClear();

    editor.undo();

    expect(organizationService.updateCurrencies).toHaveBeenCalledWith(['USD']);
    expect(editor.selected()).toEqual([usd]);
    expect(editor.lastChange()).toBeNull();
  });

  it('puts a removed currency back where it was', () => {
    data.selectedCurrencyOptions.push(eur);
    editor.attach(data);
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });
    editor.remove(usd);

    editor.undo();

    expect(editor.selected()).toEqual([
      usd,
      eur
    ]);
  });

  it('puts back a removed currency that the server left out of the options', () => {
    data = { selectedCurrencyOptions: [usd], currencyOptions: [eur] };
    editor.attach(data);
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });
    editor.remove(usd);

    editor.undo();
    expect(editor.selected()).toEqual([usd]);

    editor.add(eur);
    expect(organizationService.updateCurrencies).toHaveBeenLastCalledWith([
      'USD',
      'EUR'
    ]);
  });

  it('keeps a removed currency in the catalog of the next page, which gets the same route data', () => {
    data = { selectedCurrencyOptions: [usd], currencyOptions: [eur] };
    editor.attach(data);
    dialog.open.mockReturnValue({ afterClosed: () => of({ remove: true }) });
    editor.remove(usd);

    const nextPage = TestBed.runInInjectionContext(() => new CurrencyEditor());
    nextPage.attach(data);
    expect(nextPage.selected()).toEqual([]);
    expect(nextPage.catalog()).toEqual([
      eur,
      usd
    ]);

    nextPage.add(usd);
    expect(organizationService.updateCurrencies).toHaveBeenLastCalledWith(['USD']);
    expect(nextPage.selected()).toEqual([usd]);
  });

  it('stops offering the undo once dismissed', () => {
    editor.add(eur);
    editor.dismissChange();
    expect(editor.lastChange()).toBeNull();
    editor.undo();
    expect(organizationService.updateCurrencies).toHaveBeenCalledTimes(1);
  });

  it('changes nothing for a user without the permission', () => {
    TestBed.resetTestingModule();
    const readOnly = createEditor(['READ_CURRENCY']);

    readOnly.add(eur);
    readOnly.remove(usd);

    expect(readOnly.canEdit).toBe(false);
    expect(organizationService.updateCurrencies).not.toHaveBeenCalled();
    expect(dialog.open).not.toHaveBeenCalled();
  });
});
