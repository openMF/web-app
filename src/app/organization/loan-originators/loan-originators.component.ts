/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

/** Custom Imports */
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat } from 'app/shared/list-page/list-page-format';
import { ListBadge, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { LoanOriginator } from 'app/loans/models/loan-account.model';
import { OrganizationService } from '../organization.service';

/**
 * Loan Originators component.
 */
@Component({
  selector: 'mifosx-loan-originators',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanOriginatorsComponent {
  private organizationService = inject(OrganizationService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<LoanOriginator> = {
    title: 'labels.heading.Loan Originators',
    icon: 'user-tie',
    load: () => this.organizationService.getLoanOriginators(),
    create: { label: 'labels.text.Create Loan Originator', permission: 'CREATE_LOAN_ORIGINATOR' },
    editPermission: 'UPDATE_LOAN_ORIGINATOR',
    delete: {
      label: 'labels.inputs.Loan Originator',
      permission: 'DELETE_LOAN_ORIGINATOR',
      run: (originator) => this.organizationService.deleteLoanOriginator(originator.id)
    },
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (originator) => originator.name },
      {
        id: 'externalId',
        label: 'labels.inputs.External Id',
        value: (originator) => originator.externalId ?? '',
        hideWithDetails: true
      },
      {
        id: 'originatorType',
        label: 'labels.inputs.Originator Type',
        value: (originator) => originator.originatorType?.name ?? ''
      },
      {
        id: 'channelType',
        label: 'labels.inputs.Channel Type',
        value: (originator) => originator.channelType?.name ?? '',
        hideWithDetails: true
      },
      this.format.statusColumn((originator) => this.status(originator))
    ],
    filters: [
      {
        id: 'originatorType',
        label: 'labels.inputs.Originator Type',
        kind: 'select',
        value: (originator) => originator.originatorType?.name ?? ''
      },
      this.format.statusFilter(
        (originator) => this.status(originator),
        [
          'active',
          'pending',
          'inactive'
        ]
      )
    ],
    details: (originator) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Id', value: String(originator.id) },
          { label: 'labels.inputs.External Id', value: originator.externalId, copy: true },
          { label: 'labels.inputs.Originator Type', value: originator.originatorType?.name },
          { label: 'labels.inputs.Channel Type', value: originator.channelType?.name }
        ]
      }
    ]
  };

  private status(originator: LoanOriginator): ListBadge {
    switch (originator.status) {
      case 'ACTIVE':
        return 'active';
      case 'PENDING':
        return 'pending';
      default:
        return 'inactive';
    }
  }
}
