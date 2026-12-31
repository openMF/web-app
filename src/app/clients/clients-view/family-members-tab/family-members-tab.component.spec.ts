/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ClientsService } from '../../clients.service';
import { FamilyMembersTabComponent } from './family-members-tab.component';

/** Renders the tab below a parent, as the app does, so only a tab marked for check is refreshed. */
@Component({
  template: '<mifosx-family-members-tab></mifosx-family-members-tab>',
  imports: [FamilyMembersTabComponent]
})
class HostComponent {}

describe('FamilyMembersTabComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let responses: Subject<any>;
  let alertService: { alert: jest.Mock };
  let clientsService: { deleteFamilyMember: jest.Mock };

  beforeEach(() => {
    responses = new Subject<any>();
    alertService = { alert: jest.fn() };
    clientsService = { deleteFamilyMember: jest.fn(() => responses) };
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              clientFamilyMembers: [
                { id: 5, clientId: 1, firstName: 'Anita', lastName: 'Patel', relationship: 'Spouse' },
                { id: 6, clientId: 1, firstName: 'Kiran', lastName: 'Patel', relationship: 'Child' }
              ]
            })
          }
        },
        { provide: ClientsService, useValue: clientsService },
        { provide: AlertService, useValue: alertService },
        { provide: AuthenticationService, useValue: { getCredentials: (): any => null } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faPlus, faTrash);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  const names = () =>
    [...fixture.nativeElement.querySelectorAll('mat-panel-title')].map((title: HTMLElement) =>
      title.textContent.trim()
    );

  /** Deletes the first family member, answers the request and refreshes the page as Angular does. */
  function deleteFirst(response: any) {
    fixture.nativeElement.querySelector('.family-member-actions button[color="warn"]').click();
    fixture.detectChanges();
    responses.next(response);
    fixture.detectChanges();
  }

  it('removes a deleted family member from the list at once', () => {
    deleteFirst({ resourceId: 5 });

    expect(clientsService.deleteFamilyMember).toHaveBeenCalledWith(1, 5);
    expect(names()).toEqual(['Kiran Patel']);
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('keeps the family member and tells the user when the delete waits for approval', () => {
    deleteFirst({ commandId: 3, rollbackTransaction: true });
    // A later click refreshes the tab, so the family member must still be in the data.
    fixture.nativeElement.querySelector('mat-expansion-panel-header').click();
    fixture.detectChanges();

    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(names()).toEqual([
      'Anita Patel',
      'Kiran Patel'
    ]);
  });
});
