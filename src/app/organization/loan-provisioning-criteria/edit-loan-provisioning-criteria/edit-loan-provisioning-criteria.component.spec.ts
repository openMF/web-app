/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed, fakeAsync, flush } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { OrganizationService } from '../../organization.service';
import { EditLoanProvisioningCriteriaComponent } from './edit-loan-provisioning-criteria.component';

describe('EditLoanProvisioningCriteriaComponent', () => {
  let component: EditLoanProvisioningCriteriaComponent;
  let dialogOpen: jest.Mock;

  const initialDefinition = {
    categoryId: 1,
    categoryName: 'Standard',
    minAge: 0,
    maxAge: 30,
    provisioningPercentage: 1,
    liabilityAccount: '10',
    expenseAccount: '20'
  };

  beforeEach(() => {
    dialogOpen = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        EditLoanProvisioningCriteriaComponent,
        FormBuilder,
        { provide: MatDialog, useValue: { open: dialogOpen } },
        { provide: OrganizationService, useValue: {} },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              loanProvisioningCriteriaAndTemplate: {
                criteriaName: 'Default Criteria',
                definitions: [initialDefinition],
                loanProducts: [],
                selectedLoanProducts: [],
                glAccounts: [
                  { id: 10, name: 'Provision Liability', type: { value: 'LIABILITY' } },
                  { id: 20, name: 'Provision Expense', type: { value: 'EXPENSE' } }
                ]
              }
            })
          }
        }
      ]
    });
    component = TestBed.inject(EditLoanProvisioningCriteriaComponent);
  });

  it('ignores dialog dismiss with undefined', fakeAsync(() => {
    dialogOpen.mockReturnValue({ afterClosed: () => of(undefined) });

    component.editDefinition(initialDefinition);
    flush();

    expect(component.definitions).toEqual([initialDefinition]);
  }));

  it('ignores dialog cancel with empty string', fakeAsync(() => {
    dialogOpen.mockReturnValue({ afterClosed: () => of('') });

    component.editDefinition(initialDefinition);
    flush();

    expect(component.definitions).toEqual([initialDefinition]);
  }));

  it('updates the definition when confirmed', () => {
    const updatedValue = {
      minAge: 1,
      maxAge: 60,
      provisioningPercentage: 5,
      liabilityAccount: '10',
      expenseAccount: '20'
    };
    dialogOpen.mockReturnValue({ afterClosed: () => of({ data: { value: updatedValue } }) });

    component.editDefinition(initialDefinition);

    expect(component.definitions).toEqual([
      {
        ...initialDefinition,
        ...updatedValue
      }
    ]);
  });
});
