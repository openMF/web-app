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

/** A collateral product, as Fineract returns it. */
interface Collateral extends ListItem {
  name: string;
  quality: string;
  basePrice: number;
  pctToBase: number;
  unitType: string;
  currency: string;
}

/**
 * Collaterals component.
 */
@Component({
  selector: 'mifosx-collaterals',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollateralsComponent {
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<Collateral> = {
    title: 'labels.text.Collaterals',
    icon: 'shield-alt',
    load: () => this.productsService.getCollaterals(),
    create: { label: 'labels.text.Create Collateral', permission: 'CREATE_COLLATERAL_PRODUCT' },
    editPermission: 'UPDATE_COLLATERAL_PRODUCT',
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (collateral) => collateral.name },
      { id: 'quality', label: 'labels.inputs.Type/Quality', value: (collateral) => collateral.quality },
      {
        id: 'basePrice',
        label: 'labels.inputs.Base Price',
        value: (collateral) => this.format.amount(collateral.basePrice, collateral.currency),
        sortBy: (collateral) => Number(collateral.basePrice)
      },
      {
        id: 'basePercentage',
        label: 'labels.inputs.Base Percentage',
        value: (collateral) => this.format.percent(collateral.pctToBase),
        sortBy: (collateral) => Number(collateral.pctToBase)
      },
      {
        id: 'unitType',
        label: 'labels.inputs.Unit Type',
        value: (collateral) => collateral.unitType,
        hideWithDetails: true
      }
    ],
    filters: [
      { id: 'currency', label: 'labels.inputs.Currency', kind: 'select', value: (collateral) => collateral.currency }
    ],
    details: (collateral) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Type/Quality', value: collateral.quality },
          { label: 'labels.inputs.Base Price', value: this.format.amount(collateral.basePrice) },
          { label: 'labels.inputs.Currency', value: collateral.currency },
          { label: 'labels.inputs.Base Percentage', value: this.format.percent(collateral.pctToBase) },
          { label: 'labels.inputs.Unit Type', value: collateral.unitType }
        ]
      }
    ]
  };
}
