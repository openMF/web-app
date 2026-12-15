/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from '@jest/globals';

import { PositiveNumberDirective } from './positive-number.directive';

@Component({
  standalone: true,
  imports: [PositiveNumberDirective],
  template: `<input type="number" [value]="value" mifosxPositiveNumber />`
})
class TestHostComponent {
  value: string | number = '';
}

describe('PositiveNumberDirective', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let hostComponent: TestHostComponent;
  let inputElement: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TestHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    hostComponent = fixture.componentInstance;
    fixture.detectChanges();
    inputElement = fixture.nativeElement.querySelector('input');
  });

  function dispatchKeyDown(key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      cancelable: true,
      bubbles: true
    });
    inputElement.dispatchEvent(event);
    return event;
  }

  it('should prevent ArrowDown default when value is 0', () => {
    hostComponent.value = 0;
    fixture.detectChanges();

    const event = dispatchKeyDown('ArrowDown');
    expect(event.defaultPrevented).toBe(true);
  });

  it('should prevent ArrowDown default when value is negative', () => {
    hostComponent.value = -5;
    fixture.detectChanges();

    const event = dispatchKeyDown('ArrowDown');
    expect(event.defaultPrevented).toBe(true);
  });

  it('should prevent ArrowDown default when value is empty or non-numeric', () => {
    hostComponent.value = '';
    fixture.detectChanges();

    const emptyEvent = dispatchKeyDown('ArrowDown');
    expect(emptyEvent.defaultPrevented).toBe(true);

    hostComponent.value = 'abc';
    fixture.detectChanges();

    const nanEvent = dispatchKeyDown('ArrowDown');
    expect(nanEvent.defaultPrevented).toBe(true);
  });

  it('should allow ArrowDown default when value is positive', () => {
    hostComponent.value = 10;
    fixture.detectChanges();

    const event = dispatchKeyDown('ArrowDown');
    expect(event.defaultPrevented).toBe(false);
  });

  it('should allow ArrowUp default even when value is 0 or negative', () => {
    hostComponent.value = 0;
    fixture.detectChanges();

    const zeroEvent = dispatchKeyDown('ArrowUp');
    expect(zeroEvent.defaultPrevented).toBe(false);

    hostComponent.value = -3;
    fixture.detectChanges();

    const negativeEvent = dispatchKeyDown('ArrowUp');
    expect(negativeEvent.defaultPrevented).toBe(false);
  });

  it('should ignore non-arrow keys', () => {
    hostComponent.value = 0;
    fixture.detectChanges();

    const event = dispatchKeyDown('Enter');
    expect(event.defaultPrevented).toBe(false);
  });
});
