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
import { Breach } from '../../models/loan-product.model';

/**
 * Breach Configuration component.
 */
@Component({
  selector: 'mifosx-breach-configuration',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BreachConfigurationComponent {
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<Breach> = {
    title: 'labels.heading.Breach Configuration',
    icon: 'exclamation-triangle',
    load: () => this.productsService.getWorkingCapitalBreaches(),
    create: { label: 'labels.text.Create Breach', permission: 'CREATE_WORKINGCAPITALBREACH' },
    editPermission: 'UPDATE_WORKINGCAPITALBREACH',
    delete: {
      label: 'labels.inputs.Breach',
      permission: 'DELETE_WORKINGCAPITALBREACH',
      run: (breach) => this.productsService.deleteWrokingCapitalBreach(breach.id)
    },
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (breach) => breach.name },
      {
        id: 'breachFrequency',
        label: 'labels.inputs.Frequency',
        value: (breach) => this.frequency(breach),
        sortBy: (breach) => breach.breachFrequency
      },
      {
        id: 'breachAmountCalculationType',
        label: 'labels.inputs.Calculation Type',
        value: (breach) => this.calculationType(breach.breachAmountCalculationType?.code)
      },
      {
        id: 'breachAmount',
        label: 'labels.inputs.Amount',
        value: (breach) => this.format.amount(breach.breachAmount),
        sortBy: (breach) => Number(breach.breachAmount),
        searchBy: (breach) => breach.breachAmount
      }
    ],
    filters: [
      {
        id: 'calculationType',
        label: 'labels.inputs.Calculation Type',
        kind: 'chips',
        value: (breach) => breach.breachAmountCalculationType?.code,
        optionLabel: (code) => this.calculationType(code)
      }
    ],
    details: (breach) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Id', value: String(breach.id) },
          { label: 'labels.inputs.Frequency', value: this.frequency(breach) },
          {
            label: 'labels.inputs.Calculation Type',
            value: this.calculationType(breach.breachAmountCalculationType?.code)
          },
          { label: 'labels.inputs.Amount', value: this.format.amount(breach.breachAmount) }
        ]
      }
    ]
  };

  /** Name of a calculation type. `FLAT` is a fixed amount, which some languages translate differently from `Flat`. */
  private calculationType(code: string | null | undefined): string {
    return code ? this.format.translate(`labels.catalogs.${code}`) : '';
  }

  /** How often a breach is checked, such as "30 Days". */
  private frequency(breach: Breach): string {
    return `${breach.breachFrequency} ${this.format.catalog(breach.breachFrequencyType?.code)}`;
  }
}
