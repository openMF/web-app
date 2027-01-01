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

import { CreateLoanProvisioningCriteriaComponent } from './create-loan-provisioning-criteria.component';
import { OrganizationService } from '../../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

interface DefinitionItem {
  categoryId: number;
  categoryName: string;
  minAge?: number;
  maxAge?: number;
  liabilityAccount?: string;
  expenseAccount?: string;
  provisioningPercentage?: number;
}

describe('CreateLoanProvisioningCriteriaComponent', () => {
  let component: CreateLoanProvisioningCriteriaComponent;
  let dialogStub: { open: jest.Mock };

  const createDefinitions = (): DefinitionItem[] => [
    {
      categoryId: 1,
      categoryName: 'STANDARD'
    },
    {
      categoryId: 2,
      categoryName: 'SUB-STANDARD'
    }
  ];

  const createTemplate = () => ({
    definitions: createDefinitions(),
    glAccounts: [
      { id: '10', name: 'Provision Liability', type: { value: 'LIABILITY' } },
      { id: '20', name: 'Provision Expense', type: { value: 'EXPENSE' } }
    ],
    loanProducts: [] as { id: number; name: string; includeInBorrowerCycle: boolean }[]
  });

  beforeEach(() => {
    dialogStub = { open: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: MatDialog, useValue: dialogStub },
        { provide: OrganizationService, useValue: { createProvisioningCriteria: jest.fn(() => of({})) } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ loanProvisioningCriteriaTemplate: createTemplate() })
          }
        }
      ]
    });

    component = TestBed.runInInjectionContext(() => new CreateLoanProvisioningCriteriaComponent());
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
      expect(component.isDefinitionValid[targetDefinition.categoryName]).toBeUndefined();
    });

    it('updates the definition and marks it valid when dialog returns form data', () => {
      const targetDefinition = component.definitions[0];
      const untouchedDefinition = component.definitions[1];
      const previousArrayRef = component.definitions;

      dialogStub.open.mockReturnValue({
        afterClosed: () =>
          of({
            data: {
              value: {
                minAge: 0,
                maxAge: 30,
                provisioningPercentage: 5,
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
        maxAge: 30,
        provisioningPercentage: 5,
        liabilityAccount: '10',
        expenseAccount: '20'
      });
      expect(component.definitions[1]).toBe(untouchedDefinition);
      expect(component.isDefinitionValid['STANDARD']).toBe(true);
    });
  });
});
