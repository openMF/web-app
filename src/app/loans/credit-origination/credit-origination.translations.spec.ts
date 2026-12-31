/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

describe('Credit origination locale catalogs', () => {
  const directory = join(process.cwd(), 'src/assets/translations');
  const read = (file: string, namespace = 'creditOriginationWizard') =>
    JSON.parse(readFileSync(join(directory, file), 'utf8'))[namespace];
  const entries = (object: Record<string, unknown>, prefix = ''): [
    string,
    string
  ][] =>
    Object.entries(object).flatMap(
      ([
        key,
        value
      ]) => (typeof value === 'string' ? [[
                prefix + key,
                value
              ]] : entries(value as Record<string, unknown>, prefix + key + '.'))
    );

  it.each([
    'creditOriginationWizard',
    'creditReview'
  ])('defines matching strings in every locale for %s', (namespace) => {
    const locales = readdirSync(directory).filter((file) => file.endsWith('.json'));
    expect(locales).toHaveLength(14);
    const canonical = entries(read('en-US.json', namespace))
      .map(([key]) => key)
      .sort();
    for (const file of locales) {
      const translated = entries(read(file, namespace));
      expect(translated.map(([key]) => key).sort()).toEqual(canonical);
      expect(
        translated.every(
          ([
            ,
            value
          ]) => value.trim()
        )
      ).toBe(true);
    }
  });

  it('resolves every static wizard message in the English catalog', () => {
    const keys = new Set(entries(read('en-US.json')).map(([key]) => key));
    const template = readFileSync(
      join(process.cwd(), 'src/app/loans/credit-origination/credit-origination-step.component.html'),
      'utf8'
    );
    for (const [
      match,
      key
    ] of template.matchAll(/'creditOriginationWizard\.([a-zA-Z.]+)'/g)) {
      if (!match.endsWith(".'")) expect(keys.has(key)).toBe(true);
    }
  });
  it.each([
    'credit-payment-calendar',
    'credit-quotation-summary'
  ])('resolves static review keys in %s', (component) => {
    const english = JSON.parse(readFileSync(join(directory, 'en-US.json'), 'utf8'));
    const keys = new Set(entries(english).map(([key]) => key));
    const markup = readFileSync(
      join(process.cwd(), 'src/app/loans/credit-origination', component + '.component.html'),
      'utf8'
    );
    for (const [
      ,
      key
    ] of markup.matchAll(/'((?:creditReview|creditProductPolicy|creditOriginationWizard|labels)\.[\w. ]+)'/g)) {
      if (!key.endsWith('.')) expect(keys.has(key)).toBe(true);
    }
  });
});
