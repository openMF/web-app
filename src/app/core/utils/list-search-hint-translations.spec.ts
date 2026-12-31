/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from '@jest/globals';

const locales = [
  'az-AZ',
  'cs-CS',
  'de-DE',
  'en-US',
  'es-CL',
  'es-MX',
  'fr-FR',
  'it-IT',
  'ko-KO',
  'lt-LT',
  'lv-LV',
  'ne-NE',
  'pt-PT',
  'sw-SW'
];

const hintKeys = [
  'Search or set a filter to see loans',
  'Search or select a status to see clients'
];

function textLabels(locale: string): Record<string, string> {
  return JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations', `${locale}.json`), 'utf8')).labels.text;
}

describe('loans and clients search hint translations', () => {
  it.each(locales)('%s defines the search hints', (locale) => {
    hintKeys.forEach((key) => expect(textLabels(locale)[key]).toBeTruthy());
  });

  it('gives the English hint texts', () => {
    hintKeys.forEach((key) => expect(textLabels('en-US')[key]).toBe(key));
  });

  it('translates the hints in the other languages', () => {
    locales
      .filter((locale) => locale !== 'en-US')
      .forEach((locale) => hintKeys.forEach((key) => expect(textLabels(locale)[key]).not.toBe(key)));
  });
});
