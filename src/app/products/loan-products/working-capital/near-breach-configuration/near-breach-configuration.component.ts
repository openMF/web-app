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
import { ListPageConfig } from 'app/shared/list-page/list-page.model';
import { ProductsService } from 'app/products/products.service';
import { NearBreach } from '../../models/loan-product.model';

/**
 * Near Breach Configuration component.
 */
@Component({
  selector: 'mifosx-near-breach-configuration',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NearBreachConfigurationComponent {
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<NearBreach> = {
    title: 'labels.heading.Near Breach Configuration',
    icon: 'exclamation-circle',
    load: () => this.productsService.getWorkingCapitalNearBreaches(),
    create: { label: 'labels.text.Create Near Breach', permission: 'CREATE_WORKINGCAPITALNEARBREACH' },
    editPermission: 'UPDATE_WORKINGCAPITALNEARBREACH',
    delete: {
      label: 'labels.inputs.Near Breach',
      permission: 'DELETE_WORKINGCAPITALNEARBREACH',
      run: (nearBreach) => this.productsService.deleteWrokingCapitalNearBreach(nearBreach.id)
    },
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (nearBreach) => nearBreach.name },
      {
        id: 'frequency',
        label: 'labels.inputs.Frequency',
        value: (nearBreach) => this.frequency(nearBreach),
        sortBy: (nearBreach) => nearBreach.frequency
      },
      {
        id: 'threshold',
        label: 'labels.inputs.Percentage',
        value: (nearBreach) => this.format.percent(nearBreach.threshold),
        sortBy: (nearBreach) => Number(nearBreach.threshold)
      }
    ],
    details: (nearBreach) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Id', value: String(nearBreach.id) },
          { label: 'labels.inputs.Frequency', value: this.frequency(nearBreach) },
          { label: 'labels.inputs.Percentage', value: this.format.percent(nearBreach.threshold) }
        ]
      }
    ]
  };

  /** How often a near breach is checked, such as "30 Days". */
  private frequency(nearBreach: NearBreach): string {
    return `${nearBreach.frequency} ${this.format.catalog(nearBreach.frequencyType?.code)}`;
  }
}
