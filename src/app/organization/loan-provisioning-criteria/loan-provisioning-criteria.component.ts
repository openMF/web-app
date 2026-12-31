/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Imports */
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS } from 'app/shared/list-page/list-page-format';
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { OrganizationService } from '../organization.service';

/** Fineract calls the ID of these criteria `criteriaId`. */
interface ProvisioningCriteria extends ListItem {
  criteriaId: number;
  criteriaName: string;
  createdBy?: string;
}

/**
 * Loan Provisioning Criteria component.
 */
@Component({
  selector: 'mifosx-loan-provisioning-criteria',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanProvisioningCriteriaComponent {
  private organizationService = inject(OrganizationService);

  readonly config: ListPageConfig<ProvisioningCriteria> = {
    title: 'labels.heading.Loan Provisioning Criteria',
    icon: 'tasks',
    load: () =>
      this.organizationService
        .getProvisioningCriterias()
        .pipe(
          map((criterias: Omit<ProvisioningCriteria, 'id'>[]) =>
            criterias.map((criteria) => ({ ...criteria, id: criteria.criteriaId }))
          )
        ),
    create: { label: 'labels.buttons.Create Provisioning Criteria', permission: 'CREATE_PROVISIONCRITERIA' },
    editPermission: 'UPDATE_PROVISIONCRITERIA',
    columns: [
      { id: 'criteriaName', label: 'labels.inputs.name', value: (criteria) => criteria.criteriaName },
      { id: 'createdBy', label: 'labels.inputs.Created By', value: (criteria) => criteria.createdBy ?? '' }
    ],
    filters: [
      {
        id: 'createdBy',
        label: 'labels.inputs.Created By',
        kind: 'select',
        value: (criteria) => criteria.createdBy ?? ''
      }
    ],
    details: (criteria) => [
      {
        title: 'labels.heading.Details',
        items: [{ label: 'labels.inputs.Created By', value: criteria.createdBy }]
      }
    ]
  };
}
