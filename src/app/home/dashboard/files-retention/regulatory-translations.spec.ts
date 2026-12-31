/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const directory = join(process.cwd(), 'src/assets/translations');
type Catalog = { [key: string]: string | Catalog };
const read = (file: string): Record<string, string> => {
  const flat: Record<string, string> = {};
  const add = (catalog: Catalog, prefix: string): void =>
    Object.entries(catalog).forEach(
      ([
        key,
        value
      ]) => (typeof value === 'string' ? (flat[prefix + key] = value) : add(value, `${prefix}${key}.`))
    );
  const catalog = JSON.parse(readFileSync(join(directory, file), 'utf8'));
  add(catalog.filesRetention, 'filesRetention.');
  add(catalog.creditOrigination.fileIndex, 'fileIndex.');
  return flat;
};
const files = readdirSync(directory).filter((file) => file.endsWith('.json'));
const english = read('en-US.json');
const fields = (text: string): string[] => (text.match(/{{\w+}}/g) ?? []).sort();

describe('Files and Retention localization', () => {
  it('covers the fourteen languages', () => expect(files).toHaveLength(14));

  it.each(files)('has every label with the same fields in %s', (file) => {
    const catalog = read(file);
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(english).sort());
    for (const [
      key,
      text
    ] of Object.entries(english)) {
      expect(catalog[key].trim()).toBeTruthy();
      expect(fields(catalog[key])).toEqual(fields(text));
    }
  });
});
