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
import { CHART_OF_ACCOUNTS_SELECTORS } from '../../config/selectors';

/**
 * ChartOfAccountsPage — Page Object for the chart of accounts
 * (`/#/accounting/chart-of-accounts`).
 *
 * The page opens as a tree grouped by account type. An account below a
 * collapsed group is not rendered, so {@link search} switches to the
 * flat list view first.
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `CHART_OF_ACCOUNTS_SELECTORS`
 *   - routes:    `ROUTES.chartOfAccounts`
 */
export class ChartOfAccountsPage extends BasePage {
  readonly url = ROUTES.chartOfAccounts;

  // ── Locators ───────────────────────────────────────────────────────

  /** Button that opens the create GL account form. */
  get addAccountButton(): Locator {
    return this.page.getByRole('button', { name: CHART_OF_ACCOUNTS_SELECTORS.addAccountButton });
  }

  /** Search box that filters by account name or GL code. */
  get searchInput(): Locator {
    return this.page.getByRole('searchbox', { name: CHART_OF_ACCOUNTS_SELECTORS.searchInput });
  }

  /** Toggle that switches from the tree to the flat list. */
  get listViewToggle(): Locator {
    return this.page.getByRole('radio', { name: CHART_OF_ACCOUNTS_SELECTORS.listViewToggle });
  }

  /** Account rows that match the current search. */
  get accountRows(): Locator {
    return this.page.locator(CHART_OF_ACCOUNTS_SELECTORS.accountRow);
  }

  /** The row of the account with the given GL code. */
  accountRow(glCode: string): Locator {
    return this.accountRows.filter({ has: this.page.getByRole('cell', { name: glCode, exact: true }) });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the chart of accounts is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/accounting\/chart-of-accounts$/);
    await this.waitForVisible(this.addAccountButton, 30000);
    await this.waitForVisible(this.searchInput, 15000);
  }

  /**
   * Filters the accounts by name or GL code, in the flat list view.
   * @param text - Search text
   */
  async search(text: string): Promise<void> {
    if (!(await this.listViewToggle.isChecked())) {
      await this.listViewToggle.click();
      await expect(this.listViewToggle).toBeChecked();
    }
    await this.searchInput.fill(text);
  }

  /** Opens the create GL account form. */
  async openCreateForm(): Promise<void> {
    await this.addAccountButton.click();
  }
}
