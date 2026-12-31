/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { lienLimitToClear, overdraftWithinLienLimitValidator, syncLienControls } from './lien-limit.validator';

describe('lien-limit.validator', () => {
  function createForm(options?: {
    lienAllowed?: boolean;
    maxAllowedLienLimit?: unknown;
    overdraftLimit?: unknown;
    includeLienLimitControl?: boolean;
  }): UntypedFormGroup {
    const group = new UntypedFormGroup({
      lienAllowed: new UntypedFormControl(options?.lienAllowed ?? false),
      overdraftLimit: new UntypedFormControl(options?.overdraftLimit ?? '', [overdraftWithinLienLimitValidator])
    });
    if (options?.includeLienLimitControl ?? true) {
      group.addControl('maxAllowedLienLimit', new UntypedFormControl(options?.maxAllowedLienLimit ?? ''));
    }
    return group;
  }

  describe('overdraftWithinLienLimitValidator', () => {
    it('returns null when control has no parent form or liens are disabled', () => {
      const standalone = new UntypedFormControl(0);
      expect(overdraftWithinLienLimitValidator(standalone)).toBeNull();

      const form = createForm({ lienAllowed: false, overdraftLimit: '', maxAllowedLienLimit: 100 });
      form.get('overdraftLimit')?.updateValueAndValidity();
      expect(form.get('overdraftLimit')?.errors).toBeNull();
    });

    it.each([
      '',
      '   ',
      null,
      undefined,
      0,
      '0',
      -50,
      'abc',
      Infinity
    ])(
      'returns lienNeedsOverdraftLimit for invalid or non-positive overdraftLimit %p when liens are enabled',
      (value) => {
        const form = createForm({ lienAllowed: true, overdraftLimit: value, maxAllowedLienLimit: 500 });
        const control = form.get('overdraftLimit')!;
        control.updateValueAndValidity();

        expect(control.errors).toEqual({ lienNeedsOverdraftLimit: true });
      }
    );

    it('rejects positive overdraftLimit when maxAllowedLienLimit is 0 or lower than overdraftLimit', () => {
      const form = createForm({ lienAllowed: true, overdraftLimit: 500, maxAllowedLienLimit: 0 });
      const control = form.get('overdraftLimit')!;
      control.updateValueAndValidity();
      expect(control.errors).toEqual({ aboveLienLimit: true });

      form.get('maxAllowedLienLimit')?.setValue('0');
      control.updateValueAndValidity();
      expect(control.errors).toEqual({ aboveLienLimit: true });

      form.get('maxAllowedLienLimit')?.setValue(499.99);
      control.updateValueAndValidity();
      expect(control.errors).toEqual({ aboveLienLimit: true });
    });

    it('allows overdraftLimit equal to or below maxAllowedLienLimit and skips upper-bound check when lien limit is blank', () => {
      const form = createForm({ lienAllowed: true, overdraftLimit: 500, maxAllowedLienLimit: '' });
      const control = form.get('overdraftLimit')!;
      control.updateValueAndValidity();
      expect(control.errors).toBeNull();

      form.get('maxAllowedLienLimit')?.setValue(500);
      control.updateValueAndValidity();
      expect(control.errors).toBeNull();

      form.get('maxAllowedLienLimit')?.setValue(750);
      control.updateValueAndValidity();
      expect(control.errors).toBeNull();
    });
  });

  describe('syncLienControls', () => {
    it('ignores nullish form inputs safely', () => {
      expect(() => syncLienControls(null as unknown as UntypedFormGroup)).not.toThrow();
    });

    it('adds maxAllowedLienLimit with required/positiveAmount validators when liens turn on and removes it when off', () => {
      const form = createForm({ lienAllowed: true, includeLienLimitControl: false, overdraftLimit: '' });
      syncLienControls(form);

      const lienLimit = form.get('maxAllowedLienLimit')!;
      expect(lienLimit).toBeTruthy();
      expect(lienLimit.hasError('required')).toBe(true);
      expect(form.get('overdraftLimit')?.hasError('lienNeedsOverdraftLimit')).toBe(true);
      expect(form.get('overdraftLimit')?.touched).toBe(true);

      lienLimit.setValue(0);
      expect(lienLimit.hasError('positiveAmount')).toBe(true);

      lienLimit.setValue(250);
      expect(lienLimit.valid).toBe(true);

      form.get('lienAllowed')?.setValue(false);
      syncLienControls(form);
      expect(form.contains('maxAllowedLienLimit')).toBe(false);
      expect(form.get('overdraftLimit')?.valid).toBe(true);
    });

    it('wires pre-existing maxAllowedLienLimit controls once without stacking valueChanges listeners', () => {
      const form = createForm({ lienAllowed: true, maxAllowedLienLimit: 600, overdraftLimit: 400 });
      const overdraftControl = form.get('overdraftLimit')!;
      const recheckSpy = jest.spyOn(overdraftControl, 'updateValueAndValidity');

      syncLienControls(form);
      syncLienControls(form);
      recheckSpy.mockClear();

      form.get('maxAllowedLienLimit')?.setValue(300);
      expect(recheckSpy).toHaveBeenCalledTimes(1);
      expect(overdraftControl.errors).toEqual({ aboveLienLimit: true });
      expect(overdraftControl.touched).toBe(true);
    });
  });

  describe('lienLimitToClear', () => {
    it('returns maxAllowedLienLimit: null only when liens are off and a finite positive limit existed', () => {
      expect(lienLimitToClear(null, 500)).toEqual({ maxAllowedLienLimit: null });
      expect(lienLimitToClear(undefined, 100)).toEqual({ maxAllowedLienLimit: null });
      expect(lienLimitToClear({ lienAllowed: false }, 0, 250)).toEqual({ maxAllowedLienLimit: null });
      expect(lienLimitToClear({ lienAllowed: true }, 500)).toEqual({});
      expect(lienLimitToClear({ lienAllowed: false }, null, undefined, 0, -5, Infinity)).toEqual({});
    });
  });
});
