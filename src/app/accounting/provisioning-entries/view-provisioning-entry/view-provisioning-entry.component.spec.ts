/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom, of } from 'rxjs';
import { skip } from 'rxjs/operators';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { AccountingService } from '../../accounting.service';
import { ViewProvisioningEntryComponent } from './view-provisioning-entry.component';

describe('ViewProvisioningEntryComponent', () => {
  let component: ViewProvisioningEntryComponent;
  let fixture: ComponentFixture<ViewProvisioningEntryComponent>;

  const offices = [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'Branch Office' }
  ];
  const provisioningCategories = [
    { id: 1, categoryName: 'STANDARD' },
    { id: 2, categoryName: 'SUB-STANDARD' },
    { id: 3, categoryName: 'LOSS' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ViewProvisioningEntryComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        // Needed by the dateFormat pipe that shows the Created On date (WEB-1802).
        DatePipe,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: AccountingService, useValue: { createProvisioningJournalEntries: jest.fn() } },
        {
          provide: ActivatedRoute,
          // Same keys as the provisioning entry route in accounting-routing.module.ts.
          useValue: {
            data: of({
              provisioningEntry: { id: 3, journalEntry: false, createdUser: 'mifos', reservedAmount: 250 },
              provisioningEntryEntries: { pageItems: [] },
              office: offices,
              loanProducts: [{ id: 1, name: 'Personal Loan' }],
              provisioningCategories
            })
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ViewProvisioningEntryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should suggest every office and provisioning category before anything is typed', async () => {
    expect(await firstValueFrom(component.filteredOfficeData)).toEqual(offices);
    expect(await firstValueFrom(component.filteredProvisioningCategoryData)).toEqual(provisioningCategories);
  });

  it('should narrow the office suggestions to the typed name', async () => {
    const suggestions = firstValueFrom(component.filteredOfficeData.pipe(skip(1)));
    component.officeName.setValue('branch');
    expect(await suggestions).toEqual([{ id: 2, name: 'Branch Office' }]);
  });

  it('should narrow the provisioning category suggestions to the typed name', async () => {
    const suggestions = firstValueFrom(component.filteredProvisioningCategoryData.pipe(skip(1)));
    component.provisioningCategory.setValue('standard');
    expect(await suggestions).toEqual([
      { id: 1, categoryName: 'STANDARD' },
      { id: 2, categoryName: 'SUB-STANDARD' }
    ]);
  });
});
