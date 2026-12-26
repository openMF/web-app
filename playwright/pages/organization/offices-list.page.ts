/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator } from '@playwright/test';

import { BasePage } from '../BasePage';
import { ROUTES } from '../../config/routes';
import { OFFICES_LIST_SELECTORS } from '../../config/selectors';

/**
 * OfficesListPage — Page Object for Manage Offices
 * (`/#/organization/offices`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `OFFICES_LIST_SELECTORS`
 *   - routes:    `ROUTES.offices`
 */
export class OfficesListPage extends BasePage {
  readonly url = ROUTES.offices;

  // ── Locators ───────────────────────────────────────────────────────

  /** Button that opens the create office form. */
  get createOfficeButton(): Locator {
    return this.page.getByRole('button', { name: OFFICES_LIST_SELECTORS.createOfficeButton });
  }

  /** Search box that filters by office name or external id. */
  get searchInput(): Locator {
    return this.page.getByRole('searchbox', { name: OFFICES_LIST_SELECTORS.searchInput });
  }

  /** The row of the office with the given name. */
  officeRow(name: string): Locator {
    return this.page.getByRole('row').filter({ hasText: name });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the list is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/organization\/offices$/);
    await this.waitForVisible(this.createOfficeButton, 30000);
    await this.waitForVisible(this.searchInput, 15000);
  }

  /**
   * Filters the offices by name or external id.
   * @param text - Search text
   */
  async search(text: string): Promise<void> {
    await this.searchInput.fill(text);
  }

  /** Opens the create office form. */
  async openCreateForm(): Promise<void> {
    await this.createOfficeButton.click();
  }
}
