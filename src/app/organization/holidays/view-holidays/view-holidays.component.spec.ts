/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { OrganizationService } from 'app/organization/organization.service';
import { ViewHolidaysComponent } from './view-holidays.component';

describe('ViewHolidaysComponent', () => {
  const held = { commandId: 7, rollbackTransaction: true };

  let component: ViewHolidaysComponent;
  let alertService: { alert: jest.Mock };
  let organizationService: { deleteHoliday: jest.Mock; activateHoliday: jest.Mock };
  let navigate: jest.SpyInstance;

  function setup(response: any) {
    alertService = { alert: jest.fn() };
    organizationService = {
      deleteHoliday: jest.fn(() => of(response)),
      activateHoliday: jest.fn(() => of(response))
    };
    TestBed.configureTestingModule({
      imports: [
        ViewHolidaysComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        DatePipe,
        { provide: ActivatedRoute, useValue: { data: of({ holidays: { id: 4, name: 'New Year' } }) } },
        { provide: OrganizationService, useValue: organizationService },
        { provide: AlertService, useValue: alertService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        {
          provide: MatDialog,
          useValue: { open: () => ({ afterClosed: () => of({ delete: true, confirm: true }) }) }
        }
      ]
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component = TestBed.createComponent(ViewHolidaysComponent).componentInstance;
  }

  it('opens the list after the holiday is deleted', () => {
    setup({ resourceId: 4 });
    component.deleteHoliday();

    expect(organizationService.deleteHoliday).toHaveBeenCalledWith(4);
    expect(navigate).toHaveBeenCalledWith(['../'], expect.anything());
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('stays on the holiday and tells the user when the delete waits for approval', () => {
    setup(held);
    component.deleteHoliday();

    expect(navigate).not.toHaveBeenCalled();
    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
  });

  it('opens the list after the holiday is activated', () => {
    setup({ resourceId: 4 });
    component.activateHoliday();

    expect(organizationService.activateHoliday).toHaveBeenCalledWith(4);
    expect(navigate).toHaveBeenCalledWith(['/organization/holidays']);
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('stays on the holiday and tells the user when the activation waits for approval', () => {
    setup(held);
    component.activateHoliday();

    expect(navigate).not.toHaveBeenCalled();
    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
  });
});
