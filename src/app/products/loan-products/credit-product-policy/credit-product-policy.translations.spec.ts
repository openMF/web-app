/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { template } from './credit-product-policy.fixtures';
import { POLICY_FIELD_OPTIONS } from './credit-product-policy.model';

type Catalog = { [key: string]: string | Catalog };

const translationsDir = join(process.cwd(), 'src/assets/translations');
const featureDir = join(process.cwd(), 'src/app/products/loan-products/credit-product-policy');
const locales = readdirSync(translationsDir).filter((file) => file.endsWith('.json'));

function section(locale: string): Catalog {
  return JSON.parse(readFileSync(join(translationsDir, locale), 'utf8')).creditProductPolicy;
}
function flatten(catalog: Catalog, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  Object.entries(catalog).forEach(
    ([
      key,
      value
    ]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === 'string') entries.set(path, value);
      else flatten(value, path).forEach((text, nested) => entries.set(nested, text));
    }
  );
  return entries;
}
function placeholders(text: string): string[] {
  return (text.match(/{{\s*\w+\s*}}/g) || []).map((match) => match.replace(/\s/g, '')).sort();
}
function source(file: string): string {
  return readFileSync(join(featureDir, file), 'utf8');
}

const english = flatten(section('en-US.json'));
const sources = readdirSync(featureDir)
  .filter((file) => /\.(ts|html)$/.test(file) && !/\.(spec|fixtures)\.ts$/.test(file))
  .map(source)
  .join('\n');

describe('credit product policy translations', () => {
  it('ships the same keys and placeholders in all 14 locales', () => {
    expect(locales.length).toBe(14);
    locales.forEach((locale) => {
      const translated = flatten(section(locale));
      expect({ locale, keys: [...translated.keys()].sort() }).toEqual({ locale, keys: [...english.keys()].sort() });
      english.forEach((text, key) => {
        expect({ locale, key, placeholders: placeholders(translated.get(key)) }).toEqual({
          locale,
          key,
          placeholders: placeholders(text)
        });
        expect({ locale, key, empty: !translated.get(key).trim() }).toEqual({ locale, key, empty: false });
      });
    });
  });

  it('defines every literal key the feature uses', () => {
    const used = new Set(
      [...sources.matchAll(/'creditProductPolicy\.([A-Za-z0-9_.]+[A-Za-z0-9_])'/g)].map((match) => match[1])
    );
    expect(used.size).toBeGreaterThan(150);
    expect([...used].filter((key) => !english.has(key))).toEqual([]);
  });

  it('defines every client-side validation issue', () => {
    const keys = new Set(
      [...source('credit-product-policy.model.ts').matchAll(/fail\([^,;]+,\s*'([A-Z][A-Za-z]+)'\)/g)].map(
        (match) => match[1]
      )
    );
    expect(keys.size).toBeGreaterThan(20);
    expect([...keys].filter((key) => !english.has('issues.' + key))).toEqual([]);
  });

  it('labels every backend option, capability and restriction the template advertises', () => {
    const fixture = template();
    const missing: string[] = [];
    const expectKey = (key: string) => english.has(key) || missing.push(key);
    Object.entries(fixture.options).forEach(
      ([
        name,
        values
      ]) => values.forEach((value) => expectKey(`options.${name}.${value}`))
    );
    fixture.options.GraceMode.forEach((value) => expectKey(`descriptions.GraceMode.${value}`));
    fixture.options.DeferredInterestTreatment.forEach((value) =>
      expectKey(`descriptions.DeferredInterestTreatment.${value}`)
    );
    fixture.options.FeeTreatment.forEach((value) => expectKey(`descriptions.FeeTreatment.${value}`));
    // Plugin enums the template does not advertise; the client keeps its own option lists for them.
    Object.entries(POLICY_FIELD_OPTIONS).forEach(
      ([
        name,
        values
      ]) => values.forEach((value) => expectKey(`options.${name}.${value}`))
    );
    fixture.capabilities.forEach((capability) => expectKey(`capabilities.${capability.feature}`));
    fixture.restrictions.forEach((restriction) => expectKey(`restrictions.${restriction}`));
    [
      'conflict',
      'denied',
      'notFound',
      'unavailable',
      'invalid',
      'failed'
    ].forEach((kind) => expectKey(`failures.${kind}`));
    [
      'UNCONFIGURED',
      'DRAFT',
      'SCHEDULED',
      'EFFECTIVE',
      'SUPERSEDED'
    ].forEach((status) => expectKey(`status.${status}`));
    [
      'CREATE_DRAFT',
      'UPDATE_DRAFT',
      'PUBLISH'
    ].forEach((operation) => expectKey(`operations.${operation}`));
    [
      'charges',
      'taxGroups',
      'loanProducts',
      'savingsProducts'
    ].forEach((catalog) => expectKey(`catalogs.${catalog}`));
    expect(missing).toEqual([]);
  });

  it('never states a VAT rate in the copy; the rate comes from the native tax group', () => {
    locales.forEach((locale) =>
      flatten(section(locale)).forEach((text, key) =>
        expect({ locale, key, rate: /\b16\s?%/.test(text) }).toEqual({ locale, key, rate: false })
      )
    );
  });
});
