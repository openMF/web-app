/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Roles and permissions: a user whose role can read everything and
 * change nothing can open a client and is refused when creating one.
 *
 * The role and the user are created through the API. The user then
 * logs in through the login page, so the app works with the
 * permissions it got from that login.
 *
 * How an app refuses differs (one blocks the page, the other shows the
 * answer of the backend), so that part is inside the page object.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { createTestClient } from '../../factories/client.factory';
import { createTestRole, createTestUser } from '../../factories/user.factory';
import { LoginPage } from '../../pages/login.page';
import { ClientsListPage } from '../../pages/clients-list.page';
import { ClientViewPage } from '../../pages/client-view.page';
import { CreateClientPage, type GeneralStepData } from '../../pages/create-client.page';

// The suite starts logged in as the super user. This spec logs in as
// its own user, so it starts from the login page.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Roles and permissions · Restricted user', () => {
  test('a read-only user can open a client and cannot create one @smoke', async ({
    page,
    fineractApi,
    apiSetup,
    cleanupGuard
  }) => {
    const role = await createTestRole(apiSetup, cleanupGuard, { permissions: ['ALL_FUNCTIONS_READ'] });
    const user = await createTestUser(apiSetup, cleanupGuard, { roles: [role.resourceId] });
    const existingClient = await createTestClient(apiSetup, cleanupGuard);

    const office = (await fineractApi.getOffices()).find((candidate) => candidate.id === user.officeId);
    const formData: GeneralStepData = {
      office: office.name,
      legalForm: 'PERSON',
      firstname: `Refused${Date.now()}`,
      lastname: 'Client',
      submittedOnDate: '01 January 2024'
    };

    const loginPage = new LoginPage(page);
    await loginPage.navigate();
    await loginPage.loginAndWaitForDashboard(user.username, user.password);

    // Reading is allowed.
    const clientViewPage = new ClientViewPage(page, existingClient.resourceId);
    await clientViewPage.navigate();
    await clientViewPage.waitForLoad();

    // Creating is refused.
    const clientsListPage = new ClientsListPage(page);
    const createClientPage = new CreateClientPage(page);
    await clientsListPage.navigate();
    await clientsListPage.waitForLoad();
    await clientsListPage.clickCreateClient();
    await createClientPage.expectCreateRefused(formData, 'CREATE_CLIENT');

    // Nothing was created behind the refusal.
    const found = await fineractApi.findClientsByDisplayName(`${formData.firstname} ${formData.lastname}`);
    expect(found).toHaveLength(0);
  });
});
