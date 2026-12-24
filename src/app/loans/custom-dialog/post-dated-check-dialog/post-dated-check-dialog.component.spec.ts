/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { PostDatedCheck } from 'app/loans/models/post-dated-check.model';
import { PostDatedCheckDialogComponent, PostDatedCheckDialogMode } from './post-dated-check-dialog.component';

describe('PostDatedCheckDialogComponent', () => {
  const check: PostDatedCheck = {
    id: 4,
    installmentId: 2,
    name: 'First National Bank',
    accountNo: 4455667788,
    checkNo: 100202,
    amount: 535.58,
    installmentDate: [
      2027,
      2,
      22
    ]
  };
  let dialogRef: { close: jest.Mock };

  function createComponent(mode: PostDatedCheckDialogMode): PostDatedCheckDialogComponent {
    dialogRef = { close: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { mode, check } }
      ]
    });
    return TestBed.runInInjectionContext(() => new PostDatedCheckDialogComponent());
  }

  it('starts from the check being edited', () => {
    const component = createComponent('edit');

    expect(component.checkForm.value).toEqual({
      name: 'First National Bank',
      accountNo: '4455667788',
      amount: 535.58
    });
    expect(component.checkForm.contains('checkNo')).toBe(false);
  });

  it('closes with the changed fields as numbers', () => {
    const component = createComponent('edit');
    component.checkForm.patchValue({ name: '  Main Branch ', accountNo: '123', amount: '540' });

    component.submit();

    expect(dialogRef.close).toHaveBeenCalledWith({ name: 'Main Branch', accountNo: 123, amount: 540 });
  });

  it.each([
    [
      'name',
      ''
    ],
    [
      'accountNo',
      '12a'
    ],
    [
      'accountNo',
      '0'
    ],
    [
      'amount',
      0
    ],
    [
      'amount',
      ''
    ]
  ])('does not close while %s is %p', (field, value) => {
    const component = createComponent('edit');
    component.checkForm.patchValue({ [field]: value });

    component.submit();

    expect(component.checkForm.invalid).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('accepts an amount below one cent, which Fineract allows', () => {
    const component = createComponent('edit');
    component.checkForm.patchValue({ amount: '0.005' });

    expect(component.checkForm.valid).toBe(true);
  });

  it('rejects a bank name made of spaces only', () => {
    const component = createComponent('edit');
    component.checkForm.patchValue({ name: '   ' });

    component.submit();

    expect(component.checkForm.get('name')?.hasError('required')).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('asks for a new check number when bouncing', () => {
    const component = createComponent('bounce');

    expect(component.isBounce).toBe(true);
    expect(component.checkForm.get('checkNo')?.value).toBe('');
    expect(component.checkForm.invalid).toBe(true);
  });

  it('rejects the bounced check number as its own replacement', () => {
    const component = createComponent('bounce');
    component.checkForm.patchValue({ checkNo: '100202' });

    expect(component.checkForm.get('checkNo')?.hasError('sameCheckNo')).toBe(true);
  });

  it('closes with the replacement check for the same installment', () => {
    const component = createComponent('bounce');
    component.checkForm.patchValue({ checkNo: '100301', name: 'City Savings Bank', accountNo: '9988776655' });

    component.submit();

    expect(dialogRef.close).toHaveBeenCalledWith({
      installmentId: 2,
      checkNo: 100301,
      name: 'City Savings Bank',
      accountNo: 9988776655,
      amount: 535.58
    });
  });
});
