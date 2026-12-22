/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { CreateEmployeeComponent } from './create-employee.component';

describe('CreateEmployeeComponent - mobile number', () => {
  let createEmployee: jest.Mock;

  /**
   * Builds the component without rendering the template, and fills in only the required fields.
   * @returns The component with a valid form and no mobile number.
   */
  function createComponent(): CreateEmployeeComponent {
    createEmployee = jest.fn(() => of({ resourceId: 1 }));
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ offices: [{ id: 1, name: 'Office 1' }] }),
            snapshot: { queryParamMap: convertToParamMap({}) }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: OrganizationService, useValue: { createEmployee } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: Dates, useValue: { formatDate: () => '15 January 2024' } },
        { provide: ConfigurationWizardService, useValue: { showEmployeeForm: false } },
        { provide: PopoverService, useValue: {} },
        { provide: MatDialog, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateEmployeeComponent());
    component.ngOnInit();
    component.employeeForm.patchValue({
      officeId: 1,
      firstname: 'John',
      lastname: 'Doe',
      joiningDate: new Date(2024, 0, 15)
    });
    return component;
  }

  it('leaves the mobile number out when the field is empty', () => {
    const component = createComponent();

    expect(component.employeeForm.valid).toBe(true);
    component.submit();

    const sent = createEmployee.mock.calls[0][0];
    expect(sent).not.toHaveProperty('mobileNo');
    expect(sent).toEqual({
      officeId: 1,
      firstname: 'John',
      lastname: 'Doe',
      isLoanOfficer: false,
      joiningDate: '15 January 2024',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
  });

  it('leaves the mobile number out when the field has only spaces', () => {
    const component = createComponent();

    component.employeeForm.patchValue({ mobileNo: '   ' });
    component.submit();

    expect(createEmployee.mock.calls[0][0]).not.toHaveProperty('mobileNo');
  });

  it('sends the mobile number when the field is filled in', () => {
    const component = createComponent();

    component.employeeForm.patchValue({ mobileNo: '+1234567890' });
    component.submit();

    expect(createEmployee).toHaveBeenCalledWith(expect.objectContaining({ mobileNo: '+1234567890' }));
  });
});
