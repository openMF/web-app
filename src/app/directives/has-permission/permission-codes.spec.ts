/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from '@jest/globals';

const appDir = join(process.cwd(), 'src/app');

/** The `code` of every permission from `GET /permissions` of Fineract. Add new codes to the file when Fineract gets them. */
const fineractPermissions: string[] = JSON.parse(
  readFileSync(join(appDir, 'directives/has-permission/fineract-permissions.json'), 'utf8')
);

/** Codes in use that Fineract does not have. Do not add codes of Fineract features here, fix the template instead. */
const NOT_IN_FINERACT = new Set<string>([
  'APPROVE_LOAN_CHECKER',
  'CHECK_SAVINGS_PRODUCT_POLICY',
  'CONVERT_CURRENCY',
  'CREATE_BASE_TELLER_CREDIT_PAYMENT',
  'CREATE_BASE_TELLER_RETURNED_CHECK_PAYMENT',
  'CREATE_BASE_TELLER_SERVICE_PAYMENT',
  'CREATE_EXCHANGERATE',
  'DELETE_EXCHANGERATE',
  'DELETE_OFFICE',
  'DELETE_SELFSERVICEUSER',
  'DELETE_TRANSFER_FEE',
  'DISABLE_OFFICE',
  'ENABLE_OFFICE',
  'READ_ANPA_ACCOUNTING',
  'READ_CONFIG_WIZARD',
  'READ_CONSOLIDATED_ISR_ELIGIBILITY',
  'READ_ENROLLMENT_STATUS',
  'READ_EXCHANGERATE',
  'READ_GUARANTEE_SWEEP',
  'READ_INVESTMENT_PRODUCT_POLICY',
  'READ_INVESTMENT_RATE',
  'READ_MAKERCHECKER',
  'READ_NOTIFICATION',
  'READ_PLANNED_SAVINGS',
  'READ_PRODUCT',
  'READ_SAVINGS_ACCOUNT_RELATIONSHIP',
  'READ_SELFSERVICEUSER',
  'READ_SERVICECATALOG',
  'READ_Staff Assignment History',
  'READ_TRANSFER_FEE',
  'SUBMIT_SAVINGS_PRODUCT_POLICY',
  'UPDATE_EXCHANGERATE',
  'UPDATE_LOAN_AVAILABLE_DISBURSEMENT_AMOUNT',
  'UPDATE_SAVINGS_PRODUCT_POLICY',
  'UPDATE_SELFSERVICEUSER',
  'UPDATE_TRANSFER_FEE'
]);

/** A text that is only compared, for example `type === 'working-capital'`, is not a permission code. */
const COMPARED_TEXT = /[!=]==?\s*'[^']*'|'[^']*'\s*[!=]==?/g;

/** Every permission code that a template passes to mifosxHasPermission. */
function templatePermissions(): { code: string; file: string }[] {
  return readdirSync(appDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .flatMap((file) => {
      const template = readFileSync(join(appDir, file), 'utf8');
      return Array.from(template.matchAll(/mifosxHasPermission\]?="([^"]*)"/g)).flatMap(
        ([
          ,
          expression
        ]) =>
          // A text that is joined with "+" is only a prefix, the full code is known at runtime
          Array.from(expression.replace(COMPARED_TEXT, '').matchAll(/'([^']*)'(\s*\+)?/g))
            .filter(
              ([
                ,
                ,
                plus
              ]) => !plus
            )
            .map(
              ([
                ,
                code
              ]) => ({ code, file })
            )
      );
    });
}

describe('Permission codes in templates', () => {
  it('finds the codes', () => {
    expect(templatePermissions().length).toBeGreaterThan(100);
  });

  it('checks only codes that Fineract has', () => {
    const known = new Set(fineractPermissions);
    const unknown = templatePermissions()
      .filter(({ code }) => !known.has(code) && !NOT_IN_FINERACT.has(code))
      .map(({ code, file }) => `${code} (${file})`);

    expect(unknown).toEqual([]);
  });
});
