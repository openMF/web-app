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
import { of, Subject, throwError } from 'rxjs';
import { GroupsService } from 'app/groups/groups.service';
import { CommitteeTabComponent } from './committee-tab.component';

describe('CommitteeTabComponent', () => {
  let component: CommitteeTabComponent;
  let dialog: { open: jest.Mock };
  let groupsService: { unAssignRoleCommand: jest.Mock };
  let rolesTableRef: { renderRows: jest.Mock };

  const createComponent = (groupRoles: any[]) => {
    dialog = { open: jest.fn() };
    groupsService = { unAssignRoleCommand: jest.fn() };
    rolesTableRef = { renderRows: jest.fn() };

    TestBed.configureTestingModule({
      imports: [CommitteeTabComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              data: of({
                groupViewData: {
                  id: 10,
                  status: { value: 'Active' },
                  groupRoles: [...groupRoles]
                }
              })
            }
          }
        },
        { provide: GroupsService, useValue: groupsService },
        { provide: MatDialog, useValue: dialog }
      ]
    })
      .overrideTemplate(CommitteeTabComponent, '')
      .compileComponents();

    const fixture = TestBed.createComponent(CommitteeTabComponent);
    component = fixture.componentInstance;
    component.rolesTableRef = rolesTableRef as any;
    return fixture;
  };

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('does not throw or unassign when dialog is dismissed with undefined', () => {
    createComponent([
      { id: 1, clientId: 101, clientName: 'Alice', role: { name: 'Leader' } }
    ]);
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    expect(() => component.unassignRole(101, 1)).not.toThrow();
    expect(groupsService.unAssignRoleCommand).not.toHaveBeenCalled();
    expect(component.groupRolesData).toHaveLength(1);
    expect(rolesTableRef.renderRows).not.toHaveBeenCalled();
  });

  it('does not unassign when dialog is cancelled', () => {
    createComponent([
      { id: 1, clientId: 101, clientName: 'Alice', role: { name: 'Leader' } }
    ]);
    dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: false }) });

    component.unassignRole(101, 1);

    expect(groupsService.unAssignRoleCommand).not.toHaveBeenCalled();
    expect(component.groupRolesData).toHaveLength(1);
    expect(rolesTableRef.renderRows).not.toHaveBeenCalled();
  });

  it('removes the matching member only after the API succeeds', () => {
    createComponent([
      { id: 1, clientId: 101, clientName: 'Alice', role: { name: 'Leader' } },
      { id: 2, clientId: 102, clientName: 'Bob', role: { name: 'Treasurer' } }
    ]);
    const unassign$ = new Subject<object>();
    dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    groupsService.unAssignRoleCommand.mockReturnValue(unassign$.asObservable());

    component.unassignRole(101, 1);

    expect(groupsService.unAssignRoleCommand).toHaveBeenCalledWith(10, 1);
    expect(component.groupRolesData.map((m: any) => m.clientId)).toEqual([
      101,
      102
    ]);
    expect(rolesTableRef.renderRows).not.toHaveBeenCalled();

    unassign$.next({});

    expect(component.groupRolesData.map((m: any) => m.clientId)).toEqual([102]);
    expect(rolesTableRef.renderRows).toHaveBeenCalledTimes(1);
  });

  it('does not remove the last member when clientId is not found', () => {
    createComponent([
      { id: 1, clientId: 101, clientName: 'Alice', role: { name: 'Leader' } },
      { id: 2, clientId: 102, clientName: 'Bob', role: { name: 'Treasurer' } }
    ]);
    dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    groupsService.unAssignRoleCommand.mockReturnValue(of({}));

    component.unassignRole(999, 9);

    expect(component.groupRolesData.map((m: any) => m.clientId)).toEqual([
      101,
      102
    ]);
    expect(rolesTableRef.renderRows).not.toHaveBeenCalled();
  });

  it('keeps the member in the table and handles errors when the API call fails', () => {
    createComponent([
      { id: 1, clientId: 101, clientName: 'Alice', role: { name: 'Leader' } }
    ]);
    const markForCheckSpy = jest.spyOn((component as any).changeDetectorRef, 'markForCheck');
    dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    groupsService.unAssignRoleCommand.mockReturnValue(throwError(() => new Error('API error')));

    expect(() => component.unassignRole(101, 1)).not.toThrow();
    expect(groupsService.unAssignRoleCommand).toHaveBeenCalledWith(10, 1);
    expect(component.groupRolesData).toHaveLength(1);
    expect(rolesTableRef.renderRows).not.toHaveBeenCalled();
    expect(markForCheckSpy).toHaveBeenCalledTimes(1);
  });

  it('does not modify the table if the active group changed before the API responds', () => {
    createComponent([
      { id: 1, clientId: 101, clientName: 'Alice', role: { name: 'Leader' } }
    ]);
    const unassign$ = new Subject<object>();
    dialog.open.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    groupsService.unAssignRoleCommand.mockReturnValue(unassign$.asObservable());

    component.unassignRole(101, 1);

    component.groupViewData = { id: 20, status: { value: 'Active' }, groupRoles: [] };
    component.groupRolesData = [
      { id: 5, clientId: 101, clientName: 'Alice', role: { name: 'Treasurer' } }
    ];

    unassign$.next({});

    expect(component.groupRolesData).toHaveLength(1);
    expect(component.groupRolesData[0].id).toBe(5);
    expect(rolesTableRef.renderRows).not.toHaveBeenCalled();
  });
});
