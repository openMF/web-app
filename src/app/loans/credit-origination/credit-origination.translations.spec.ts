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
  const read = (file: string) => JSON.parse(readFileSync(join(directory, file), 'utf8')).creditOriginationWizard;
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

  it('defines the same nonempty strings in every supported locale', () => {
    const locales = readdirSync(directory).filter((file) => file.endsWith('.json'));
    expect(locales).toHaveLength(14);
    const canonical = entries(read('en-US.json'))
      .map(([key]) => key)
      .sort();
    for (const file of locales) {
      const translated = entries(read(file));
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
});
