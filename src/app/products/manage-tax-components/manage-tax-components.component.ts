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
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat, dateTime } from 'app/shared/list-page/list-page-format';
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { ProductsService } from '../products.service';

interface GlAccount {
  glCode: string;
  name: string;
}

/** A tax component, as Fineract returns it. The debit side is optional. */
interface TaxComponent extends ListItem {
  name: string;
  percentage: number;
  startDate: number[];
  debitAccountType?: { value: string };
  debitAccount?: GlAccount;
  creditAccountType?: { value: string };
  creditAccount?: GlAccount;
}

/**
 * Manage Tax Components component.
 */
@Component({
  selector: 'mifosx-manage-tax-components',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageTaxComponentsComponent {
  private productsService = inject(ProductsService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<TaxComponent> = {
    title: 'labels.heading.Manage Tax Components',
    icon: 'percent',
    load: () => this.productsService.getTaxComponents(),
    create: { label: 'labels.buttons.Create Tax Component', permission: 'CREATE_TAXCOMPONENT' },
    editPermission: 'UPDATE_TAXCOMPONENT',
    columns: [
      { id: 'name', label: 'labels.inputs.Name', value: (taxComponent) => taxComponent.name },
      {
        id: 'percentage',
        label: 'labels.inputs.Percentage',
        value: (taxComponent) => this.format.percent(taxComponent.percentage),
        sortBy: (taxComponent) => Number(taxComponent.percentage)
      },
      {
        id: 'startDate',
        label: 'labels.inputs.Start Date',
        value: (taxComponent) => this.format.date(taxComponent.startDate),
        sortBy: (taxComponent) => dateTime(taxComponent.startDate)
      },
      {
        id: 'glAccount',
        label: 'labels.inputs.Account',
        value: (taxComponent) => this.account(taxComponent.creditAccount),
        hideWithDetails: true
      }
    ],
    details: (taxComponent) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Percentage', value: this.format.percent(taxComponent.percentage) },
          { label: 'labels.inputs.Start Date', value: this.format.date(taxComponent.startDate) }
        ]
      },
      {
        title: 'labels.heading.Accounting',
        items: [
          { label: 'labels.inputs.Debit Account Type', value: this.accountType(taxComponent.debitAccountType) },
          { label: 'labels.inputs.Debit Account', value: this.account(taxComponent.debitAccount) },
          { label: 'labels.inputs.Credit Account Type', value: this.accountType(taxComponent.creditAccountType) },
          { label: 'labels.inputs.Credit Account', value: this.account(taxComponent.creditAccount) }
        ]
      }
    ]
  };

  private account(account?: GlAccount): string {
    return account ? `(${account.glCode}) ${account.name}` : '';
  }

  /** Name of an account type, which Fineract returns as "accountType.liability". */
  private accountType(type?: { value: string }): string {
    const name = type?.value?.split('.')[1];
    return name ? this.format.translate(`labels.inputs.accounting.${name.toUpperCase()}`) : '';
  }
}
