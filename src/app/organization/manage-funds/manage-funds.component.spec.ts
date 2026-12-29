/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, of } from 'rxjs';

import { ManageFundsComponent } from './manage-funds.component';
import { OrganizationService } from '../organization.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

describe('ManageFundsComponent', () => {
  let component: ManageFundsComponent;
  let dialogMock: { open: jest.Mock };
  let organizationServiceMock: { editFund: jest.Mock };
  let routerMock: {
    navigate: jest.Mock;
    routeReuseStrategy: { shouldReuseRoute: () => boolean };
    onSameUrlNavigation: string;
  };
  let configWizardMock: { showManageFunds: boolean; showManageReports: boolean };
  let routeMock: { data: Observable<{ funds: { id: number; name: string }[] }> };

  beforeEach(() => {
    dialogMock = { open: jest.fn() };
    organizationServiceMock = { editFund: jest.fn(() => of({})) };
    routerMock = {
      navigate: jest.fn(),
      routeReuseStrategy: { shouldReuseRoute: () => true },
      onSameUrlNavigation: 'ignore'
    };
    configWizardMock = { showManageFunds: true, showManageReports: false };
    routeMock = {
      data: of({ funds: [{ id: 1, name: 'General Fund' }] })
    };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: routeMock },
        { provide: OrganizationService, useValue: organizationServiceMock },
        { provide: MatDialog, useValue: dialogMock },
        { provide: Router, useValue: routerMock },
        { provide: ConfigurationWizardService, useValue: configWizardMock },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } }
      ]
    });

    component = TestBed.runInInjectionContext(() => new ManageFundsComponent());
  });

  describe('editFund', () => {
    it('does nothing when the edit dialog is dismissed with undefined', fakeAsync(() => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of(undefined) });

      expect(() => {
        component.editFund('1', 'General Fund', 0);
        tick();
      }).not.toThrow();
      expect(organizationServiceMock.editFund).not.toHaveBeenCalled();
      expect(component.fundsData[0].name).toBe('General Fund');
    }));

    it('updates the fund name when the edit dialog returns data', () => {
      dialogMock.open.mockReturnValue({
        afterClosed: () => of({ data: { value: { name: 'Updated Fund' } } })
      });

      component.editFund('1', 'General Fund', 0);

      expect(organizationServiceMock.editFund).toHaveBeenCalledWith('1', { name: 'Updated Fund' });
      expect(component.fundsData[0].name).toBe('Updated Fund');
    });
  });

  describe('openDialog', () => {
    it('does nothing when the continue setup dialog is dismissed with undefined', fakeAsync(() => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of(undefined) });

      expect(() => {
        component.openDialog();
        tick();
      }).not.toThrow();
      expect(routerMock.navigate).not.toHaveBeenCalled();
      expect(configWizardMock.showManageFunds).toBe(true);
      expect(configWizardMock.showManageReports).toBe(false);
    }));

    it('navigates back when step 1 is selected', () => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of({ step: 1 }) });

      component.openDialog();

      expect(configWizardMock.showManageFunds).toBe(false);
      expect(routerMock.navigate).toHaveBeenCalledWith(['../'], { relativeTo: routeMock });
    });

    it('reloads manage funds when step 2 is selected', () => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of({ step: 2 }) });

      component.openDialog();

      expect(configWizardMock.showManageFunds).toBe(true);
      expect(routerMock.routeReuseStrategy.shouldReuseRoute()).toBe(false);
      expect(routerMock.onSameUrlNavigation).toBe('reload');
      expect(routerMock.navigate).toHaveBeenCalledWith(['/organization/manage-funds']);
    });

    it('advances to system reports when step 3 is selected', () => {
      dialogMock.open.mockReturnValue({ afterClosed: () => of({ step: 3 }) });

      component.openDialog();

      expect(configWizardMock.showManageFunds).toBe(false);
      expect(configWizardMock.showManageReports).toBe(true);
      expect(routerMock.navigate).toHaveBeenCalledWith(['/system']);
    });
  });
});
