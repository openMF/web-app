/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Location } from '@angular/common';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of } from 'rxjs';

import { CreateOfficeComponent } from './create-office.component';
import { PendingOfficeTypeService } from '../pending-office-type.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';

describe('CreateOfficeComponent - openDialog', () => {
  let component: CreateOfficeComponent;
  let dialogOpen: jest.Mock;
  let navigate: jest.Mock;
  let routeMock: { data: Observable<{ offices: { id: number; name: string }[] }> };
  let routerMock: {
    navigate: jest.Mock;
    routeReuseStrategy: { shouldReuseRoute: () => boolean };
    onSameUrlNavigation: string;
  };
  let configWizardMock: { showOfficeForm: boolean; showAddEditCurrency: boolean };

  beforeEach(() => {
    dialogOpen = jest.fn();
    navigate = jest.fn();
    routeMock = {
      data: of({ offices: [{ id: 1, name: 'Head Office' }] })
    };
    routerMock = {
      navigate,
      routeReuseStrategy: { shouldReuseRoute: () => true },
      onSameUrlNavigation: 'ignore'
    };
    configWizardMock = { showOfficeForm: true, showAddEditCurrency: false };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: PendingOfficeTypeService, useValue: { key: 'scope', partial: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } },
        { provide: OrganizationService, useValue: {} },
        { provide: SettingsService, useValue: { businessDate: new Date() } },
        { provide: Router, useValue: routerMock },
        { provide: Location, useValue: { back: jest.fn() } },
        { provide: ActivatedRoute, useValue: routeMock },
        { provide: Dates, useValue: { formatDate: jest.fn() } },
        { provide: PopoverService, useValue: {} },
        { provide: ConfigurationWizardService, useValue: configWizardMock },
        { provide: MatDialog, useValue: { open: dialogOpen } }
      ]
    });

    component = TestBed.runInInjectionContext(() => new CreateOfficeComponent());
  });

  it('does nothing when the continue setup dialog is dismissed with undefined', fakeAsync(() => {
    dialogOpen.mockReturnValue({ afterClosed: () => of(undefined) });

    expect(() => {
      component.openDialog();
      tick();
    }).not.toThrow();
    expect(navigate).not.toHaveBeenCalled();
    expect(configWizardMock.showOfficeForm).toBe(true);
    expect(configWizardMock.showAddEditCurrency).toBe(false);
  }));

  it('navigates back when step 1 is selected', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ step: 1 }) });

    component.openDialog();

    expect(configWizardMock.showOfficeForm).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: routeMock });
  });

  it('reloads create office when step 2 is selected', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ step: 2 }) });

    component.openDialog();

    expect(configWizardMock.showOfficeForm).toBe(true);
    expect(routerMock.routeReuseStrategy.shouldReuseRoute()).toBe(false);
    expect(routerMock.onSameUrlNavigation).toBe('reload');
    expect(navigate).toHaveBeenCalledWith(['/organization/offices/create']);
  });

  it('advances to currencies when step 3 is selected', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ step: 3 }) });

    component.openDialog();

    expect(configWizardMock.showOfficeForm).toBe(false);
    expect(configWizardMock.showAddEditCurrency).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/organization']);
  });
});
