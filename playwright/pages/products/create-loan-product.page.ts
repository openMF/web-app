/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator } from '@playwright/test';

import { BasePage } from '../BasePage';
import { ROUTES, appRoutePath } from '../../config/routes';
import { CREATE_LOAN_PRODUCT_SELECTORS } from '../../config/selectors';
import { selectOption } from '../material-form-helpers';

/**
 * The fields of the create loan product form that have no default.
 * Everything else keeps the value the form proposes.
 */
export interface LoanProductFormData {
  name: string;
  /** At most four characters, unique among the loan products. */
  shortName: string;
  /** Currency name as shown in the dropdown, e.g. `'US Dollar'`. */
  currency: string;
  decimalPlaces: number;
  principal: number;
  numberOfRepayments: number;
  /** Nominal interest rate per period, in percent. */
  interestRate: number;
  /** Repaid every this many periods. */
  repaidEvery: number;
}

/**
 * CreateLoanProductPage — Page Object for the step-by-step create loan
 * product form (`/#/products/loan-products/create/classic`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `CREATE_LOAN_PRODUCT_SELECTORS`
 *   - routes:    `ROUTES.loanProductCreate`
 */
export class CreateLoanProductPage extends BasePage {
  readonly url = ROUTES.loanProductCreate;

  // ── Locators ───────────────────────────────────────────────────────

  get nameInput(): Locator {
    return this.page.locator(CREATE_LOAN_PRODUCT_SELECTORS.nameInput);
  }

  get submitButton(): Locator {
    return this.page.getByRole('button', { name: CREATE_LOAN_PRODUCT_SELECTORS.submitButton });
  }

  /** The header of a step. */
  stepHeader(name: RegExp): Locator {
    return this.page.getByRole(CREATE_LOAN_PRODUCT_SELECTORS.stepHeaderRole, { name });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the form is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/products\/loan-products\/create\/classic/);
    await this.waitForVisible(this.nameInput, 30000);
  }

  /**
   * Fills the fields that have no default, step by step.
   * @param data - See {@link LoanProductFormData}
   */
  async fill(data: LoanProductFormData): Promise<void> {
    const s = CREATE_LOAN_PRODUCT_SELECTORS;

    await this.nameInput.fill(data.name);
    await this.page.locator(s.shortNameInput).fill(data.shortName);

    await this.openStep(s.stepCurrency);
    await selectOption(this.page, this.page.locator(s.currencyDropdown), data.currency, { exact: true });
    await this.page.locator(s.decimalPlacesInput).fill(String(data.decimalPlaces));

    await this.openStep(s.stepTerms);
    await this.page.locator(s.principalInput).fill(String(data.principal));
    await this.page.locator(s.numberOfRepaymentsInput).fill(String(data.numberOfRepayments));
    await this.page.locator(s.interestRateInput).fill(String(data.interestRate));
    await this.page.locator(s.repaidEveryInput).fill(String(data.repaidEvery));
  }

  /** Opens the Preview step, submits and waits until the app has left the form. */
  async submit(): Promise<void> {
    await this.openStep(CREATE_LOAN_PRODUCT_SELECTORS.stepPreview);
    await expect(this.submitButton).toBeEnabled();
    await this.submitButton.click();
    await this.page.waitForURL((url) => !appRoutePath(url).includes('/loan-products/create'), { timeout: 30000 });
  }

  /** Opens a step by its header and waits until it is the selected one. */
  private async openStep(name: RegExp): Promise<void> {
    const header = this.stepHeader(name);
    await this.waitForVisible(header, 15000);
    await header.click();
    await expect(header).toHaveAttribute('aria-selected', 'true');
  }
}
