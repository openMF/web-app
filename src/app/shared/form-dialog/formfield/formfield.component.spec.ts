/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';

import { FormfieldComponent } from './formfield.component';
import { InputBase } from './model/input-base';

describe('FormfieldComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        FormfieldComponent,
        TranslateModule.forRoot()
      ],
      providers: [provideNoopAnimations()]
    }).compileComponents();
  });

  function typeInto(type: string, text: string): UntypedFormControl {
    const control = new UntypedFormControl('');
    const fixture = TestBed.createComponent(FormfieldComponent);
    fixture.componentRef.setInput('form', new UntypedFormGroup({ amount: control }));
    fixture.componentRef.setInput('formfield', new InputBase({ controlName: 'amount', label: 'Amount', type }));
    fixture.detectChanges();

    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    return control;
  }

  it('returns a number for a number field', () => {
    expect(typeInto('number', '10.5').value).toBe(10.5);
  });

  it('returns the text of a text field', () => {
    expect(typeInto('text', '10.5').value).toBe('10.5');
  });
});
