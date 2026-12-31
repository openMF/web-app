/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialogRef } from '@angular/material/dialog';
import { of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ProductsService } from 'app/products/products.service';
import { MonthlyFeeChargeDialogComponent, feeChargeResult } from './monthly-fee-charge-dialog.component';

const template = {
  chargeAppliesToOptions: [
    { id: 1, value: 'Loan' },
    { id: 2, value: 'Savings' }
  ],
  savingsChargeTimeTypeOptions: [
    { id: 2, value: 'Specified due date' },
    { id: 7, value: 'Monthly Fee' }
  ],
  savingsChargeCalculationTypeOptions: [
    { id: 1, value: 'Flat' },
    { id: 2, value: '% Amount' }
  ],
  currencyOptions: [
    { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
    { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 }
  ]
};

describe('Monthly average balance fee creation dialog', () => {
  let dialog: MonthlyFeeChargeDialogComponent, products: any, ref: any, permissions: string[];
  const open = () => (dialog = TestBed.runInInjectionContext(() => new MonthlyFeeChargeDialogComponent()));
  const fill = (name = '  Monthly fee  ', amount = '10.50') => dialog.form.setValue({ name, amount });
  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    products = {
      getChargesTemplate: jest.fn(() => of(template)),
      createCharge: jest.fn(() => of({ resourceId: 77 }))
    };
    ref = { close: jest.fn(), disableClose: false };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ProductsService, useValue: products },
        { provide: MatDialogRef, useValue: ref },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    open();
  });
  it('fixes the native combination from the template and posts only the exact eligible charge', () => {
    expect(dialog.settings?.currency.code).toBe('MXN');
    fill();
    dialog.submit();
    expect(products.createCharge).toHaveBeenCalledWith({
      name: 'Monthly fee',
      currencyCode: 'MXN',
      amount: '10.50',
      chargeAppliesTo: 2,
      chargeTimeType: 2,
      chargeCalculationType: 1,
      active: true,
      penalty: false,
      locale: 'en'
    });
    expect(ref.close).toHaveBeenCalledWith({ status: 'created', chargeId: 77 });
  });
  it('validates required fields, native name length and positive amounts within currency precision', () => {
    dialog.submit();
    expect(dialog.form.controls.name.hasError('required')).toBe(true);
    expect(dialog.form.controls.amount.hasError('required')).toBe(true);
    for (const name of [
      '   ',
      'x'.repeat(101)
    ]) {
      fill(name);
      expect(dialog.form.controls.name.valid).toBe(false);
    }
    for (const amount of [
      '0',
      '0.00',
      '-1',
      '10.125',
      '1e3',
      '1,000',
      '12345678901234'
    ]) {
      fill('Fee', amount);
      expect(dialog.form.controls.amount.hasError('amount')).toBe(true);
    }
    for (const amount of [
      '10',
      '10.5',
      '10.500',
      '1234567890123.99'
    ]) {
      fill('Fee', amount);
      expect(dialog.form.controls.amount.valid).toBe(true);
    }
    fill('Fee', '10.125');
    dialog.submit();
    expect(products.createCharge).not.toHaveBeenCalled();
  });
  it('reports an unsupported template instead of substituting another charge type', () => {
    products.getChargesTemplate.mockReturnValue(of({ ...template, currencyOptions: [template.currencyOptions[0]] }));
    open();
    expect(dialog.unsupported).toBe(true);
    expect(dialog.settings).toBeNull();
    fill();
    dialog.submit();
    expect(products.createCharge).not.toHaveBeenCalled();
  });
  it('requires CREATE_CHARGE even if the dialog is reached', () => {
    permissions = [
      'UPDATE_SAVINGS_PRODUCT_POLICY',
      'READ_CHARGE'
    ];
    fill();
    dialog.submit();
    expect(products.createCharge).not.toHaveBeenCalled();
  });
  it('blocks duplicate submissions while creation is in progress', () => {
    const request = new Subject();
    products.createCharge.mockReturnValue(request);
    fill();
    dialog.submit();
    dialog.submit();
    dialog.cancel();
    expect(products.createCharge).toHaveBeenCalledTimes(1);
    expect(ref.disableClose).toBe(true);
    expect(ref.close).not.toHaveBeenCalled();
    request.next({ resourceId: 77 });
    request.complete();
    expect(ref.close).toHaveBeenCalledWith({ status: 'created', chargeId: 77 });
  });
  it('keeps the dialog and input open on duplicate names and native validation errors', () => {
    products.createCharge.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 403,
            error: {
              userMessageGlobalisationCode: 'error.msg.charge.duplicate.name',
              defaultUserMessage: 'Charge with name `Monthly fee` already exists'
            }
          })
      )
    );
    fill();
    dialog.submit();
    expect(dialog.error).toBe('SavingsEditor.FeeDuplicateName');
    expect(dialog.form.controls.name.hasError('duplicate')).toBe(true);
    expect(dialog.form.getRawValue()).toEqual({ name: '  Monthly fee  ', amount: '10.50' });
    expect(ref.close).not.toHaveBeenCalled();
    products.createCharge.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: {
              errors: [
                { parameterName: 'amount', defaultUserMessage: 'The parameter `amount` must be greater than 0.' }
              ]
            }
          })
      )
    );
    fill('Other fee');
    dialog.submit();
    expect(dialog.error).toBe('SavingsEditor.FeeCreationFailed');
    expect(dialog.details).toEqual(['amount: The parameter `amount` must be greater than 0.']);
    expect(dialog.uncertain).toBe(false);
  });
  it('never resubmits an uncertain creation and reports it when closed', () => {
    products.createCharge.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));
    fill();
    dialog.submit();
    expect(dialog.uncertain).toBe(true);
    expect(dialog.error).toBe('SavingsEditor.FeeCreationUnknown');
    expect(ref.disableClose).toBe(true);
    dialog.submit();
    expect(products.createCharge).toHaveBeenCalledTimes(1);
    dialog.cancel();
    expect(ref.close).toHaveBeenCalledWith({ status: 'uncertain', name: 'Monthly fee' });
  });
  it('treats an unreadable success response as an unknown outcome', () => {
    products.createCharge.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 200, statusText: 'OK', error: 'not json' }))
    );
    fill();
    dialog.submit();
    expect(dialog.uncertain).toBe(true);
    expect(dialog.error).toBe('SavingsEditor.FeeCreationUnknown');
    dialog.submit();
    expect(products.createCharge).toHaveBeenCalledTimes(1);
  });
  it('closes without a result when cancelled', () => {
    fill();
    dialog.cancel();
    expect(ref.close).toHaveBeenCalledWith(undefined);
    expect(products.createCharge).not.toHaveBeenCalled();
  });
  it('treats only an authoritative resource ID as a created charge', () => {
    expect(feeChargeResult({ resourceId: 77 }, 'Fee')).toEqual({ status: 'created', chargeId: 77 });
    // Maker-checker answers 200; its resource ID belongs to a rolled-back write.
    expect(feeChargeResult({ commandId: 9, resourceId: 77, rollbackTransaction: true }, 'Fee')).toEqual({
      status: 'pending',
      commandId: 9
    });
    expect(feeChargeResult({ commandId: 9 }, 'Fee')).toEqual({ status: 'pending', commandId: 9 });
    expect(feeChargeResult({ resourceId: '77' }, 'Fee')).toEqual({ status: 'uncertain', name: 'Fee' });
    expect(feeChargeResult(null, 'Fee')).toEqual({ status: 'uncertain', name: 'Fee' });
  });
});
