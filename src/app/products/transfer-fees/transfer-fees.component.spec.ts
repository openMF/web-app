/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { ListPageHarness, createListPage } from 'app/shared/list-page/list-page-testing';
import { TransferFeesComponent } from './transfer-fees.component';
import { TransferFeesService } from './transfer-fees.service';

const TRANSFER_FEES = [
  {
    id: 1,
    transferType: 'PIN',
    currencyCode: 'CRC',
    transferMode: 'INMEDIATA',
    feeType: 'FIXED',
    feeValue: '10.00',
    feeCurrency: 'USD',
    thresholdAmount: '5000',
    thresholdFeeValue: 0,
    exchangeRateRequired: true,
    description: 'Same day',
    isActive: true
  },
  { id: 2, transferType: 'SINPE_MOVIL', currencyCode: 'USD', feeType: 'PERCENTAGE', feeValue: '1.50' },
  { id: 3, transferType: 'WIRE', currencyCode: 'USD', feeType: 'FIXED', feeValue: 9, isActive: true }
];

describe('TransferFeesComponent', () => {
  let page: ListPageHarness;

  beforeEach(() => {
    page = createListPage(TransferFeesComponent, [
      { provide: TransferFeesService, useValue: { getTransferFees: () => of(TRANSFER_FEES) } }
    ]);
  });

  it('shows the fees, with the names of their options', () => {
    expect(page.rows()).toEqual([
      [
        'labels.inputs.PIN labels.inputs.Inmediata',
        'CRC',
        '10.00 USD labels.inputs.Fixed',
        'labels.buttons.Yes',
        'labels.inputs.Active'
      ],
      [
        'labels.inputs.SINPE Movil',
        'USD',
        '1.5% labels.inputs.Percentage',
        'labels.buttons.No',
        'labels.catalogs.Inactive'
      ],
      [
        'WIRE',
        'USD',
        '9.00 labels.inputs.Fixed',
        'labels.buttons.No',
        'labels.inputs.Active'
      ]
    ]);
  });

  it('sorts the fee values as numbers', () => {
    page.sort('labels.inputs.Fee Value');
    expect(page.names()).toEqual([
      'labels.inputs.SINPE Movil',
      'WIRE',
      'labels.inputs.PIN'
    ]);
  });

  it('counts the active and inactive fees', () => {
    const chips = Array.from(page.element.querySelectorAll('mat-chip-option')).map((chip) => page.text(chip));
    expect(chips).toEqual([
      'labels.text.All 3',
      'labels.inputs.Active 2',
      'labels.catalogs.Inactive 1'
    ]);
  });

  it('shows the details of a fee, including a threshold fee of zero', () => {
    page.select('labels.inputs.PIN');
    expect(page.details()).toEqual([
      'labels.inputs.Transfer Mode: labels.inputs.Inmediata',
      'labels.inputs.Currency: CRC',
      'labels.inputs.Exchange Rate Required: labels.buttons.Yes',
      'labels.inputs.Description: Same day',
      'labels.inputs.Fee Type: labels.inputs.Fixed',
      'labels.inputs.Fee Value: 10.00 USD',
      'labels.inputs.Fee Currency: USD',
      'labels.inputs.Threshold Amount: 5,000.00',
      'labels.inputs.Threshold Fee: 0.00'
    ]);
  });
});
