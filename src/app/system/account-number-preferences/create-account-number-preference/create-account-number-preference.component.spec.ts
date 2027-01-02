/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { SystemService } from '../../system.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { CreateAccountNumberPreferenceComponent } from './create-account-number-preference.component';

describe('CreateAccountNumberPreferenceComponent', () => {
  /** The template as Fineract sends it, trimmed to what the form reads. */
  const template = {
    accountTypeOptions: [
      { id: 1, code: 'accountType.client', value: 'CLIENT' },
      { id: 2, code: 'accountType.loan', value: 'LOAN' },
      { id: 7, code: 'accountType.workingCapitalLoan', value: 'WORKING_CAPITAL_LOAN' }
    ],
    prefixTypeOptions: {
      'accountType.client': [
        { id: 1, value: 'OFFICE_NAME' },
        { id: 101, value: 'CLIENT_TYPE' }
      ],
      'accountType.loan': [
        { id: 1, value: 'OFFICE_NAME' },
        { id: 201, value: 'LOAN_PRODUCT_SHORT_NAME' }
      ],
      'accountType.workingCapitalLoan': [{ id: 201, value: 'LOAN_PRODUCT_SHORT_NAME' }]
    }
  };

  function createComponent(): CreateAccountNumberPreferenceComponent {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ accountNumberPreferencesTemplate: template }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SystemService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateAccountNumberPreferenceComponent());
    component.ngOnInit();
    return component;
  }

  it('should list the prefixes of a working capital loan', () => {
    const component = createComponent();

    component.accountNumberPreferenceForm.get('accountType').setValue(7);

    expect(component.prefixTypeData).toEqual(template.prefixTypeOptions['accountType.workingCapitalLoan']);
  });

  it('should list the prefixes of the other account types', () => {
    const component = createComponent();

    component.accountNumberPreferenceForm.get('accountType').setValue(1);

    expect(component.prefixTypeData).toEqual(template.prefixTypeOptions['accountType.client']);
  });

  it('should clear a prefix the new account type does not offer', () => {
    const component = createComponent();
    const { accountType, prefixType } = component.accountNumberPreferenceForm.controls;
    accountType.setValue(2);
    prefixType.setValue(201);

    accountType.setValue(1);

    expect(prefixType.value).toBe('');
  });

  it('should keep a prefix the new account type also offers', () => {
    const component = createComponent();
    const { accountType, prefixType } = component.accountNumberPreferenceForm.controls;
    accountType.setValue(2);
    prefixType.setValue(1);

    accountType.setValue(1);

    expect(prefixType.value).toBe(1);
  });

  it('requires prefix text only for the short-name prefix type', () => {
    const component = createComponent();
    const form = component.accountNumberPreferenceForm;
    form.get('accountType').setValue(1);
    form.get('prefixType').setValue(401);

    expect(form.valid).toBe(false);
    form.get('prefixCharacter').setValue('   ');
    expect(form.valid).toBe(false);
    form.get('prefixCharacter').setValue('CLI');
    expect(form.value).toMatchObject({ accountType: 1, prefixType: 401, prefixCharacter: 'CLI' });
    expect(form.valid).toBe(true);

    form.get('prefixType').setValue(1);
    expect(form.value).not.toHaveProperty('prefixCharacter');
    expect(form.valid).toBe(true);
  });
});
