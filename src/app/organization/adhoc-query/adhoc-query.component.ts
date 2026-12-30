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
import { ListBadge, ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { OrganizationService } from '../organization.service';

interface AdhocQuery extends ListItem {
  name: string;
  query?: string;
  tableName?: string;
  email?: string;
  reportRunFrequency?: number;
  isActive: boolean;
  createdBy?: string;
}

/** How often a query runs, by the ID that Fineract gives it. */
const FREQUENCY_LABELS: Record<number, string> = {
  1: 'labels.inputs.Daily',
  2: 'labels.inputs.Weekly',
  3: 'labels.inputs.Monthly',
  4: 'labels.inputs.Yearly',
  5: 'labels.inputs.Custom'
};

/**
 * Adhoc Query component.
 */
@Component({
  selector: 'mifosx-adhoc-query',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdhocQueryComponent {
  private organizationService = inject(OrganizationService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<AdhocQuery> = {
    title: 'labels.text.Adhoc Query',
    icon: 'code',
    load: () => this.organizationService.getAdhocQueries(),
    create: { label: 'labels.buttons.Create AdHoc Query', permission: 'CREATE_ADHOC' },
    editPermission: 'UPDATE_ADHOC',
    columns: [
      { id: 'name', label: 'labels.inputs.name', value: (adhocQuery) => adhocQuery.name },
      {
        id: 'query',
        label: 'labels.inputs.SQL Query',
        value: (adhocQuery) => adhocQuery.query ?? '',
        hideWithDetails: true
      },
      { id: 'tableName', label: 'labels.inputs.Table Affected', value: (adhocQuery) => adhocQuery.tableName ?? '' },
      {
        id: 'email',
        label: 'labels.inputs.Email',
        value: (adhocQuery) => adhocQuery.email ?? '',
        hideWithDetails: true
      },
      {
        id: 'reportRunFrequency',
        label: 'labels.inputs.Report Run Frequency',
        value: (adhocQuery) => this.frequency(adhocQuery),
        sortBy: (adhocQuery) => adhocQuery.reportRunFrequency ?? 0
      },
      this.format.statusColumn((adhocQuery) => this.status(adhocQuery)),
      {
        id: 'createdBy',
        label: 'labels.inputs.Created By',
        value: (adhocQuery) => adhocQuery.createdBy ?? '',
        hideWithDetails: true
      }
    ],
    filters: [this.format.statusFilter((adhocQuery) => this.status(adhocQuery))],
    details: (adhocQuery) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.SQL Query', value: adhocQuery.query },
          { label: 'labels.inputs.Table Affected', value: adhocQuery.tableName },
          { label: 'labels.inputs.Email', value: adhocQuery.email },
          { label: 'labels.inputs.Report Run Frequency', value: this.frequency(adhocQuery) },
          { label: 'labels.inputs.Created By', value: adhocQuery.createdBy }
        ]
      }
    ]
  };

  private frequency(adhocQuery: AdhocQuery): string {
    const label = FREQUENCY_LABELS[adhocQuery.reportRunFrequency ?? 0];
    return label ? this.format.translate(label) : '';
  }

  private status(adhocQuery: AdhocQuery): ListBadge {
    return adhocQuery.isActive ? 'active' : 'inactive';
  }
}
