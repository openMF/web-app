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
import { EMPLOYEES_LIST_SELECTORS } from '../../config/selectors';

/**
 * EmployeesListPage — Page Object for Manage Employees
 * (`/#/organization/employees`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `EMPLOYEES_LIST_SELECTORS`
 *   - routes:    `ROUTES.employees`
 */
export class EmployeesListPage extends BasePage {
  readonly url = ROUTES.employees;

  // ── Locators ───────────────────────────────────────────────────────

  /** Button that opens the create employee form. */
  get createEmployeeButton(): Locator {
    return this.page.getByRole('button', { name: EMPLOYEES_LIST_SELECTORS.createEmployeeButton });
  }

  /** Box that searches the employees by name, office or mobile number. */
  get filterInput(): Locator {
    return this.page.getByRole('searchbox', { name: EMPLOYEES_LIST_SELECTORS.filterInput });
  }

  /**
   * The row of the employee with the given first name. The page opens as
   * a tree of offices; a search opens the offices of the matching employees.
   */
  employeeRow(firstname: string): Locator {
    return this.page.getByRole('row').filter({ hasText: firstname });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the list is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/organization\/employees$/);
    await this.waitForVisible(this.createEmployeeButton, 30000);
    await this.waitForVisible(this.filterInput, 15000);
  }

  /**
   * Filters the employees.
   * @param text - Filter text
   */
  async search(text: string): Promise<void> {
    await this.filterInput.fill(text);
  }

  /** Opens the create employee form. */
  async openCreateForm(): Promise<void> {
    await this.createEmployeeButton.click();
  }
}
