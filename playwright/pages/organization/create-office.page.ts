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
import { CREATE_OFFICE_SELECTORS } from '../../config/selectors';
import { fillDateField, selectOption } from '../material-form-helpers';

/** Values of the create office form. */
export interface OfficeFormData {
  name: string;
  /** Name of the parent office as shown in the dropdown. */
  parentOffice: string;
  /** Opening date in the tenant display format, e.g. `'02 January 2024'`. */
  openedOn: string;
  externalId: string;
}

/**
 * CreateOfficePage — Page Object for the create office form
 * (`/#/organization/offices/create`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `CREATE_OFFICE_SELECTORS`
 *   - routes:    `ROUTES.officeCreate`
 */
export class CreateOfficePage extends BasePage {
  readonly url = ROUTES.officeCreate;

  // ── Locators ───────────────────────────────────────────────────────

  get nameInput(): Locator {
    return this.page.locator(CREATE_OFFICE_SELECTORS.nameInput);
  }

  get parentOfficeDropdown(): Locator {
    return this.page.locator(CREATE_OFFICE_SELECTORS.parentOfficeDropdown);
  }

  get openedOnInput(): Locator {
    return this.page.locator(CREATE_OFFICE_SELECTORS.openedOnInput);
  }

  get externalIdInput(): Locator {
    return this.page.locator(CREATE_OFFICE_SELECTORS.externalIdInput);
  }

  get submitButton(): Locator {
    return this.page.getByRole('button', { name: CREATE_OFFICE_SELECTORS.submitButton });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the form is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/organization\/offices\/create/);
    await this.waitForVisible(this.nameInput, 30000);
  }

  /**
   * Fills the form.
   * @param data - See {@link OfficeFormData}
   */
  async fill(data: OfficeFormData): Promise<void> {
    await this.nameInput.fill(data.name);
    await selectOption(this.page, this.parentOfficeDropdown, data.parentOffice, { exact: true });
    await fillDateField(this.openedOnInput, data.openedOn);
    await this.externalIdInput.fill(data.externalId);
  }

  /** Submits the form and waits until the app has left it. */
  async submit(): Promise<void> {
    await expect(this.submitButton).toBeEnabled();
    await this.submitButton.click();
    await this.page.waitForURL((url) => !appRoutePath(url).endsWith('/offices/create'), { timeout: 30000 });
  }
}
