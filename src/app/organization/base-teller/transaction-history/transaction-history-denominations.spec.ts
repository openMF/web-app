/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import { DenominationKind, denominationRows, denominationState } from './transaction-history-denominations';
import { TransactionHistoryDenominationLine, TransactionHistoryDenominations } from './transaction-history.models';

const line = (
  denominationValue: number,
  quantity: number,
  overrides: Partial<TransactionHistoryDenominationLine> = {}
): TransactionHistoryDenominationLine => ({
  currencyCode: 'MXN',
  denominationId: `MXN-${denominationValue}`,
  denominationValue,
  quantity,
  amount: denominationValue * quantity,
  denominationType: 'BANKNOTE',
  ...overrides
});

const available = (denominationValue: number, denominationType = 'BANKNOTE', currencyCode = 'MXN') => ({
  currencyCode,
  denominationId: `${currencyCode}-${denominationValue}`,
  denominationValue,
  denominationType
});

const response = (overrides: Partial<TransactionHistoryDenominations> = {}): TransactionHistoryDenominations => ({
  historyId: 'CASH_ALLOCATION:1',
  operationDenominationsSupported: true,
  operationDenominations: [],
  changeDenominationsSupported: false,
  changeDenominations: [],
  ...overrides
});

const shown = (data: TransactionHistoryDenominations, kind: DenominationKind = 'operation') =>
  denominationRows(data, kind).map((row) => [
    row.currencyCode,
    row.denominationValue,
    row.quantity,
    row.amount
  ]);

describe('transaction history denominations', () => {
  it('completes a confirmed breakdown with the denominations that were not used', () => {
    const data = response({
      denominationStatus: 'COMPLETE',
      operationDenominations: [
        line(20, 5),
        line(500, 2)
      ],
      applicableDenominations: [
        available(500),
        available(100),
        available(20),
        available(0.5, 'COIN')
      ]
    });
    expect(shown(data)).toEqual([
      [
        'MXN',
        500,
        2,
        1000
      ],
      [
        'MXN',
        100,
        0,
        0
      ],
      [
        'MXN',
        20,
        5,
        100
      ],
      [
        'MXN',
        0.5,
        0,
        0
      ]
    ]);
    expect(denominationRows(data, 'operation')[3].denominationType).toBe('COIN');
  });

  it.each([
    'PARTIAL',
    'NOT_RECORDED',
    undefined
  ] as const)('never fills in zeros when the status is %s', (denominationStatus) => {
    const data = response({
      denominationStatus,
      operationDenominations: [line(500, 2)],
      applicableDenominations: [
        available(500),
        available(100)
      ]
    });
    expect(shown(data)).toEqual([[
        'MXN',
        500,
        2,
        1000
      ]]);
  });

  it('keeps recorded denominations that have left the catalog and never borrows another currency', () => {
    const data = response({
      denominationStatus: 'COMPLETE',
      operationDenominations: [
        line(1000, 1),
        line(20, 1, { currencyCode: 'USD', denominationId: 'USD-20' })
      ],
      applicableDenominations: [
        available(100),
        available(5, 'BANKNOTE', 'USD'),
        available(50, 'BANKNOTE', 'EUR')
      ]
    });
    expect(shown(data)).toEqual([
      [
        'MXN',
        1000,
        1,
        1000
      ],
      [
        'MXN',
        100,
        0,
        0
      ],
      [
        'USD',
        20,
        1,
        20
      ],
      [
        'USD',
        5,
        0,
        0
      ]
    ]);
  });

  it('does not repeat a denomination stored under an older identifier, and resolves its missing type', () => {
    const data = response({
      denominationStatus: 'COMPLETE',
      operationDenominations: [line(2, 3, { denominationId: 'legacy-2', denominationType: undefined })],
      applicableDenominations: [available(2, 'COIN')]
    });
    expect(denominationRows(data, 'operation')).toEqual([
      line(2, 3, { denominationId: 'legacy-2', denominationType: 'COIN' })
    ]);
  });

  it('leaves an unknown type unknown', () => {
    const data = response({ operationDenominations: [line(2, 3, { denominationType: undefined })] });
    expect(denominationRows(data, 'operation')[0].denominationType).toBeNull();
  });

  it('keeps operation and change apart and shows change as recorded', () => {
    const data = response({
      denominationStatus: 'COMPLETE',
      operationDenominations: [line(500, 1)],
      changeDenominations: [line(20, 2)],
      applicableDenominations: [
        available(500),
        available(20)
      ]
    });
    expect(shown(data)).toEqual([
      [
        'MXN',
        500,
        1,
        500
      ],
      [
        'MXN',
        20,
        0,
        0
      ]
    ]);
    expect(shown(data, 'change')).toEqual([[
        'MXN',
        20,
        2,
        40
      ]]);
  });

  it('separates the two sides of an exchange and of a reversal', () => {
    const exchange = response({
      operationDenominationsSupported: false,
      receivedDenominations: [line(500, 1)],
      deliveredDenominations: [line(100, 5)]
    });
    expect(shown(exchange, 'received')).toEqual([[
        'MXN',
        500,
        1,
        500
      ]]);
    expect(shown(exchange, 'delivered')).toEqual([[
        'MXN',
        100,
        5,
        500
      ]]);

    const reversal = response({
      operationDenominations: [
        line(200, 1, { denominationType: 'IN' }),
        line(50, 4, { denominationType: 'OUT' })
      ],
      applicableDenominations: [
        available(200),
        available(50)
      ]
    });
    expect(shown(reversal)).toEqual([]);
    expect(shown(reversal, 'received')).toEqual([[
        'MXN',
        200,
        1,
        200
      ]]);
    expect(denominationRows(reversal, 'delivered')[0].denominationType).toBe('BANKNOTE');
  });

  it('trusts the backend status and stays careful without one', () => {
    const lines = { operationDenominations: [line(500, 1)] };
    expect(denominationState(response({ ...lines, denominationStatus: 'PARTIAL' }), { historyId: 'X:1' })).toBe(
      'PARTIAL'
    );
    expect(denominationState(response(lines), { historyId: 'CASH_ALLOCATION:1' })).toBe('RECORDED');
    expect(denominationState(response(), { historyId: 'CASHIER_TRANSACTION:1' })).toBe('NOT_RECORDED');
    expect(denominationState(response(), { historyId: 'ACCOUNT_TRANSFER:1' })).toBe('NOT_APPLICABLE');
  });
});
