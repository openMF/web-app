/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SystemService } from '../../system.service';
import { EditHookComponent } from './edit-hook.component';

describe('EditHookComponent', () => {
  let component: EditHookComponent;
  let fixture: ComponentFixture<EditHookComponent>;
  const dialog = { open: jest.fn(() => ({ afterClosed: () => of({ delete: true }) })) };

  beforeEach(async () => {
    const events = [
      { entityName: 'SAVINGSACCOUNT', actionName: 'ACTIVATE' },
      { entityName: 'CLIENT', actionName: 'CREATE' }
    ];
    await TestBed.configureTestingModule({
      imports: [
        EditHookComponent,
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ hooksTemplate: {}, hook: { name: 'Web', displayName: 'Test', config: [
                  { fieldValue: 'json' },
                  { fieldValue: 'url' }
                ], events } })
          }
        },
        { provide: SystemService, useValue: {} },
        { provide: MatDialog, useValue: dialog },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faPlus, faTrash);

    fixture = TestBed.createComponent(EditHookComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it.each([
    'entityName',
    'actionName'
  ])('deletes the clicked event when sorted by %s', (column) => {
    component.sort.sort({ id: column, start: 'asc', disableClear: false });
    fixture.detectChanges();

    const firstRow: HTMLElement = fixture.nativeElement.querySelector('tr[mat-row]');
    const clicked = firstRow.querySelector('td').textContent.trim();
    firstRow.querySelector('button').click();

    expect(component.eventsData.map((event) => event.entityName)).not.toContain(clicked);
    expect(component.eventsData).toHaveLength(1);
  });
});
