/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { OrganizationService } from '../organization.service';
import { LoanOriginatorsComponent } from './loan-originators.component';

describe('LoanOriginatorsComponent', () => {
  let fixture: ComponentFixture<LoanOriginatorsComponent>;
  let dialogResult: { delete: boolean } | undefined;
  let organizationService: { deleteLoanOriginator: jest.Mock; getLoanOriginators: jest.Mock };

  const originators = [
    {
      id: 1,
      externalId: 'orig-001',
      name: 'City Motors',
      status: 'ACTIVE',
      originatorType: { id: 1, name: 'Merchant' },
      channelType: { id: 5, name: 'Online' }
    },
    {
      id: 2,
      externalId: 'orig-002',
      name: 'Green Valley Agents',
      status: 'ACTIVE',
      originatorType: { id: 2, name: 'Broker' },
      channelType: { id: 6, name: 'Branch' }
    },
    { id: 3, externalId: 'orig-003', name: 'Partner Bank', status: 'PENDING' }
  ];

  beforeEach(async () => {
    dialogResult = undefined;
    organizationService = {
      deleteLoanOriginator: jest.fn(() => of({ resourceId: 1 })),
      getLoanOriginators: jest.fn(() => of(originators.slice(1)))
    };

    await TestBed.configureTestingModule({
      imports: [
        LoanOriginatorsComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ loanOriginatorsData: originators }) } },
        { provide: OrganizationService, useValue: organizationService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResult) }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);

    fixture = TestBed.createComponent(LoanOriginatorsComponent);
    fixture.detectChanges();
  });

  function names(): string[] {
    return Array.from<Element>(fixture.nativeElement.querySelectorAll('td.mat-column-name')).map((cell) =>
      cell.textContent.trim()
    );
  }

  function clickHeader(column: string): void {
    fixture.nativeElement.querySelector(`th.mat-column-${column} .mat-sort-header-container`).click();
    fixture.detectChanges();
  }

  function filterBy(text: string): string[] {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keyup'));
    fixture.detectChanges();
    return names();
  }

  function clickDelete(): void {
    fixture.nativeElement.querySelector('td.mat-column-actions button').click();
    fixture.detectChanges();
  }

  it.each([
    'originatorType',
    'channelType'
  ])('sorts %s by the name shown in the table', (column) => {
    clickHeader(column);
    expect(names()).toEqual([
      'Partner Bank',
      'Green Valley Agents',
      'City Motors'
    ]);

    clickHeader(column);
    expect(names()).toEqual([
      'City Motors',
      'Green Valley Agents',
      'Partner Bank'
    ]);
  });

  it('finds originators by the type names shown in the table', () => {
    expect(filterBy('Broker')).toEqual(['Green Valley Agents']);
    expect(filterBy('online')).toEqual(['City Motors']);
    expect(filterBy('object')).toEqual([]);
  });

  it('still finds originators by name, external id and status', () => {
    expect(filterBy('city')).toEqual(['City Motors']);
    expect(filterBy('orig-002')).toEqual(['Green Valley Agents']);
    expect(filterBy('pending')).toEqual(['Partner Bank']);
  });

  it('does not open the originator when Delete is clicked', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl');

    clickDelete();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('deletes nothing when the dialog is dismissed', () => {
    clickDelete();

    expect(organizationService.deleteLoanOriginator).not.toHaveBeenCalled();
    expect(names()).toHaveLength(3);
  });

  it('reloads the table after a delete and keeps the filter', () => {
    dialogResult = { delete: true };
    filterBy('active');

    clickDelete();

    expect(organizationService.deleteLoanOriginator).toHaveBeenCalledWith(1);
    expect(names()).toEqual(['Green Valley Agents']);
  });
});
