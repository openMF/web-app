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
import { ProductsService } from '../products.service';

/** A loan product and the products that a client cannot have beside it. Fineract gives it no ID of its own. */
interface ProductMix extends ListItem {
  productId: number;
  productName: string;
  restrictedProducts?: { name: string }[];
}

/**
 * Products mix component.
 */
@Component({
  selector: 'mifosx-products-mix',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductsMixComponent {
  private productsService = inject(ProductsService);

  readonly config: ListPageConfig<ProductMix> = {
    title: 'labels.heading.Products Mix',
    icon: 'random',
    load: () =>
      this.productsService
        .getProductMixes()
        .pipe(
          map((productMixes: Omit<ProductMix, 'id'>[]) =>
            productMixes.map((productMix) => ({ ...productMix, id: productMix.productId }))
          )
        ),
    create: { label: 'labels.buttons.Add', permission: 'CREATE_PRODUCTMIX' },
    editPermission: 'UPDATE_PRODUCTMIX',
    columns: [
      { id: 'productName', label: 'labels.inputs.Product Name', value: (productMix) => productMix.productName },
      {
        id: 'restrictedProducts',
        label: 'labels.inputs.Restricted products',
        value: (productMix) => String(productMix.restrictedProducts?.length ?? 0),
        sortBy: (productMix) => productMix.restrictedProducts?.length ?? 0
      }
    ],
    details: (productMix) => [
      {
        title: 'labels.heading.Details',
        items: [
          {
            label: 'labels.inputs.Restricted products',
            value: productMix.restrictedProducts?.map((product) => product.name).join(', ')
          }
        ]
      }
    ]
  };
}
