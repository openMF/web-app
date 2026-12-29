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
import { OrganizationService } from '../organization.service';
import { LoanProvisioningCriteriaComponent } from './loan-provisioning-criteria.component';

const CRITERIAS = [{ criteriaId: 3, criteriaName: 'Default', createdBy: 'mifos' }];

describe('LoanProvisioningCriteriaComponent', () => {
  const create = () =>
    createListPage(LoanProvisioningCriteriaComponent, [
      { provide: OrganizationService, useValue: { getProvisioningCriterias: () => of(CRITERIAS) } }
    ]);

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
