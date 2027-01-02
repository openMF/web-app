/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { config, of } from 'rxjs';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

import { EditLoanProvisioningCriteriaComponent } from './edit-loan-provisioning-criteria.component';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';

interface DefinitionItem {
  categoryId: number;
  categoryName: string;
  minAge?: number;
  maxAge?: number;
  liabilityAccount?: string;
  expenseAccount?: string;
  provisioningPercentage?: number;
}

describe('EditLoanProvisioningCriteriaComponent', () => {
  let component: EditLoanProvisioningCriteriaComponent;
  let dialogStub: { open: jest.Mock };

  const createDefinitions = (): DefinitionItem[] => [
    {
      categoryId: 1,
      categoryName: 'STANDARD',
      minAge: 0,
      maxAge: 30,
      provisioningPercentage: 1,
      liabilityAccount: '10',
      expenseAccount: '20'
    },
    {
      categoryId: 2,
      categoryName: 'SUB-STANDARD',
      minAge: 31,
      maxAge: 90,
      provisioningPercentage: 10,
      liabilityAccount: '10',
      expenseAccount: '20'
    }
  ];

  const createCriteriaAndTemplate = () => ({
    criteriaId: 42,
    criteriaName: 'Default Criteria',
    definitions: createDefinitions(),
    loanProducts: [{ id: 1, name: 'Product A', includeInBorrowerCycle: false }],
    selectedLoanProducts: [{ id: 2, name: 'Product B', includeInBorrowerCycle: true }],
    glAccounts: [
      { id: '10', name: 'Provision Liability', type: { value: 'LIABILITY' } },
      { id: '20', name: 'Provision Expense', type: { value: 'EXPENSE' } }
    ]
  });

  beforeEach(() => {
    dialogStub = { open: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: MatDialog, useValue: dialogStub },
        { provide: OrganizationService, useValue: { updateProvisioningCriteria: jest.fn(() => of({})) } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ loanProvisioningCriteriaAndTemplate: createCriteriaAndTemplate() })
          }
        }
      ]
    });

    component = TestBed.runInInjectionContext(() => new EditLoanProvisioningCriteriaComponent());
    component.ngOnInit();
  });

  afterEach(() => {
    config.onUnhandledError = null;
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('editDefinition', () => {
    it.each<[
        string,
        undefined | null | Record<string, never>
      ]>([
      [
        'undefined (Escape or backdrop click)',
        undefined
      ],
      [
        'null',
        null
      ],
      [
        'an empty object without data',
        {}
      ]
    ])('does not throw or mutate definitions when dialog closes with %s', (_label, dismissResult) => {
      const unhandledErrors: unknown[] = [];
      config.onUnhandledError = (err: unknown) => {
        unhandledErrors.push(err);
      };
      jest.useFakeTimers();

      const originalDefinitions = component.definitions.map((d) => ({ ...d }));
      const targetDefinition = component.definitions[0];
      dialogStub.open.mockReturnValue({ afterClosed: () => of(dismissResult) });

      expect(() => component.editDefinition(targetDefinition)).not.toThrow();
      jest.runAllTimers();

      expect(unhandledErrors).toEqual([]);
      expect(component.definitions).toEqual(originalDefinitions);
    });

    it('updates the definition when dialog returns form data', () => {
      const targetDefinition = component.definitions[0];
      const untouchedDefinition = component.definitions[1];
      const previousArrayRef = component.definitions;

      dialogStub.open.mockReturnValue({
        afterClosed: () =>
          of({
            data: {
              value: {
                minAge: 0,
                maxAge: 60,
                provisioningPercentage: 15,
                liabilityAccount: '10',
                expenseAccount: '20'
              }
            }
          })
      });

      component.editDefinition(targetDefinition);

      expect(component.definitions).not.toBe(previousArrayRef);
      expect(component.definitions[0]).toEqual({
        categoryId: 1,
        categoryName: 'STANDARD',
        minAge: 0,
        maxAge: 60,
        provisioningPercentage: 15,
        liabilityAccount: '10',
        expenseAccount: '20'
      });
      expect(component.definitions[1]).toBe(untouchedDefinition);
    });
  });
});
