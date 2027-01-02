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
import { CREATE_GL_ACCOUNT_SELECTORS } from '../../config/selectors';
import { selectOption } from '../material-form-helpers';

/** Values of the required fields of the create GL account form. */
export interface GlAccountFormData {
  /** Account type as shown in the dropdown, e.g. `'ASSET'`. */
  type: string;
  name: string;
  /** Account usage as shown in the dropdown, e.g. `'DETAIL'`. */
  usage: string;
  glCode: string;
}

/**
 * CreateGlAccountPage — Page Object for the create GL account form
 * (`/#/accounting/chart-of-accounts/gl-accounts/create`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `CREATE_GL_ACCOUNT_SELECTORS`
 *   - routes:    `ROUTES.glAccountCreate`
 */
export class CreateGlAccountPage extends BasePage {
  readonly url = ROUTES.glAccountCreate;

  // ── Locators ───────────────────────────────────────────────────────

  get typeDropdown(): Locator {
    return this.page.locator(CREATE_GL_ACCOUNT_SELECTORS.typeDropdown);
  }

  get nameInput(): Locator {
    return this.page.locator(CREATE_GL_ACCOUNT_SELECTORS.nameInput);
  }

  get usageDropdown(): Locator {
    return this.page.locator(CREATE_GL_ACCOUNT_SELECTORS.usageDropdown);
  }

  get glCodeInput(): Locator {
    return this.page.locator(CREATE_GL_ACCOUNT_SELECTORS.glCodeInput);
  }

  get submitButton(): Locator {
    return this.page.getByRole('button', { name: CREATE_GL_ACCOUNT_SELECTORS.submitButton });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the form is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/accounting\/chart-of-accounts\/gl-accounts\/create/);
    await this.waitForVisible(this.nameInput, 30000);
  }

  /**
   * Fills the required fields.
   * @param data - See {@link GlAccountFormData}
   */
  async fill(data: GlAccountFormData): Promise<void> {
    await selectOption(this.page, this.typeDropdown, data.type, { exact: true });
    await this.nameInput.fill(data.name);
    await selectOption(this.page, this.usageDropdown, data.usage, { exact: true });
    await this.glCodeInput.fill(data.glCode);
  }

  /** Submits the form and waits until the app has left it. */
  async submit(): Promise<void> {
    await expect(this.submitButton).toBeEnabled();
    await this.submitButton.click();
    await this.page.waitForURL((url) => !appRoutePath(url).endsWith('/gl-accounts/create'), { timeout: 30000 });
  }
}
