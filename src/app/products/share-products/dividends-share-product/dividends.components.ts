/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Imports */
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat, dateTime } from 'app/shared/list-page/list-page-format';
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { ProductsService } from '../../products.service';

interface Dividend extends ListItem {
  productData?: { name: string };
  dividendPeriodStartDate?: string | number[];
  dividendPeriodEndDate?: string | number[];
  amount?: number;
  status?: { code: string; value: string };
}

/** Status of a dividend that was paid to the shareholders. */
const POSTED = 'shareAccountDividendStatusType.posted';

/**
 * Dividends component.
 */
@Component({
  selector: 'mifosx-dividends-share-product',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ShareProductsDividendsComponent {
  private route = inject(ActivatedRoute);
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<Dividend> = {
    title: 'labels.inputs.Dividends',
    icon: 'coins',
    load: () =>
      this.productsService
        .getDividends(this.route.snapshot.paramMap.get('productId')!)
        .pipe(map((page: { pageItems: Dividend[] }) => page.pageItems)),
    create: { label: 'labels.buttons.Initiate Dividend', permission: 'CREATE_DIVIDEND_SHAREPRODUCT' },
    // The View page reads the status from the address, to offer to post the dividend.
    viewLink: (dividend) => ({ path: [dividend.id], queryParams: { status: dividend.status?.value } }),
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (dividend) => dividend.productData?.name ?? '' },
      {
        id: 'dividendPeriodStartDate',
        label: 'labels.inputs.Dividend Period Start Date',
        value: (dividend) => this.format.date(dividend.dividendPeriodStartDate),
        sortBy: (dividend) => dateTime(dividend.dividendPeriodStartDate)
      },
      {
        id: 'dividendPeriodEndDate',
        label: 'labels.inputs.Dividend Period End Date',
        value: (dividend) => this.format.date(dividend.dividendPeriodEndDate),
        sortBy: (dividend) => dateTime(dividend.dividendPeriodEndDate)
      },
      {
        id: 'amount',
        label: 'labels.inputs.Amount',
        value: (dividend) => this.format.amount(dividend.amount),
        sortBy: (dividend) => Number(dividend.amount),
        searchBy: (dividend) => dividend.amount
      },
      {
        id: 'status',
        label: 'labels.inputs.Status',
        value: (dividend) => dividend.status?.value ?? '',
        badge: (dividend) => (dividend.status?.code === POSTED ? 'active' : 'pending')
      }
    ],
    filters: [
      { id: 'status', label: 'labels.inputs.Status', kind: 'chips', value: (dividend) => dividend.status?.value ?? '' }
    ],
    details: (dividend) => [
      {
        title: 'labels.heading.Details',
        items: [
          {
            label: 'labels.inputs.Dividend Period Start Date',
            value: this.format.date(dividend.dividendPeriodStartDate)
          },
          { label: 'labels.inputs.Dividend Period End Date', value: this.format.date(dividend.dividendPeriodEndDate) },
          { label: 'labels.inputs.Amount', value: this.format.amount(dividend.amount) }
        ]
      }
    ]
  };
}
