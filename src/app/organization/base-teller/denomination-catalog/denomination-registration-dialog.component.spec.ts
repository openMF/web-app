/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { BaseTellerService, DenominationCatalogEntry } from '../base-teller.service';
import {
  DenominationRegistrationDialogComponent,
  DenominationRegistrationDialogData
} from './denomination-registration-dialog.component';

const CURRENCIES = [
  { code: 'SYN', name: 'Synthetic Peso', decimalPlaces: 2 },
  { code: 'SYZ', name: 'Synthetic Yen', decimalPlaces: 0 }
];
const REGISTERED: DenominationCatalogEntry = {
  id: 41,
  identifier: 'SYN-B100',
  currencyCode: 'SYN',
  value: 100.5,
  denominationType: 'BANKNOTE',
  active: true
};

function validationError(parameterName: string, code: string, args?: Array<{ value: unknown }>) {
  return new HttpErrorResponse({
    status: 400,
    error: {
      errors: [
        {
          parameterName,
          userMessageGlobalisationCode: `validation.msg.baseTeller.denominationCatalog.${code}`,
          defaultUserMessage: 'Backend message',
          args
        }
      ]
    }
  });
}

describe('DenominationRegistrationDialogComponent', () => {
  let component: DenominationRegistrationDialogComponent;
  let service: { registerDenomination: jest.Mock };
  let dialogRef: { close: jest.Mock; disableClose: boolean };

  function create(data: DenominationRegistrationDialogData = { currencies: CURRENCIES, currencyCode: 'SYN' }): void {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: data });
    const fixture = TestBed.createComponent(DenominationRegistrationDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function fill(value = '100.50'): void {
    component.form.patchValue({ identifier: ' syn-b100 ', value, denominationType: 'BANKNOTE' });
  }

  beforeEach(async () => {
    dialogRef = { close: jest.fn(), disableClose: false };
    service = { registerDenomination: jest.fn(() => of(REGISTERED)) };
    await TestBed.configureTestingModule({
      imports: [
        DenominationRegistrationDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: BaseTellerService, useValue: service },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { currencies: CURRENCIES } },
        provideAnimationsAsync()
      ]
    }).compileComponents();
  });

  it('preselects the requested enabled currency and defaults to active', () => {
    create();

    expect(component.form.controls.currencyCode.value).toBe('SYN');
    expect(component.form.controls.active.value).toBe(true);
  });

  it('does not preselect a currency that is not enabled', () => {
    create({ currencies: CURRENCIES, currencyCode: 'XXX' });

    expect(component.form.controls.currencyCode.value).toBeNull();
  });

  it.each([
    [
      'SYN',
      '100.505',
      'decimal'
    ],
    [
      'SYN',
      '1e2',
      'decimal'
    ],
    [
      'SYN',
      '-5',
      'decimal'
    ],
    [
      'SYN',
      '0.00',
      'positive'
    ],
    [
      'SYZ',
      '1.5',
      'decimal'
    ],
    [
      'SYN',
      '12345678901234',
      'decimal'
    ],
    [
      'SYN',
      '   ',
      'required'
    ]
  ])('rejects %s value %s with %s without calling the backend', (currencyCode, value, error) => {
    create({ currencies: CURRENCIES, currencyCode });
    fill(value);

    component.register();

    expect(component.form.controls.value.hasError(error)).toBe(true);
    expect(component.formMessage).toBe('denominationCatalog.errors.validation');
    expect(service.registerDenomination).not.toHaveBeenCalled();
  });

  it('accepts a typed ISO code when the currency list could not be read and lets the plugin check it', () => {
    service.registerDenomination.mockReturnValue(
      throwError(() => validationError('currencyCode', 'currencyCode.not.enabled'))
    );
    create({ currencies: [], currencyCode: 'SYN', currencyLookupFailed: true });
    expect(component.manualCurrency).toBe(true);
    expect(component.form.controls.currencyCode.value).toBe('SYN');

    component.form.controls.currencyCode.setValue('us');
    fill('100.505');
    component.register();
    expect(component.form.controls.currencyCode.hasError('pattern')).toBe(true);
    expect(service.registerDenomination).not.toHaveBeenCalled();

    component.form.controls.currencyCode.setValue('xts');
    component.register();
    expect(service.registerDenomination).toHaveBeenCalledWith(
      expect.objectContaining({ currencyCode: 'XTS', value: '100.505' })
    );
    expect(component.serverError('currencyCode')?.key).toBe('denominationCatalog.errors.currencyNotEnabled');
  });

  it('keeps the fields locked while the request is pending and keeps server errors once it fails', () => {
    const pending = new Subject<DenominationCatalogEntry>();
    service.registerDenomination.mockReturnValue(pending);
    create();
    fill();

    component.register();
    expect(component.form.disabled).toBe(true);

    pending.error(validationError('value', 'value.duplicate'));
    expect(component.form.enabled).toBe(true);
    expect(component.form.controls.value.hasError('server')).toBe(true);
    expect(component.serverError('value')?.key).toBe('denominationCatalog.errors.duplicateValue');
  });

  it('re-validates the value against the precision of a newly selected currency', () => {
    create();
    fill('100.50');
    expect(component.form.controls.value.valid).toBe(true);

    component.form.controls.currencyCode.setValue('SYZ');

    expect(component.form.controls.value.getError('decimal')).toEqual({ places: 0 });
  });

  it('rejects identifiers that the plugin would refuse', () => {
    create();
    fill();
    component.form.controls.identifier.setValue('-B100');
    expect(component.form.controls.identifier.hasError('pattern')).toBe(true);
    component.form.controls.identifier.setValue('B 100');
    expect(component.form.controls.identifier.hasError('pattern')).toBe(true);
    component.form.controls.identifier.setValue('a'.repeat(101));
    expect(component.form.controls.identifier.hasError('maxlength')).toBe(true);
  });

  it('sends the exact decimal text and the upper-case identifier, then returns the confirmed row', () => {
    create();
    fill('100.50');

    component.register();

    expect(service.registerDenomination).toHaveBeenCalledWith({
      identifier: 'SYN-B100',
      currencyCode: 'SYN',
      value: '100.50',
      denominationType: 'BANKNOTE',
      active: true
    });
    expect(dialogRef.close).toHaveBeenCalledWith({ registration: REGISTERED });
  });

  it('shows duplicate value and identifier errors on their fields from the structured backend codes', () => {
    create();
    fill();
    service.registerDenomination.mockReturnValueOnce(
      throwError(() => validationError('value', 'value.duplicate', [{ value: 7 }]))
    );

    component.register();

    expect(component.form.controls.value.hasError('server')).toBe(true);
    expect(component.serverError('value')?.key).toBe('denominationCatalog.errors.duplicateValue');
    expect(component.formMessage).toBe('denominationCatalog.errors.validation');
    expect(dialogRef.close).not.toHaveBeenCalled();

    service.registerDenomination.mockReturnValueOnce(
      throwError(() => validationError('identifier', 'identifier.duplicate'))
    );
    component.register();

    expect(component.form.controls.value.hasError('server')).toBe(false);
    expect(component.serverError('identifier')?.key).toBe('denominationCatalog.errors.duplicateIdentifier');
  });

  it('passes the backend precision to the message and falls back to the backend text for unknown codes', () => {
    create();
    fill();
    service.registerDenomination.mockReturnValueOnce(
      throwError(() => validationError('value', 'value.precision.invalid', [{ value: 2 }]))
    );
    component.register();
    expect(component.serverError('value')).toEqual({
      key: 'denominationCatalog.errors.decimal',
      params: { places: 2 }
    });

    service.registerDenomination.mockReturnValueOnce(throwError(() => validationError('request', 'request.invalid')));
    component.register();
    expect(component.formMessage).toBe('Backend message');
  });

  it('reports a missing create permission without closing', () => {
    create();
    fill();
    service.registerDenomination.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));

    component.register();

    expect(component.formMessage).toBe('denominationCatalog.errors.registerForbidden');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('blocks resubmission after an unknown outcome and asks the caller to refresh', () => {
    create();
    fill();
    service.registerDenomination.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 504 })));

    component.register();
    component.register();

    expect(service.registerDenomination).toHaveBeenCalledTimes(1);
    expect(component.isUncertain).toBe(true);
    expect(dialogRef.disableClose).toBe(true);
    component.refreshCatalog();
    expect(dialogRef.close).toHaveBeenCalledWith({ uncertain: true });
  });

  it('treats a success without an id as an unknown outcome', () => {
    create();
    fill();
    service.registerDenomination.mockReturnValueOnce(of({} as DenominationCatalogEntry));

    component.register();

    expect(component.isUncertain).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
