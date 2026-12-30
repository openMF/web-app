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
import { LIST_PAGE_FORMAT_PROVIDERS } from 'app/shared/list-page/list-page-format';
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { ProductsService } from '../../products.service';

interface DelinquencyRange extends ListItem {
  classification: string;
  minimumAgeDays: number;
  maximumAgeDays?: number;
}

/**
 * Delinquency Ranges component.
 */
@Component({
  selector: 'mifosx-delinquency-range',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DelinquencyRangeComponent {
  private productsService = inject(ProductsService);

  readonly config: ListPageConfig<DelinquencyRange> = {
    title: 'labels.heading.Delinquency Ranges',
    icon: 'clock',
    load: () => this.productsService.getDelinquencyRanges(),
    create: { label: 'labels.text.Create Delinquency Range', permission: 'CREATE_DELINQUENCY_RANGE' },
    editPermission: 'UPDATE_DELINQUENCY_RANGE',
    columns: [
      { id: 'classification', label: 'labels.inputs.Classification', value: (range) => range.classification },
      {
        id: 'minimumAgeDays',
        label: 'labels.inputs.Days From',
        value: (range) => this.days(range.minimumAgeDays),
        sortBy: (range) => range.minimumAgeDays
      },
      {
        id: 'maximumAgeDays',
        label: 'labels.inputs.Days Till',
        value: (range) => this.days(range.maximumAgeDays),
        // The last range has no end.
        sortBy: (range) => range.maximumAgeDays ?? Infinity
      }
    ],
    details: (range) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Days From', value: this.days(range.minimumAgeDays) },
          { label: 'labels.inputs.Days Till', value: this.days(range.maximumAgeDays) }
        ]
      }
    ]
  };

  private days(value: number | null | undefined): string {
    return value == null ? '' : String(value);
  }
}
