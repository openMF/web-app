/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Products: a loan product and a savings product can be created
 * through the step-by-step forms.
 *
 * Only the fields without a default are filled. The product is then
 * read back through the API. Fineract has no delete for loan products,
 * so that one stays in the test database. The savings product is
 * removed.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { generateE2EName } from '../../utils/naming';
import { CreateLoanProductPage } from '../../pages/products/create-loan-product.page';
import { CreateSavingsProductPage } from '../../pages/products/create-savings-product.page';

const CURRENCY = { code: 'USD', name: 'US Dollar' };

/** A short name is at most four characters and unique per product type. */
function uniqueShortName(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

test.describe('Products · Create', () => {
  test('creates a loan product @smoke', async ({ page, fineractApi }) => {
    const name = generateE2EName('loanproduct');
    const createPage = new CreateLoanProductPage(page);

    await createPage.navigate();
    await createPage.fill({
      name,
      shortName: uniqueShortName(),
      currency: CURRENCY.name,
      decimalPlaces: 2,
      principal: 1000,
      numberOfRepayments: 12,
      interestRate: 1,
      repaidEvery: 1
    });
    await createPage.submit();

    const created = (await fineractApi.getLoanProducts()).find((product) => product.name === name);
    expect(created, `a loan product named ${name}`).toBeDefined();
    expect(created.currency?.code).toBe(CURRENCY.code);
    expect(created.principal).toBe(1000);
    expect(created.numberOfRepayments).toBe(12);
    expect(created.interestRatePerPeriod).toBe(1);
    expect(created.repaymentEvery).toBe(1);
  });

  test('creates a savings product @smoke', async ({ page, fineractApi, cleanupGuard }) => {
    const name = generateE2EName('savingsproduct');
    const createPage = new CreateSavingsProductPage(page);

    await createPage.navigate();
    await createPage.fill({
      name,
      shortName: uniqueShortName(),
      currency: CURRENCY.name,
      decimalPlaces: 2,
      nominalAnnualInterestRate: 5
    });
    await createPage.submit();

    const created = (await fineractApi.getSavingsProducts()).find((product) => product.name === name);
    expect(created, `a savings product named ${name}`).toBeDefined();
    cleanupGuard.register(`savingsProduct:${created.id}`, () => fineractApi.deleteSavingsProduct(created.id));
    expect(created.currency?.code).toBe(CURRENCY.code);
    expect(created.nominalAnnualInterestRate).toBe(5);
  });
});
