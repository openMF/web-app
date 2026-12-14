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
import { CreateHookComponent } from './create-hook.component';

describe('CreateHookComponent', () => {
  let component: CreateHookComponent;
  let fixture: ComponentFixture<CreateHookComponent>;
  const dialog = { open: jest.fn(() => ({ afterClosed: () => of({ delete: true }) })) };

  beforeEach(async () => {
    const events = [
      { entityName: 'SAVINGSACCOUNT', actionName: 'ACTIVATE' },
      { entityName: 'CLIENT', actionName: 'CREATE' }
    ];
    await TestBed.configureTestingModule({
      imports: [
        CreateHookComponent,
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ hooksTemplate: {} }) } },
        { provide: SystemService, useValue: {} },
        { provide: MatDialog, useValue: dialog },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faPlus, faTrash);

    fixture = TestBed.createComponent(CreateHookComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.eventsData.push(...events);
    component.dataSource.data = component.eventsData;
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
