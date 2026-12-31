/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../organization.service';
import { LoanProvisioningCriteriaComponent } from './loan-provisioning-criteria.component';

const CRITERIAS = [{ criteriaId: 3, criteriaName: 'Default', createdBy: 'mifos' }];

describe('LoanProvisioningCriteriaComponent', () => {
  const enableRBAC = environment.productionModeEnableRBAC;
  const create = (permissions?: string[]) =>
    createListPage(
      LoanProvisioningCriteriaComponent,
      [
        { provide: OrganizationService, useValue: { getProvisioningCriterias: () => of(CRITERIAS) } }
      ],
      permissions
    );

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  it.each([
    { permission: 'CREATE_PROVISIONCRITERIA', canCreate: true, canEdit: false },
    { permission: 'UPDATE_PROVISIONCRITERIA', canCreate: false, canEdit: true },
    { permission: 'DELETE_PROVISIONCRITERIA', canCreate: false, canEdit: false },
    { permission: 'READ_PROVISIONCRITERIA', canCreate: false, canEdit: false },
    { permission: 'ALL_FUNCTIONS', canCreate: true, canEdit: true }
  ])('shows only the actions allowed by $permission', ({ permission, canCreate, canEdit }) => {
    environment.productionModeEnableRBAC = true;
    const page = create([permission]);

    expect(Boolean(page.button('labels.buttons.Create Provisioning Criteria'))).toBe(canCreate);
    expect(Boolean(page.button('labels.buttons.Edit Default'))).toBe(canEdit);
  });

  it('shows the criteria', () => {
    const page = create();
    expect(page.rows()).toEqual([[
        'Default',
        'mifos'
      ]]);
    page.select('Default');
    expect(page.details()).toEqual(['labels.inputs.Created By: mifos']);
  });

  it('opens criteria by their criteria ID', () => {
    const page = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.click(page.button('labels.buttons.Edit Default'));
    expect(String(navigate.mock.calls[0][0])).toBe('/3/edit');
  });
});
