/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { CentersService } from 'app/centers/centers.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { GroupsService } from 'app/groups/groups.service';
import { ManageGroupsComponent } from './manage-groups.component';

describe('ManageGroupsComponent', () => {
  const sampleGroup = { id: 10, name: 'Group A' };
  let component: ManageGroupsComponent;
  let centersService: { executeCenterActionCommand: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  beforeEach(async () => {
    centersService = { executeCenterActionCommand: jest.fn(() => of({ resourceId: 1 })) };
    pendingApproval = { handle: jest.fn(() => false) };

    await TestBed.configureTestingModule({
      imports: [ManageGroupsComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ centersActionData: { id: 1, officeId: 2 } }) } },
        { provide: CentersService, useValue: centersService },
        { provide: GroupsService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: PendingApprovalService, useValue: pendingApproval }
      ]
    })
      .overrideComponent(ManageGroupsComponent, { set: { template: '' } })
      .compileComponents();

    component = TestBed.createComponent(ManageGroupsComponent).componentInstance;
  });

  it('adds a group when groupMembers is null or undefined without throwing', () => {
    component.groupMembers = undefined;
    component.groupChoice.setValue(sampleGroup);

    component.addGroup();

    expect(centersService.executeCenterActionCommand).toHaveBeenCalledWith(1, 'associateGroups', {
      groupMembers: [sampleGroup.id]
    });
    expect(component.groupMembers).toEqual([sampleGroup]);
  });

  it('adds a group when groupMembers is null without throwing', () => {
    component.groupMembers = null;
    component.groupChoice.setValue(sampleGroup);

    component.addGroup();

    expect(component.groupMembers).toEqual([sampleGroup]);
  });

  it('does not call the API if the group is already in groupMembers', () => {
    component.groupMembers = [sampleGroup];
    component.groupChoice.setValue(sampleGroup);

    component.addGroup();

    expect(centersService.executeCenterActionCommand).not.toHaveBeenCalled();
  });

  it('does not add the group when maker-checker holds the request', () => {
    pendingApproval.handle.mockReturnValue(true);
    component.groupMembers = [];
    component.groupChoice.setValue(sampleGroup);

    component.addGroup();

    expect(component.groupMembers).toEqual([]);
  });
});
