/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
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

describe('CreateEmployeeComponent - openDialog', () => {
  let component: CreateEmployeeComponent;
  let dialogOpen: jest.Mock;
  let navigate: jest.Mock;
  let routeMock: {
    data: Observable<{ offices: { id: number; name: string }[] }>;
    snapshot: { queryParamMap: ReturnType<typeof convertToParamMap> };
  };
  let routerMock: {
    navigate: jest.Mock;
    routeReuseStrategy: { shouldReuseRoute: () => boolean };
    onSameUrlNavigation: string;
  };
  let configWizardMock: { showEmployeeForm: boolean; showDefineWorkingDays: boolean };

  beforeEach(() => {
    dialogOpen = jest.fn();
    navigate = jest.fn();
    routeMock = {
      data: of({ offices: [{ id: 1, name: 'Office 1' }] }),
      snapshot: { queryParamMap: convertToParamMap({}) }
    };
    routerMock = {
      navigate,
      routeReuseStrategy: { shouldReuseRoute: () => true },
      onSameUrlNavigation: 'ignore'
    };
    configWizardMock = { showEmployeeForm: true, showDefineWorkingDays: false };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: routeMock },
        { provide: Router, useValue: routerMock },
        { provide: OrganizationService, useValue: { createEmployee: jest.fn(() => of({ resourceId: 1 })) } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: Dates, useValue: { formatDate: () => '15 January 2024' } },
        { provide: ConfigurationWizardService, useValue: configWizardMock },
        { provide: PopoverService, useValue: {} },
        { provide: MatDialog, useValue: { open: dialogOpen } }
      ]
    });

    component = TestBed.runInInjectionContext(() => new CreateEmployeeComponent());
  });

  it('does nothing when the continue setup dialog is dismissed with undefined', fakeAsync(() => {
    dialogOpen.mockReturnValue({ afterClosed: () => of(undefined) });

    expect(() => {
      component.openDialog();
      tick();
    }).not.toThrow();
    expect(navigate).not.toHaveBeenCalled();
    expect(configWizardMock.showEmployeeForm).toBe(true);
    expect(configWizardMock.showDefineWorkingDays).toBe(false);
  }));

  it('navigates back when step 1 is selected', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ step: 1 }) });

    component.openDialog();

    expect(configWizardMock.showEmployeeForm).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: routeMock });
  });

  it('reloads create employee when step 2 is selected', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ step: 2 }) });

    component.openDialog();

    expect(configWizardMock.showEmployeeForm).toBe(true);
    expect(routerMock.routeReuseStrategy.shouldReuseRoute()).toBe(false);
    expect(routerMock.onSameUrlNavigation).toBe('reload');
    expect(navigate).toHaveBeenCalledWith(['/organization/employees/create']);
  });

  it('advances to working days when step 3 is selected', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ step: 3 }) });

    component.openDialog();

    expect(configWizardMock.showEmployeeForm).toBe(false);
    expect(configWizardMock.showDefineWorkingDays).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/organization']);
  });
});
