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
import { ListPageConfig } from 'app/shared/list-page/list-page.model';
import { OrganizationService } from '../../organization.service';
import { Cashier } from '../teller-presentation';

/**
 * Cashiers component.
 */
@Component({
  selector: 'mifosx-cashiers',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CashiersComponent {
  private route = inject(ActivatedRoute);
  private organizationService = inject(OrganizationService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<Cashier> = {
    title: 'labels.text.Cashiers',
    icon: 'users',
    load: () =>
      this.organizationService
        .getCashiers(this.route.parent!.snapshot.paramMap.get('id')!)
        .pipe(map((teller: { cashiers?: Cashier[] }) => teller.cashiers ?? [])),
    create: { label: 'labels.buttons.New Cashier', permission: 'ALLOCATECASHIER_TELLER' },
    editPermission: 'UPDATECASHIERALLOCATION_TELLER',
    links: [
      {
        label: 'tooltips.Allocate Cash',
        icon: 'arrow-up',
        path: 'allocate',
        permission: 'ALLOCATECASHTOCASHIER_TELLER'
      },
      { label: 'tooltips.Settle Cash', icon: 'arrow-down', path: 'settle', permission: 'SETTLECASHFROMCASHIER_TELLER' },
      { label: 'tooltips.View Transactions', icon: 'history', path: 'transactions', permission: 'READ_TELLER' }
    ],
    columns: [
      { id: 'staffName', label: 'labels.inputs.Cashier/Staff', value: (cashier) => cashier.staffName ?? '' },
      {
        id: 'period',
        label: 'labels.inputs.Period',
        value: (cashier) => `${this.format.date(cashier.startDate)} - ${this.format.date(cashier.endDate)}`,
        sortBy: (cashier) => dateTime(cashier.startDate)
      },
      {
        id: 'isFullDay',
        label: 'labels.inputs.Full Day/Time',
        value: (cashier) => this.format.yesNo(cashier.isFullDay)
      }
    ],
    filters: [
      {
        id: 'isFullDay',
        label: 'labels.inputs.Full Day/Time',
        kind: 'select',
        value: (cashier) => String(!!cashier.isFullDay),
        optionLabel: (isFullDay) => this.format.yesNo(isFullDay === 'true')
      }
    ],
    details: (cashier) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Start Date', value: this.format.date(cashier.startDate) },
          { label: 'labels.inputs.End Date', value: this.format.date(cashier.endDate) },
          { label: 'labels.inputs.Full Day/Time', value: this.format.yesNo(cashier.isFullDay) }
        ]
      }
    ]
  };
}
