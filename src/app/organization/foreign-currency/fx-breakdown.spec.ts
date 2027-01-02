/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { Decimal, decimalToString, toDecimal } from '../base-teller/workspace/teller-decimal';
import { FxDenomination } from './foreign-currency.models';
import { FxBreakdown } from './fx-breakdown';
import { FxDirection } from './fx-trade.models';

const line = (value: string, availableQuantity = 20, type = 'BANKNOTE', id = 'MXN-' + value): FxDenomination => ({
  id,
  currencyCode: 'MXN',
  type,
  value,
  availableQuantity
});
const catalog = [
  line('1.00', 20, 'COIN'),
  line('500.00'),
  line('100.00'),
  line('20.00'),
  line('0.10', 20, 'COIN'),
  line('10.00', 20, 'COIN'),
  line('2.00', 20, 'COIN')
];

function setup(required: string | null, direction: FxDirection = 'OUTFLOW', denominations = catalog) {
  const amount = signal<Decimal | null>(toDecimal(required));
  const breakdown = new FxBreakdown(new FormBuilder(), 'MXN', 2, direction, amount);
  breakdown.load(denominations);
  const row = (id: string) => breakdown.rows().find((candidate) => candidate.line.id === id)!;
  const capture = (quantities: Record<string, number | null>) =>
    Object.entries(quantities).forEach(
      ([
        value,
        quantity
      ]) => row('MXN-' + value).control.setValue(quantity)
    );
  return { amount, breakdown, row, capture };
}

describe('FxBreakdown', () => {
  it('separates bills and coins from the highest value down', () => {
    const { breakdown } = setup('1.00');
    expect(breakdown.bills().map((row) => row.line.value)).toEqual([
      '500.00',
      '100.00',
      '20.00'
    ]);
    expect(breakdown.coins().map((row) => row.line.value)).toEqual([
      '10.00',
      '2.00',
      '1.00',
      '0.10'
    ]);
  });

  it('reports MXN 13.00 missing from 8,620.00 of 8,633.00 and then balances exactly', () => {
    const { breakdown, capture } = setup('8633.00');
    capture({ '500.00': 17, '100.00': 1, '20.00': 1 });
    expect(decimalToString(breakdown.captured())).toBe('8620.00');
    expect(decimalToString(breakdown.difference()!)).toBe('13.00');
    expect(breakdown.status()).toBe('short');

    capture({ '10.00': 1, '2.00': 1, '1.00': 1 });
    expect(decimalToString(breakdown.billsTotal())).toBe('8620.00');
    expect(decimalToString(breakdown.coinsTotal())).toBe('13.00');
    expect(breakdown.status()).toBe('balanced');

    capture({ '1.00': 2 });
    expect(breakdown.status()).toBe('excess');
  });

  it('adds coins without floating-point drift', () => {
    const { breakdown, capture } = setup('0.30', 'INFLOW');
    capture({ '0.10': 3 });
    expect(breakdown.status()).toBe('balanced');
  });

  it.each([
    -1,
    0.5,
    null,
    Number.MAX_SAFE_INTEGER + 1
  ])('never counts %s as a quantity', (quantity) => {
    const { breakdown, capture, row } = setup('500.00');
    capture({ '500.00': 1, '100.00': quantity });
    expect(row('MXN-100.00').amount).toBeNull();
    expect(breakdown.status()).toBe('invalid');
  });

  it('tells missing pieces apart from missing cash, and only for cash that leaves the drawer', () => {
    const stock = [
      line('500.00', 1),
      line('100.00', 30)
    ];
    const outgoing = setup('1000.00', 'OUTFLOW', stock);
    outgoing.capture({ '500.00': 2 });
    expect(outgoing.breakdown.status()).toBe('stock');
    expect(outgoing.row('MXN-500.00').exceedsStock).toBe(true);
    outgoing.capture({ '500.00': 1, '100.00': 5 });
    expect(outgoing.breakdown.status()).toBe('balanced');

    expect(setup('4000.00', 'OUTFLOW', stock).breakdown.status()).toBe('insufficient');

    const incoming = setup('4000.00', 'INFLOW', stock);
    incoming.capture({ '500.00': 8 });
    expect(incoming.breakdown.status()).toBe('balanced');
  });

  it('tells a missing catalog, a failed read and an unknown amount apart', () => {
    expect(setup('10.00', 'OUTFLOW', []).breakdown.status()).toBe('unconfigured');
    expect(setup(null).breakdown.status()).toBe('waiting');
    const { breakdown } = setup('10.00');
    breakdown.loading.set(true);
    expect(breakdown.status()).toBe('loading');
    breakdown.fail({ key: 'fx.trade.errors.inventoryUnknown' });
    expect(breakdown.status()).toBe('failed');
  });

  it('steps one piece at a time between zero and the stock of an outgoing denomination', () => {
    const { breakdown, row } = setup('1000.00', 'OUTFLOW', [line('500.00', 1)]);
    breakdown.step(row('MXN-500.00'), -1);
    expect(row('MXN-500.00').control.value).toBe(0);
    breakdown.step(row('MXN-500.00'), 1);
    breakdown.step(row('MXN-500.00'), 1);
    expect(row('MXN-500.00').control.value).toBe(1);
  });

  // WEB-1697: rebuilding the controls left inputs bound to discarded ones, so totals stopped following them.
  it('keeps the same control and quantity for every denomination when the drawer is read again', () => {
    const { breakdown, capture, row } = setup('520.00');
    capture({ '500.00': 1, '20.00': 1 });
    const control = row('MXN-500.00').control;
    breakdown.load([...catalog].reverse().map((denomination) => ({ ...denomination, availableQuantity: 5 })));
    expect(row('MXN-500.00').control).toBe(control);
    expect(breakdown.status()).toBe('balanced');
    expect(breakdown.cleared()).toBe(false);
    control.setValue(2);
    expect(decimalToString(breakdown.captured())).toBe('1020.00');
  });

  it('says so when a captured denomination was removed or redefined', () => {
    const { breakdown, capture, row } = setup('520.00');
    capture({ '500.00': 1, '20.00': 1 });
    breakdown.load(catalog.filter((denomination) => denomination.value !== '500.00'));
    expect(breakdown.cleared()).toBe(true);
    expect(decimalToString(breakdown.captured())).toBe('20.00');
    breakdown.load([line('50.00', 20, 'BANKNOTE', 'MXN-20.00')]);
    expect(breakdown.cleared()).toBe(true);
    expect(row('MXN-20.00').control.value).toBe(0);
  });

  it('requests only the denominations that change hands', () => {
    const { breakdown, capture } = setup('520.00');
    capture({ '500.00': 1, '20.00': 1 });
    expect(breakdown.request()).toEqual([
      { denominationId: 'MXN-500.00', quantity: 1 },
      { denominationId: 'MXN-20.00', quantity: 1 }
    ]);
  });
});
