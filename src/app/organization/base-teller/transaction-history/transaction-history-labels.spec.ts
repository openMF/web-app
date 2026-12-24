/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

import { HISTORY_CODE_KEYS, HistoryCodeKind, historyCodeFallback, historyCodeKey } from './transaction-history-labels';

const directory = join(__dirname, '../../../../assets/translations');
const locales = readdirSync(directory).filter((file) => file.endsWith('.json'));

function lookup(locale: string, key: string): unknown {
  return key
    .split('.')
    .reduce<any>((node, part) => node?.[part], JSON.parse(readFileSync(join(directory, locale), 'utf8')));
}

describe('transaction history code labels', () => {
  it('reads a code only as its own kind', () => {
    expect(historyCodeKey('operation', 'ALLOCATE_CASH')).toBe('transactionHistory.codes.ALLOCATE_CASH');
    expect(historyCodeKey('concept', 'HEAD_CASHIER_ALLOCATION')).toBe(
      'transactionHistory.codes.HEAD_CASHIER_ALLOCATION'
    );
    // A paid service may be called anything; its name is tenant data and stays as entered.
    expect(historyCodeKey('concept', 'COMPLETED')).toBeNull();
    expect(historyCodeKey('concept', 'toString')).toBeNull();
    expect(historyCodeKey('status', undefined)).toBeNull();
  });

  it('falls back to the backend label and then to the code', () => {
    const options = [
      { code: 'NEW_FLOW', label: 'New Flow' },
      { code: 'Agua SUR', label: 'Agua sur' }
    ];
    expect(historyCodeFallback('concept', options, 'NEW_FLOW')).toBe('New Flow');
    expect(historyCodeFallback('operation', undefined, 'NEW_FLOW')).toBe('NEW_FLOW');
    // The backend derives labels from codes, which would change the case of a service name.
    expect(historyCodeFallback('concept', options, 'Agua SUR')).toBe('Agua SUR');
  });

  it('keeps the established Spanish wording', () => {
    const es = (kind: HistoryCodeKind, code: string) => lookup('es-MX.json', historyCodeKey(kind, code)!);
    expect(es('operation', 'ALLOCATE_CASH')).toBe('Asignar efectivo');
    expect(es('operation', 'CASH_ALLOCATION')).toBe('Asignación de efectivo');
    expect(es('operation', 'CASH_SETTLEMENT')).toBe('Liquidación de efectivo');
    expect(es('operation', 'ACCOUNT_TRANSFER')).toBe('Transferencia entre cuentas');
    expect(es('operation', 'CLOSE_CASHIER')).toBe('Cierre de caja');
    expect(es('concept', 'HEAD_CASHIER_ALLOCATION')).toBe('Dotación de efectivo');
    expect(es('concept', 'SAFE_VAULT_OPENING')).toBe('Apertura de bóveda');
    expect(es('concept', 'NATIVE_CASHIER_TRANSACTION')).toBe('Transacción de caja');
    expect(es('concept', 'CASHIER_RECONCILIATION')).toBe('Conciliación de caja');
    expect(es('status', 'COMPLETED')).toBe('Completado');
  });

  it('covers every catalog', () => {
    expect(locales).toHaveLength(14);
  });

  it.each(locales)('names every code in %s without two equal options in one filter', (locale) => {
    for (const kind of Object.keys(HISTORY_CODE_KEYS) as HistoryCodeKind[]) {
      const labels = Object.values(HISTORY_CODE_KEYS[kind]).map((key) => lookup(locale, key));
      expect(labels.filter((label) => typeof label !== 'string' || !label.trim())).toEqual([]);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it.each(locales.filter((locale) => locale !== 'en-US.json'))(
    'has no key missing or left in English in %s',
    (locale) => {
      const flatten = (node: Record<string, any>, prefix = ''): [
        string,
        string
      ][] =>
        Object.entries(node).flatMap(
          ([
            key,
            value
          ]): [
            string,
            string
          ][] => (typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[
                    `${prefix}${key}`,
                    value
                  ]])
        );
      const english = flatten(lookup('en-US.json', 'transactionHistory') as Record<string, any>);
      const translated = new Map(flatten(lookup(locale, 'transactionHistory') as Record<string, any>));
      expect(english.map(([key]) => key).filter((key) => !translated.get(key)?.trim())).toEqual([]);
      const codes = english.filter(([key]) => key.startsWith('codes.'));
      expect(
        codes.filter(
          ([
            key,
            value
          ]) => translated.get(key) === value
        )
      ).toEqual([]);
    }
  );
});
