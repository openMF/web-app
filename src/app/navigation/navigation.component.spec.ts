/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { CenterNavigationComponent } from './center-navigation/center-navigation.component';
import { ClientNavigationComponent } from './client-navigation/client-navigation.component';
import { GroupNavigationComponent } from './group-navigation/group-navigation.component';
import { NavigationComponent } from './navigation.component';
import { NavigationService } from './navigation.service';
import { OfficeNavigationComponent } from './office-navigation/office-navigation.component';
import { StaffNavigationComponent } from './staff-navigation/staff-navigation.component';

describe('NavigationComponent', () => {
  let answers: Record<string, Subject<any>>;
  let fixture: ComponentFixture<NavigationComponent>;

  /** The lists on the left that the user can pick from, in order. */
  const lists = () =>
    Array.from(fixture.nativeElement.querySelectorAll('mat-label'), (label: HTMLElement) => label.textContent.trim());

  /** The details on the right. */
  const details = () => fixture.nativeElement.querySelector('.flex-48:last-child mat-card > *');

  /** Fineract answers while the user does nothing on the page. */
  const answer = (request: string, data: any) => {
    fixture.detectChanges();
    answers[request].next(data);
    fixture.detectChanges();
  };

  beforeEach(() => {
    answers = {};
    const request = (name: string) => () => (answers[name] = new Subject<any>());
    TestBed.configureTestingModule({
      imports: [
        NavigationComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ offices: [{ id: 1, name: 'Head Office' }] }) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: NavigationService,
          useValue: {
            getEmployees: request('employees'),
            getCentersFromStaffId: request('centers'),
            getCenter: request('center'),
            getCenterAccounts: request('centerAccounts'),
            getCenterSummary: request('centerSummary'),
            getGroup: request('group'),
            getGroupAccounts: request('groupAccounts'),
            getClient: request('client'),
            getClientAccounts: request('clientAccounts')
          }
        }
      ]
    });
    // Only the lists are under test, so the details on the right stay plain tags.
    TestBed.overrideComponent(NavigationComponent, {
      remove: {
        imports: [
          OfficeNavigationComponent,
          StaffNavigationComponent,
          CenterNavigationComponent,
          GroupNavigationComponent,
          ClientNavigationComponent
        ]
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] }
    });
    fixture = TestBed.createComponent(NavigationComponent);
    fixture.detectChanges();
  });

  it('shows the next list and the details as soon as each answer arrives', () => {
    const page = fixture.componentInstance;

    page.officeSelector.setValue(1);
    answer('employees', [{ id: 2, displayName: 'Amber' }]);
    expect(lists()).toEqual([
      'labels.inputs.Office',
      'Officer'
    ]);

    page.employeeSelector.setValue(2);
    answer('centers', [{ id: 3, name: 'Birch Center' }]);
    expect(lists()).toEqual([
      'labels.inputs.Office',
      'Officer',
      'Center'
    ]);

    page.centerSelector.setValue(3);
    answer('center', { id: 3, groupMembers: [{ id: 4, name: 'Members' }] });
    expect(lists()).toEqual([
      'labels.inputs.Office',
      'Officer',
      'Center',
      'Group'
    ]);

    page.groupSelector.setValue(4);
    answer('group', { id: 4, clientMembers: [{ id: 5, displayName: 'Asha' }] });
    expect(lists()).toEqual([
      'labels.inputs.Office',
      'Officer',
      'Center',
      'Group',
      'Client'
    ]);

    page.clientSelector.setValue(5);
    answer('client', { id: 5 });
    expect(details().localName).toBe('mifosx-client-navigation');

    answer('clientAccounts', { loanAccounts: [] });
    expect(details().clientAccountsData).toEqual({ loanAccounts: [] });
  });
});
