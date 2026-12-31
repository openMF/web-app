/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

/** The language menu shows `languages.<code>` for every supported language, in the chosen language. */
describe('Language menu labels', () => {
  const directory = join(__dirname, '../../../assets/translations');
  const files = readdirSync(directory).filter((file) => file.endsWith('.json'));

  it.each(files)('should name Azerbaijani in %s', (file) => {
    const translations = JSON.parse(readFileSync(join(directory, file), 'utf-8'));

    expect(translations.languages['az-AZ']).toEqual(expect.stringMatching(/\S/));
  });
});
