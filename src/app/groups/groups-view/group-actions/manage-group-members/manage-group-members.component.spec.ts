/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { By } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { environment } from 'environments/environment';
import { GroupsService } from 'app/groups/groups.service';
import { ManageGroupMembersComponent } from './manage-group-members.component';

describe('ManageGroupMembersComponent', () => {
  const client = { id: 9, displayName: 'Ana Diaz' };
  let alertStub: { alert: jest.Mock };

  /**
   * Builds the component with a group that has no members yet.
   * @param response What Fineract answers to the add-member command.
   * @returns The component.
   */
  function createComponent(response: object): ManageGroupMembersComponent {
    alertStub = { alert: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ groupActionData: { id: 4, officeId: 1, clientMembers: [] } }) }
        },
        { provide: GroupsService, useValue: { executeGroupCommand: jest.fn(() => of(response)) } },
        { provide: ClientsService, useValue: {} },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: MatDialog, useValue: {} },
        { provide: AlertService, useValue: alertStub },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ManageGroupMembersComponent());
    component.clientChoice.setValue(client, { emitEvent: false });
    return component;
  }

  it('does not list a member that maker-checker sent for approval', () => {
    const component = createComponent({ commandId: 12, rollbackTransaction: true });

    component.addClient();

    expect(component.clientMembers).toEqual([]);
    expect(alertStub.alert).toHaveBeenCalledWith({
      type: 'Pending Approval',
      message: 'labels.text.Request sent for approval'
    });
  });

  it('lists the member once Fineract has added it', () => {
    const component = createComponent({ groupId: 4, resourceId: 4 });

    component.addClient();

    expect(component.clientMembers).toEqual([client]);
    expect(alertStub.alert).not.toHaveBeenCalled();
  });

  it.each([
    [
      'ASSOCIATECLIENTS_GROUP',
      ['plus']
    ],
    [
      'DISASSOCIATECLIENTS_GROUP',
      ['trash']
    ],
    [
      'TRANSFERCLIENTS_GROUP',
      []
    ]
  ])('shows for %s only the buttons %j', (permission, expected) => {
    const rbacEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        ManageGroupMembersComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ groupActionData: { id: 4, clientMembers: [client] } }) } },
        { provide: GroupsService, useValue: {} },
        { provide: ClientsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [permission] }) } }
      ]
    });
    const fixture = TestBed.createComponent(ManageGroupMembersComponent);
    fixture.detectChanges();
    environment.productionModeEnableRBAC = rbacEnabled;

    const icons = fixture.debugElement.queryAll(By.css('button fa-icon'));
    expect(icons.map((icon) => icon.componentInstance.icon())).toEqual(expected);
  });
});
