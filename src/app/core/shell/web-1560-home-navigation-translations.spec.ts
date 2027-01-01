/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const TRANSLATIONS = join(process.cwd(), 'src/assets/translations');

describe('Home and Navigation labels', () => {
  const files = readdirSync(TRANSLATIONS).filter((file) => file.endsWith('.json'));

  it.each(files)('use the same words as the breadcrumb in %s', (file) => {
    const { labels, tooltips } = JSON.parse(readFileSync(join(TRANSLATIONS, file), 'utf8'));

    expect(labels.breadcrumbs.Home).toBeTruthy();
    expect(labels.menus.Navigation).toBeTruthy();
    expect(labels.text.Home).toBe(labels.breadcrumbs.Home);
    expect(labels.titles.Home).toBe(labels.breadcrumbs.Home);
    expect(labels.text.Navigation).toBe(labels.menus.Navigation);
    expect(tooltips.Navigation).toBe(labels.menus.Navigation);
  });
});
