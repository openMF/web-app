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
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { ProductsService } from '../products.service';

/** A tax group, as Fineract returns it. */
interface TaxGroup extends ListItem {
  name: string;
  taxAssociations?: { taxComponent: { name: string }; startDate: number[]; endDate?: number[] }[];
}

/**
 * Manage Tax Groups component.
 */
@Component({
  selector: 'mifosx-manage-tax-groups',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageTaxGroupsComponent {
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<TaxGroup> = {
    title: 'labels.heading.Manage Tax Groups',
    icon: 'sitemap',
    load: () => this.productsService.getTaxGroups(),
    create: { label: 'labels.buttons.Create Tax Groups', permission: 'CREATE_TAXGROUP' },
    editPermission: 'UPDATE_TAXGROUP',
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (taxGroup) => taxGroup.name },
      {
        id: 'taxComponents',
        label: 'labels.inputs.Tax Components',
        value: (taxGroup) => (taxGroup.taxAssociations ?? []).map(({ taxComponent }) => taxComponent.name).join(', '),
        hideWithDetails: true
      }
    ],
    details: (taxGroup) =>
      (taxGroup.taxAssociations ?? []).map(({ taxComponent, startDate, endDate }) => ({
        title: 'labels.inputs.Tax Component',
        items: [
          { label: 'labels.inputs.Name', value: taxComponent.name },
          { label: 'labels.inputs.Start Date', value: this.format.date(startDate) },
          { label: 'labels.inputs.End Date', value: this.format.date(endDate) }
        ]
      }))
  };
}
