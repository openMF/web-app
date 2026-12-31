/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';

const directory = 'src/assets/translations';

describe('Breach calculation type labels', () => {
  it.each(readdirSync(directory).filter((file) => file.endsWith('.json')))('are in %s', (file) => {
    const { catalogs } = JSON.parse(readFileSync(`${directory}/${file}`, 'utf8')).labels;
    expect(catalogs.FLAT).toBeTruthy();
    expect(catalogs.PERCENTAGE).toBeTruthy();
  });
});
