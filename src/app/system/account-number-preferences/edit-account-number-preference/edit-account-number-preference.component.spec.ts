/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { SystemService } from 'app/system/system.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { EditAccountNumberPreferenceComponent } from './edit-account-number-preference.component';

describe('EditAccountNumberPreferenceComponent', () => {
  const route = {
    data: of({
      accountNumberPreference: { id: 3, accountType: { id: 1, code: 'accountType.client' }, prefixType: { id: 1 } },
      accountNumberPreferencesTemplate: {
        prefixTypeOptions: { 'accountType.client': [{ id: 1, value: 'OFFICE_NAME' }] }
      }
    })
  };

  let navigate: jest.Mock;
  let handle: jest.Mock;

  function submit(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: { navigate } },
        { provide: SystemService, useValue: { updateAccountNumberPreference: jest.fn(() => of(response)) } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditAccountNumberPreferenceComponent());
    component.ngOnInit();
    component.submit();
  }

  it('opens the preference after it is saved', () => {
    submit({ resourceId: 3 });

    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: route });
  });

  it('hands a change that waits for approval to the pending approval service', () => {
    const held = { commandId: 8, rollbackTransaction: true };
    submit(held);

    expect(handle).toHaveBeenCalledWith(held, ['../'], { relativeTo: route });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('loads and submits the saved short-name prefix text', () => {
    const savedRoute = {
      data: of({
        accountNumberPreference: {
          id: 3,
          accountType: { id: 1, code: 'accountType.client' },
          prefixType: { id: 401 },
          prefixCharacter: 'CLI'
        },
        accountNumberPreferencesTemplate: { prefixTypeOptions: { 'accountType.client': [] } }
      })
    };
    const update = jest.fn(() => of({ resourceId: 3 }));
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: savedRoute },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SystemService, useValue: { updateAccountNumberPreference: update } },
        { provide: PendingApprovalService, useValue: { handle: () => false } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditAccountNumberPreferenceComponent());
    component.ngOnInit();
    expect(component.accountNumberPreferenceForm.value.prefixCharacter).toBe('CLI');

    component.accountNumberPreferenceForm.get('prefixCharacter').setValue('NEW');
    component.submit();
    expect(update).toHaveBeenCalledWith(3, { prefixType: 401, prefixCharacter: 'NEW' });

    component.accountNumberPreferenceForm.get('prefixType').setValue(1);
    component.submit();
    expect(update).toHaveBeenLastCalledWith(3, { prefixType: 1 });
  });
});
