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
import { CREATE_EMPLOYEE_SELECTORS } from '../../config/selectors';
import { fillDateField, selectOption } from '../material-form-helpers';

/** Values of the create employee form. */
export interface EmployeeFormData {
  /** Name of the office as shown in the dropdown. */
  office: string;
  firstname: string;
  lastname: string;
  isLoanOfficer: boolean;
  /** Mobile number: digits with an optional leading `+`, 7 to 15 digits. */
  mobileNumber: string;
  /** Joining date in the tenant display format, e.g. `'02 January 2024'`. */
  joiningDate: string;
}

/**
 * CreateEmployeePage — Page Object for the create employee form
 * (`/#/organization/employees/create`).
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `CREATE_EMPLOYEE_SELECTORS`
 *   - routes:    `ROUTES.employeeCreate`
 */
export class CreateEmployeePage extends BasePage {
  readonly url = ROUTES.employeeCreate;

  // ── Locators ───────────────────────────────────────────────────────

  get officeDropdown(): Locator {
    return this.page.locator(CREATE_EMPLOYEE_SELECTORS.officeDropdown);
  }

  get firstnameInput(): Locator {
    return this.page.locator(CREATE_EMPLOYEE_SELECTORS.firstnameInput);
  }

  get lastnameInput(): Locator {
    return this.page.locator(CREATE_EMPLOYEE_SELECTORS.lastnameInput);
  }

  get loanOfficerCheckbox(): Locator {
    return this.page.getByRole('checkbox', { name: CREATE_EMPLOYEE_SELECTORS.loanOfficerCheckbox });
  }

  get mobileNumberInput(): Locator {
    return this.page.locator(CREATE_EMPLOYEE_SELECTORS.mobileNumberInput);
  }

  get joiningDateInput(): Locator {
    return this.page.locator(CREATE_EMPLOYEE_SELECTORS.joiningDateInput);
  }

  get submitButton(): Locator {
    return this.page.getByRole('button', { name: CREATE_EMPLOYEE_SELECTORS.submitButton });
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Waits until the form is loaded and interactive. */
  async waitForLoad(): Promise<void> {
    await expect(this.page).toHaveURL(/\/organization\/employees\/create/);
    await this.waitForVisible(this.firstnameInput, 30000);
  }

  /**
   * Fills the form.
   * @param data - See {@link EmployeeFormData}
   */
  async fill(data: EmployeeFormData): Promise<void> {
    await selectOption(this.page, this.officeDropdown, data.office, { exact: true });
    await this.firstnameInput.fill(data.firstname);
    await this.lastnameInput.fill(data.lastname);
    await this.loanOfficerCheckbox.setChecked(data.isLoanOfficer);
    await this.mobileNumberInput.fill(data.mobileNumber);
    await fillDateField(this.joiningDateInput, data.joiningDate);
  }

  /** Submits the form and waits until the app has left it. */
  async submit(): Promise<void> {
    await expect(this.submitButton).toBeEnabled();
    await this.submitButton.click();
    await this.page.waitForURL((url) => !appRoutePath(url).endsWith('/employees/create'), { timeout: 30000 });
  }
}
