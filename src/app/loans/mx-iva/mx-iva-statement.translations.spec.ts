/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { MxIvaStatement, statementView } from './mx-iva-statement.model';

const DIR = join(process.cwd(), 'src/assets/translations');
const catalogue = (language: string) => JSON.parse(readFileSync(join(DIR, `${language}.json`), 'utf8'));
const lookup = (catalog: any, key: string): unknown =>
  key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), catalog);

/** Every key the Balance on Date tab shows: the tab, the native table and the MX IVA statement. */
function keysOfTheTab(): string[] {
  const statement = {
    general: {},
    vigente: {},
    vencido: {},
    avisos: []
  } as unknown as MxIvaStatement;
  const view = statementView(statement);
  const lines = [
    ...view.general,
    ...view.generalDates,
    ...view.balances,
    ...view.current,
    ...view.overdue
  ];
  return [
    'labels.heading.Balance on Date',
    'labels.inputs.Date',
    'labels.inputs.Outstanding Balance',
    'labels.inputs.Today',
    'labels.text.Balance on date range',
    'labels.text.Balance on date charges note',
    'labels.text.Balance on date is only available for disbursed loans',
    'labels.text.Loading the balance on this date',
    'labels.text.Balance on this date could not be loaded',
    ...[
      'general',
      'balances',
      'current',
      'overdue',
      'range',
      'projection',
      'futureUnavailable',
      'lateInterestProjected',
      'lateInterestNotConfigured',
      'issue.forbidden',
      'issue.rejected',
      'issue.unavailable',
      ...[
        'NORMAL',
        'SOLICITADO',
        'APROBADO',
        'VIGENTE',
        'RETIRADO',
        'RECHAZADO',
        'LIQUIDADO',
        'CASTIGADO',
        'SOBREPAGADO',
        'SI',
        'NO'
      ].map((code) => `codes.${code}`),
      ...lines.map((line) => line.label)
    ].map((key) => `mxIva.statement.${key}`)
  ];
}

describe('Balance on Date translations', () => {
  const english = catalogue('en-US');
  const keys = keysOfTheTab();

  it('has every key of the tab in every language', () => {
    const languages = readdirSync(DIR)
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.replace(/\.json$/, ''));
    expect(languages.length).toBeGreaterThanOrEqual(14);
    const missing = languages.flatMap((language) => {
      const catalog = catalogue(language);
      return keys.filter((key) => typeof lookup(catalog, key) !== 'string').map((key) => `${language}: ${key}`);
    });
    expect(missing).toEqual([]);
  });

  it.each([
    'es-MX',
    'es-CL'
  ])('shows the tab in Spanish in %s', (language) => {
    const catalog = catalogue(language);
    const untranslated = keys.filter((key) => lookup(catalog, key) === lookup(english, key));
    expect(untranslated).toEqual([]);
    expect(lookup(catalog, 'labels.heading.Balance on Date')).toBe('Saldo a una fecha');
    expect(lookup(catalog, 'mxIva.statement.requestedAsOf')).toBe('Solicitado al');
    expect(lookup(catalog, 'mxIva.statement.codes.VIGENTE')).toBe('VIGENTE');
  });
});
