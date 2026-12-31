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
import { LoanRate } from 'app/shared/loan/loan-rates/loan-rate';
import { ProductsService } from '../products.service';

/**
 * Loan Rates component.
 */
@Component({
  selector: 'mifosx-loan-rates',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanRatesComponent {
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<LoanRate> = {
    title: 'labels.heading.Loan Rates',
    description: 'labels.text.Loan rates usage',
    icon: 'percent',
    load: () => this.productsService.getLoanRates(),
    create: { label: 'labels.buttons.Create Loan Rate', permission: 'CREATE_RATE' },
    editPermission: 'UPDATE_RATE',
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (rate) => rate.name },
      {
        id: 'percentage',
        label: 'labels.inputs.Percentage',
        value: (rate) => this.format.percent(rate.percentage),
        sortBy: (rate) => Number(rate.percentage)
      },
      this.format.statusColumn((rate) => this.status(rate))
    ],
    filters: [this.format.statusFilter((rate) => this.status(rate))],
    details: (rate) => [
      {
        title: 'labels.heading.Details',
        items: [{ label: 'labels.inputs.Percentage', value: this.format.percent(rate.percentage) }]
      }
    ]
  };

  private status(rate: LoanRate): ListBadge {
    return rate.active ? 'active' : 'inactive';
  }
}
