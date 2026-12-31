/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const translationsDir = join(process.cwd(), 'src/assets/translations');
const featureDir = join(process.cwd(), 'src/app/shared/economic-classification');
const locales = readdirSync(translationsDir).filter((file) => file.endsWith('.json'));
const load = (file: string) => JSON.parse(readFileSync(join(translationsDir, file), 'utf8'));
const NAMESPACES = [
  'labels.economicActivity',
  'labels.risk',
  'errors.economicActivity'
];

function flatten(node: unknown, prefix: string, out: Record<string, string> = {}): Record<string, string> {
  if (typeof node === 'string') {
    out[prefix] = node;
  } else if (node && typeof node === 'object') {
    Object.entries(node).forEach(
      ([
        key,
        value
      ]) => flatten(value, `${prefix}.${key}`, out)
    );
  }
  return out;
}

function feature(file: string): Record<string, string> {
  const catalog = load(file);
  return Object.assign(
    {},
    ...NAMESPACES.map((namespace) =>
      flatten(
        namespace.split('.').reduce((node, key) => node?.[key], catalog),
        namespace
      )
    )
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|html)$/.test(entry.name) && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const placeholders = (text: string) =>
  (text.match(/{{\s*\w+\s*}}/g) ?? []).map((value) => value.replace(/\s/g, '')).sort();

describe('economic classification translations', () => {
  const english = feature('en-US.json');

  it('covers the 14 verified locale catalogs', () => {
    expect(locales).toHaveLength(14);
  });

  it.each(locales)('%s has every key, no empty value and the same placeholders as English', (file) => {
    const catalog = feature(file);

    expect(Object.keys(catalog).sort()).toEqual(Object.keys(english).sort());
    Object.entries(catalog).forEach(
      ([
        key,
        value
      ]) => {
        expect(value.trim()).not.toBe('');
        expect({ key, placeholders: placeholders(value) }).toEqual({ key, placeholders: placeholders(english[key]) });
      }
    );
  });

  it('defines every key the components use, including the ones built from backend values', () => {
    const literal = sourceFiles(featureDir)
      .flatMap(
        (path): string[] =>
          readFileSync(path, 'utf8').match(/'(?:labels|errors)\.(?:economicActivity|risk)\.[\w.]+'/g) ?? []
      )
      .map((match) => match.slice(1, -1))
      .filter((key) => !key.endsWith('.'));
    const dynamic = [
      ...[
        'PRIMARIA',
        'SECUNDARIA',
        'TERCIARIA'
      ].map((group) => `labels.economicActivity.groups.${group}`),
      ...[
        'SECTOR',
        'SUBSECTOR',
        'RAMA',
        'SUBRAMA',
        'CLASE'
      ].map((level) => `labels.economicActivity.levels.${level}`),
      ...[
        'standard',
        'pld'
      ].flatMap((variant) => [
          'HIGH',
          'MEDIUM',
          'LOW',
          'UNKNOWN'
        ].map((level) => `labels.risk.${variant}.${level}`)),
      ...[
        'unavailable',
        'forbidden',
        'notFound',
        'invalid',
        'error'
      ].flatMap((failure) => [
        `errors.economicActivity.catalog.${failure}`,
        `errors.economicActivity.class.${failure}`
      ]),
      ...[
        'tooLong',
        'codeTooLong',
        'tooManyWords'
      ].map((problem) => `errors.economicActivity.search.${problem}`),
      ...[
        'inactive',
        'historical'
      ].map((state) => `labels.economicActivity.summary.${state}`)
    ];

    expect(literal.length).toBeGreaterThan(40);
    [
      ...literal,
      ...dynamic
    ].forEach((key) => expect({ key, defined: key in english }).toEqual({ key, defined: true }));
  });

  it('keeps official catalog names untranslated', () => {
    for (const file of locales) {
      const catalog = feature(file);
      expect(catalog['labels.economicActivity.occupation.catalogName']).toBe('SINCO');
      expect(catalog['labels.economicActivity.picker.subtitle']).toContain('SCIAN México');
    }
  });
});
