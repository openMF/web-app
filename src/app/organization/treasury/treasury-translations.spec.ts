/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { AUDIT_OPTIONS, REPORT_OPTIONS } from './testing/treasury-report.fixtures';
import {
  BATCH_AUTHORIZATION_STATUSES,
  CHANNELS,
  CLASSIFICATIONS,
  PROCESSING_STATUSES,
  TRANSACTION_TYPES
} from './treasury.models';

const directory = join(process.cwd(), 'src/assets/translations');
const catalogs = readdirSync(directory).filter((name) => name.endsWith('.json'));

function texts(name: string): Map<string, string> {
  const found = new Map<string, string>();
  const collect = (node: Record<string, unknown>, path: string) => {
    for (const [
      key,
      value
    ] of Object.entries(node)) {
      if (typeof value === 'object') {
        collect(value as Record<string, unknown>, `${path}${key}.`);
      } else {
        found.set(path + key, value as string);
      }
    }
  };
  collect(JSON.parse(readFileSync(join(directory, name), 'utf8')).treasury, '');
  return found;
}
const placeholders = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();
const english = texts('en-US.json');

describe('treasury translations', () => {
  it('covers all 14 catalogs', () => {
    expect(catalogs).toHaveLength(14);
  });

  it.each(catalogs)('has every text with its placeholders in %s', (name) => {
    const translated = texts(name);

    expect([...translated.keys()]).toEqual([...english.keys()]);
    for (const [
      key,
      text
    ] of translated) {
      expect(text.trim()).not.toBe('');
      expect(placeholders(text)).toEqual(placeholders(english.get(key)!));
    }
  });

  it.each(catalogs.filter((name) => name !== 'en-US.json'))('is translated in %s', (name) => {
    const translated = texts(name);
    // Names such as Banorte, and words that happen to be the same.
    const same = [...english].filter(
      ([
        key,
        text
      ]) => text.split(' ').length > 3 && translated.get(key) === text
    );

    expect(same).toEqual([]);
  });

  it('has a text for every code a filter offers', () => {
    for (const [
      group,
      codes
    ] of Object.entries({
      authorization: BATCH_AUTHORIZATION_STATUSES,
      processing: PROCESSING_STATUSES,
      classification: CLASSIFICATIONS,
      channel: CHANNELS,
      transactionType: TRANSACTION_TYPES,
      report: REPORT_OPTIONS.reports,
      direction: REPORT_OPTIONS.directions,
      reconciliation: REPORT_OPTIONS.reconciliationStatuses,
      event: AUDIT_OPTIONS.eventTypes,
      dimension: AUDIT_OPTIONS.dimensions,
      resource: AUDIT_OPTIONS.resources
    })) {
      for (const code of codes) {
        expect(english.has(`codes.${group}.${code}`)).toBe(true);
      }
    }
  });
});
