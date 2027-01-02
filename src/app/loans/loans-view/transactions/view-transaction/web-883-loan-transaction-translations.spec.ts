/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

const localeFiles = [
  'az-AZ.json',
  'cs-CS.json',
  'de-DE.json',
  'en-US.json',
  'es-CL.json',
  'es-MX.json',
  'fr-FR.json',
  'it-IT.json',
  'ko-KO.json',
  'lt-LT.json',
  'lv-LV.json',
  'ne-NE.json',
  'pt-PT.json',
  'sw-SW.json'
];

const transactionLabelKeys = [
  'Transaction Id',
  'Repayment Transaction',
  'Transaction Date',
  'Currency',
  'Amount',
  'External Id',
  'Classification',
  'Reversed On Date',
  'Reversal External Id',
  'Linked Transactions'
];

function readTranslations(localeFile: string): Record<string, Record<string, Record<string, string>>> {
  return JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations', localeFile), 'utf8'));
}

function inputLabel(translations: Record<string, Record<string, Record<string, string>>>, key: string): string {
  return translations.labels?.inputs?.[key];
}

describe('WEB-883 loan transaction translations', () => {
  it('looks every field label up under labels.inputs in the template', () => {
    const template = readFileSync(join(__dirname, 'view-transaction.component.html'), 'utf8');

    transactionLabelKeys.forEach((key) => {
      expect(template).toContain(`'${key}' | translateKey: 'inputs'`);
      expect(template).not.toContain(`'${key}' | translateKey: 'catalogs'`);
      expect(template).not.toContain(`'${key}' | translate }}`);
    });
  });

  it.each(localeFiles)('defines every field label under labels.inputs for %s', (localeFile: string) => {
    const translations = readTranslations(localeFile);

    transactionLabelKeys.forEach((key) => {
      expect(inputLabel(translations, key)).toBeTruthy();
    });
  });

  it('defines the field labels in Spanish', () => {
    [
      'es-MX.json',
      'es-CL.json'
    ].forEach((localeFile) => {
      const translations = readTranslations(localeFile);

      transactionLabelKeys.forEach((key) => {
        expect(inputLabel(translations, key)).not.toBe(key);
      });
    });
  });
});
