/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Organization: an office and an employee can be created through the
 * forms.
 *
 * Fineract has no delete for offices and employees, so both stay in
 * the test database. Their names are unique per run.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { generateE2EName } from '../../utils/naming';
import { OfficesListPage } from '../../pages/organization/offices-list.page';
import { CreateOfficePage } from '../../pages/organization/create-office.page';
import { EmployeesListPage } from '../../pages/organization/employees-list.page';
import { CreateEmployeePage } from '../../pages/organization/create-employee.page';

const OPENED_ON_DATE = '02 January 2024';
const JOINING_DATE = '03 January 2024';

/** Fineract accepts a mobile number for one employee only. */
function uniqueMobileNumber(): string {
  return `+1555${String(Date.now() % 10_000_000).padStart(7, '0')}`;
}

test.describe('Organization · Offices and employees', () => {
  test('creates an office @smoke', async ({ page, fineractApi }) => {
    const headOffice = (await fineractApi.getOffices()).find((office) => office.parentId === undefined);
    expect(headOffice, 'the head office').toBeDefined();
    const name = generateE2EName('office');

    const listPage = new OfficesListPage(page);
    const createPage = new CreateOfficePage(page);

    await listPage.navigate();
    await listPage.openCreateForm();
    await createPage.waitForLoad();
    await createPage.fill({ name, parentOffice: headOffice.name, openedOn: OPENED_ON_DATE, externalId: name });
    await createPage.submit();

    const created = (await fineractApi.getOffices()).find((office) => office.name === name);
    expect(created, `an office named ${name}`).toBeDefined();
    expect(created.parentId).toBe(headOffice.id);
    expect(created.externalId).toBe(name);
    expect(created.openingDate).toEqual([
      2024,
      1,
      2
    ]);

    // The new office is in the list.
    await listPage.navigate();
    await listPage.search(name);
    await expect(listPage.officeRow(name)).toBeVisible();
  });

  test('creates an employee @smoke', async ({ page, fineractApi }) => {
    const headOffice = (await fineractApi.getOffices()).find((office) => office.parentId === undefined);
    expect(headOffice, 'the head office').toBeDefined();
    const firstname = generateE2EName('emp');
    const lastname = 'Employee';
    const mobileNumber = uniqueMobileNumber();

    const listPage = new EmployeesListPage(page);
    const createPage = new CreateEmployeePage(page);

    await listPage.navigate();
    await listPage.openCreateForm();
    await createPage.waitForLoad();
    await createPage.fill({
      office: headOffice.name,
      firstname,
      lastname,
      isLoanOfficer: true,
      mobileNumber,
      joiningDate: JOINING_DATE
    });
    await createPage.submit();

    const created = (await fineractApi.getStaff(headOffice.id)).find((staff) => staff.firstname === firstname);
    expect(created, `an employee named ${firstname}`).toBeDefined();
    expect(created.lastname).toBe(lastname);
    expect(created.officeId).toBe(headOffice.id);
    expect(created.isLoanOfficer).toBe(true);
    expect(created.mobileNo).toBe(mobileNumber);
    expect(created.isActive).toBe(true);
    // Fineract returns this date as [2024, 1, 3] or as "2024-01-03",
    // depending on its version.
    expect([
      JSON.stringify([
        2024,
        1,
        3
      ]),
      JSON.stringify('2024-01-03')
    ]).toContain(JSON.stringify(created.joiningDate));

    // The new employee is in the list.
    await listPage.navigate();
    await listPage.search(firstname);
    await expect(listPage.employeeRow(firstname)).toBeVisible();
  });
});
