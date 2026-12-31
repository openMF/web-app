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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';

/** Directive under test */
import { OfficeScheduleTimeInputDirective } from './office-schedule-time-input.directive';

import { describe, it, expect, beforeEach } from '@jest/globals';

@Component({
  imports: [
    OfficeScheduleTimeInputDirective,
    ReactiveFormsModule
  ],
  template: `
    <input type="time" data-testid="time-input" mifosxOfficeScheduleTimeInput [formControl]="control" />
    <input type="text" data-testid="text-input" mifosxOfficeScheduleTimeInput />
  `
})
class OfficeScheduleTimeInputHostComponent {
  control = new FormControl<unknown>('08:30:05');
}

describe('OfficeScheduleTimeInputDirective', () => {
  let fixture: ComponentFixture<OfficeScheduleTimeInputHostComponent>;
  let component: OfficeScheduleTimeInputHostComponent;
  let input: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OfficeScheduleTimeInputHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(OfficeScheduleTimeInputHostComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('[data-testid="time-input"]');
  });

  it('applies only to time inputs', () => {
    const directiveElements = fixture.debugElement.queryAll(By.directive(OfficeScheduleTimeInputDirective));

    expect(directiveElements).toHaveLength(1);
    expect(directiveElements[0].nativeElement).toBe(input);
  });

  it('shows the time to the minute but keeps the seconds in the form control', () => {
    expect(input.value).toBe('08:30');
    expect(component.control.value).toBe('08:30:05');
  });

  it.each([
    { value: '17:45', shown: '17:45' },
    { value: [
        9,
        5,
        30
      ], shown: '09:05' },
    { value: '25:00', shown: '' },
    { value: 'not a time', shown: '' },
    { value: null, shown: '' }
  ])('shows "$shown" when the form value is $value', ({ value, shown }) => {
    component.control.setValue(value);

    expect(input.value).toBe(shown);
  });

  it('updates the form control with the time the user enters', () => {
    input.value = '10:15';
    input.dispatchEvent(new Event('input'));

    expect(component.control.value).toBe('10:15');
    expect(component.control.dirty).toBe(true);
  });

  it('marks the form control as touched on blur without changing its value', () => {
    expect(component.control.touched).toBe(false);

    input.dispatchEvent(new Event('blur'));

    expect(component.control.touched).toBe(true);
    expect(component.control.value).toBe('08:30:05');
  });

  it('disables and enables the input together with the form control', () => {
    component.control.disable();
    expect(input.disabled).toBe(true);

    component.control.enable();
    expect(input.disabled).toBe(false);
  });
});
