/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, NgControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { By } from '@angular/platform-browser';

/** Directive under test */
import { ValidateOnFocusDirective } from './validate-on-focus.directive';

import { describe, it, expect, beforeEach, jest } from '@jest/globals';

@Component({
  standalone: true,
  imports: [
    ValidateOnFocusDirective,
    ReactiveFormsModule
  ],
  template: ` <input data-testid="focus-input" [formControl]="control" mifosxValidateOnFocus /> `
})
class ValidateOnFocusHostComponent {
  control = new FormControl('', Validators.required);
}

@Component({
  standalone: true,
  imports: [ValidateOnFocusDirective],
  template: ` <input data-testid="no-form-control-input" mifosxValidateOnFocus /> `
})
class ValidateOnFocusNullControlHostComponent {}

describe('ValidateOnFocusDirective', () => {
  let fixture: ComponentFixture<ValidateOnFocusHostComponent>;
  let component: ValidateOnFocusHostComponent;
  let input: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ValidateOnFocusHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(ValidateOnFocusHostComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('[data-testid="focus-input"]');
  });

  it('instantiates cleanly when applied to a form control with [mifosxValidateOnFocus]', () => {
    const directiveEl = fixture.debugElement.query(By.directive(ValidateOnFocusDirective));
    expect(directiveEl).not.toBeNull();

    const directiveInstance = directiveEl.injector.get(ValidateOnFocusDirective);
    expect(directiveInstance).toBeInstanceOf(ValidateOnFocusDirective);
  });

  it('calls markAsTouched() on the form control when focus triggers', () => {
    const markAsTouchedSpy = jest.spyOn(component.control, 'markAsTouched');
    expect(component.control.touched).toBe(false);

    input.dispatchEvent(new Event('focus'));

    expect(markAsTouchedSpy).toHaveBeenCalledTimes(1);
    expect(component.control.touched).toBe(true);
  });

  it('calls updateValueAndValidity() on the form control when focus triggers', () => {
    const updateValueAndValiditySpy = jest.spyOn(component.control, 'updateValueAndValidity');

    input.dispatchEvent(new Event('focus'));

    expect(updateValueAndValiditySpy).toHaveBeenCalledTimes(1);
    expect(component.control.invalid).toBe(true);
  });

  describe('when control.control is null or undefined', () => {
    it('handles focus safely when control.control is null', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ValidateOnFocusNullControlHostComponent],
        providers: [{ provide: NgControl, useValue: { control: null } }]
      }).compileComponents();

      const nullFixture = TestBed.createComponent(ValidateOnFocusNullControlHostComponent);
      nullFixture.detectChanges();
      const directive = nullFixture.debugElement
        .query(By.directive(ValidateOnFocusDirective))
        .injector.get(ValidateOnFocusDirective);

      expect(() => directive.onFocus()).not.toThrow();
    });

    it('handles focus safely when control.control is undefined', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ValidateOnFocusNullControlHostComponent],
        providers: [{ provide: NgControl, useValue: { control: undefined } }]
      }).compileComponents();

      const undefinedFixture = TestBed.createComponent(ValidateOnFocusNullControlHostComponent);
      undefinedFixture.detectChanges();
      const directive = undefinedFixture.debugElement
        .query(By.directive(ValidateOnFocusDirective))
        .injector.get(ValidateOnFocusDirective);

      expect(() => directive.onFocus()).not.toThrow();
    });
  });
});
