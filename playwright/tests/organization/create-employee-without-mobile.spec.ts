/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * An employee can be created without a mobile number.
 *
 * The mobile number is optional in the form. The form used to send
 * `mobileNo: ""` when it was left empty, and Fineract refused the
 * request (WEB-1687).
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { generateE2EName } from '../../utils/naming';
import { CreateEmployeePage } from '../../pages/organization/create-employee.page';

test.describe('Organization · Employees', () => {
  test('creates an employee without a mobile number', async ({ page, fineractApi }) => {
    const headOffice = (await fineractApi.getOffices()).find((office) => office.parentId === undefined);
    expect(headOffice, 'the head office').toBeDefined();
    const firstname = generateE2EName('emp');

    const createPage = new CreateEmployeePage(page);
    await createPage.navigate();
    await createPage.fill({
      office: headOffice.name,
      firstname,
      lastname: 'Employee',
      isLoanOfficer: false,
      mobileNumber: '',
      joiningDate: '03 January 2024'
    });
    await createPage.submitButton.click();

    await expect
      .poll(async () => (await fineractApi.getStaff(headOffice.id)).some((staff) => staff.firstname === firstname), {
        timeout: 10000
      })
      .toBe(true);
  });
});
