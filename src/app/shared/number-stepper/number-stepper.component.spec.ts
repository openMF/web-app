/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { GroupedPhoneDirective } from 'app/clients/clients-view/economic-activity/grouped-phone.directive';
import { NumberStepperComponent } from './number-stepper.component';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

@Component({
  imports: [
    ReactiveFormsModule,
    NumberStepperComponent,
    GroupedPhoneDirective
  ],
  template: `
    <mifosx-number-stepper
      [formControl]="dependents"
      label="labels.economicActivity.work.dependents"
      [min]="0"
      [max]="20"
    ></mifosx-number-stepper>
    <input mifosxGroupedPhone [formControl]="phone" />
  `
})
class HostComponent {
  readonly dependents = new FormControl<number | null>(null);
  readonly phone = new FormControl('', { nonNullable: true });
}

describe('NumberStepperComponent and GroupedPhoneDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [
        HostComponent,
        TranslateModule.forRoot()
      ] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  function spinbutton(): HTMLInputElement {
    return element.querySelector('[role="spinbutton"]') as HTMLInputElement;
  }

  function buttons(): HTMLButtonElement[] {
    return Array.from(element.querySelectorAll('mifosx-number-stepper button'));
  }

  function key(name: string): void {
    spinbutton().dispatchEvent(new KeyboardEvent('keydown', { key: name, cancelable: true }));
    fixture.detectChanges();
  }

  function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('is a labelled spinbutton with labelled step buttons', () => {
    host.dependents.setValue(3);
    fixture.detectChanges();
    expect(spinbutton().getAttribute('aria-label')).toBe('Economic dependents');
    expect(spinbutton().getAttribute('aria-valuemin')).toBe('0');
    expect(spinbutton().getAttribute('aria-valuemax')).toBe('20');
    expect(spinbutton().getAttribute('aria-valuenow')).toBe('3');
    expect(buttons().map((button) => button.getAttribute('aria-label'))).toEqual([
      'Decrease Economic dependents',
      'Increase Economic dependents'
    ]);
  });

  it('steps within the limits by button and keyboard', () => {
    buttons()[1].click();
    fixture.detectChanges();
    expect(host.dependents.value).toBe(0);
    key('ArrowUp');
    expect(host.dependents.value).toBe(1);
    key('End');
    expect(host.dependents.value).toBe(20);
    expect(buttons()[1].disabled).toBe(true);
    key('ArrowUp');
    expect(host.dependents.value).toBe(20);
    key('Home');
    expect(host.dependents.value).toBe(0);
    expect(buttons()[0].disabled).toBe(true);
  });

  it('keeps typed text that is not a whole number and reports it as invalid', () => {
    type(spinbutton(), '2.5');
    expect(Number.isNaN(host.dependents.value)).toBe(true);
    expect(spinbutton().value).toBe('2.5');
    expect(spinbutton().hasAttribute('aria-valuenow')).toBe(false);
    type(spinbutton(), '');
    expect(host.dependents.value).toBeNull();
  });

  it('does not step while disabled', () => {
    host.dependents.disable();
    fixture.detectChanges();
    key('ArrowUp');
    expect(host.dependents.value).toBeNull();
    expect(spinbutton().disabled).toBe(true);
  });

  it('shows the phone in groups and sends only digits', () => {
    const phone = element.querySelector('input[mifosxGroupedPhone]') as HTMLInputElement;
    host.phone.setValue('5512345678');
    expect(phone.value).toBe('551 234 5678');

    type(phone, '(55) 9876-5432');
    expect(host.phone.value).toBe('5598765432');
    expect(phone.value).toBe('559 876 5432');
    expect(phone.getAttribute('inputmode')).toBe('numeric');
  });

  it('keeps extra pasted digits so the length error shows', () => {
    const phone = element.querySelector('input[mifosxGroupedPhone]') as HTMLInputElement;
    type(phone, '55123456789');
    expect(host.phone.value).toBe('55123456789');
  });
});
