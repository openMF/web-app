/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../environments/environment';
import { OrganizationService } from '../organization.service';
import { CreateLoanProvisioningCriteriaComponent } from './create-loan-provisioning-criteria/create-loan-provisioning-criteria.component';
import { EditLoanProvisioningCriteriaComponent } from './edit-loan-provisioning-criteria/edit-loan-provisioning-criteria.component';
import { ViewLoanProvisioningCriteriaComponent } from './view-loan-provisioning-criteria/view-loan-provisioning-criteria.component';

describe('Loan provisioning criteria permissions', () => {
  function hasButton(element: HTMLElement, label: string): boolean {
    return Array.from(element.querySelectorAll('button')).some((button) => button.textContent.trim() === label);
  }

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  it.each([
    { permission: 'CREATE_PROVISIONCRITERIA', create: true, edit: false, remove: false },
    { permission: 'UPDATE_PROVISIONCRITERIA', create: false, edit: true, remove: false },
    { permission: 'DELETE_PROVISIONCRITERIA', create: false, edit: false, remove: true },
    { permission: 'READ_PROVISIONCRITERIA', create: false, edit: false, remove: false },
    { permission: 'ALL_FUNCTIONS', create: true, edit: true, remove: true }
  ])('limits form and detail actions to $permission', ({ permission, create, edit, remove }) => {
    environment.productionModeEnableRBAC = true;
    const criteria = { definitions: [], glAccounts: [], loanProducts: [], selectedLoanProducts: [] } as const;
    const data = of({
      loanProvisioningCriteria: criteria,
      loanProvisioningCriteriaTemplate: criteria,
      loanProvisioningCriteriaAndTemplate: criteria
    });
    TestBed.configureTestingModule({
      imports: [
        CreateLoanProvisioningCriteriaComponent,
        EditLoanProvisioningCriteriaComponent,
        ViewLoanProvisioningCriteriaComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [permission] }) } },
        { provide: OrganizationService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} },
        { provide: SettingsService, useValue: {} }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);

    const createForm = TestBed.createComponent(CreateLoanProvisioningCriteriaComponent);
    const editForm = TestBed.createComponent(EditLoanProvisioningCriteriaComponent);
    const details = TestBed.createComponent(ViewLoanProvisioningCriteriaComponent);
    createForm.detectChanges();
    editForm.detectChanges();
    details.detectChanges();

    expect(hasButton(createForm.nativeElement, 'labels.buttons.Submit')).toBe(create);
    expect(hasButton(editForm.nativeElement, 'labels.buttons.Submit')).toBe(edit);
    expect(hasButton(details.nativeElement, 'labels.buttons.Edit')).toBe(edit);
    expect(hasButton(details.nativeElement, 'labels.buttons.Delete')).toBe(remove);
  });
});
