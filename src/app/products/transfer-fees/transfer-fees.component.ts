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
import {
  TRANSFER_FEE_TRANSFER_MODES,
  TRANSFER_FEE_TRANSFER_TYPES,
  TRANSFER_FEE_TYPES,
  TransferFee,
  TransferFeeOption
} from './models/transfer-fee.model';
import { TransferFeesService } from './transfer-fees.service';

const STATUS_LABELS: Record<string, string> = {
  active: 'labels.inputs.Active',
  inactive: 'labels.catalogs.Inactive'
};

/**
 * Transfer fees component.
 */
@Component({
  selector: 'mifosx-transfer-fees',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransferFeesComponent {
  private transferFeesService = inject(TransferFeesService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<TransferFee> = {
    title: 'labels.heading.Transfer Fees',
    icon: 'exchange-alt',
    load: () => this.transferFeesService.getTransferFees(),
    create: { label: 'labels.buttons.Create Transfer Fee', permission: 'CREATE_TRANSFER_FEE' },
    editPermission: 'UPDATE_TRANSFER_FEE',
    columns: [
      {
        id: 'transferType',
        label: 'labels.inputs.Transfer Type',
        value: (fee) => this.option(fee.transferType, TRANSFER_FEE_TRANSFER_TYPES),
        secondary: (fee) => this.option(fee.transferMode, TRANSFER_FEE_TRANSFER_MODES)
      },
      { id: 'currencyCode', label: 'labels.inputs.Currency', value: (fee) => fee.currencyCode },
      {
        id: 'feeValue',
        label: 'labels.inputs.Fee Value',
        value: (fee) => this.feeValue(fee),
        secondary: (fee) => this.option(fee.feeType, TRANSFER_FEE_TYPES),
        sortBy: (fee) => Number(fee.feeValue)
      },
      {
        id: 'exchangeRateRequired',
        label: 'labels.inputs.Exchange Rate Required',
        value: (fee) => this.format.yesNo(fee.exchangeRateRequired),
        hideWithDetails: true
      },
      {
        id: 'active',
        label: 'labels.inputs.Status',
        value: (fee) => this.format.translate(STATUS_LABELS[this.status(fee)]),
        badge: (fee) => this.status(fee)
      }
    ],
    filters: [
      { id: 'currency', label: 'labels.inputs.Currency', kind: 'select', value: (fee) => fee.currencyCode },
      {
        id: 'transferType',
        label: 'labels.inputs.Transfer Type',
        kind: 'select',
        value: (fee) => fee.transferType,
        optionLabel: (transferType) => this.option(transferType, TRANSFER_FEE_TRANSFER_TYPES)
      },
      {
        id: 'status',
        label: 'labels.inputs.Status',
        kind: 'chips',
        value: (fee) => this.status(fee),
        optionLabel: (status) => this.format.translate(STATUS_LABELS[status]),
        options: [
          'active',
          'inactive'
        ]
      }
    ],
    details: (fee) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Transfer Mode', value: this.option(fee.transferMode, TRANSFER_FEE_TRANSFER_MODES) },
          { label: 'labels.inputs.Currency', value: fee.currencyCode },
          { label: 'labels.inputs.Exchange Rate Required', value: this.format.yesNo(fee.exchangeRateRequired) },
          { label: 'labels.inputs.Current BCCR Rate', value: this.format.amount(fee.currentBccrRate) },
          { label: 'labels.inputs.Description', value: fee.description }
        ]
      },
      {
        title: 'labels.inputs.Fee',
        items: [
          { label: 'labels.inputs.Fee Type', value: this.option(fee.feeType, TRANSFER_FEE_TYPES) },
          { label: 'labels.inputs.Fee Value', value: this.feeValue(fee) },
          { label: 'labels.inputs.Fee Currency', value: fee.feeCurrency },
          { label: 'labels.inputs.Threshold Amount', value: this.format.amount(fee.thresholdAmount) },
          { label: 'labels.inputs.Threshold Fee', value: this.format.amount(fee.thresholdFeeValue) }
        ]
      }
    ]
  };

  private status(fee: TransferFee): 'active' | 'inactive' {
    return fee.isActive === true ? 'active' : 'inactive';
  }

  /** The fee, such as "10.00 CRC" or "1%". */
  private feeValue(fee: TransferFee): string {
    return fee.feeType === 'PERCENTAGE'
      ? this.format.percent(fee.feeValue)
      : this.format.amount(fee.feeValue, fee.feeCurrency);
  }

  /** Name of an option. One that is not in the list stays as it is. */
  private option(value: string | null | undefined, options: TransferFeeOption[]): string {
    const label = options.find((option) => option.value === value)?.labelKey;
    return label ? this.format.translate(label) : (value ?? '');
  }
}
