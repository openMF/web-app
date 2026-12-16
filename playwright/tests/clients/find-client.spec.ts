/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Clients: a client is found by name in the clients list and opened
 * from there.
 *
 * Two clients are created through the API. The search for the first
 * one must show it and must not show the second.
 *
 * Portability: specs talk to page objects only. No selector, no route
 * and no framework detail belongs in this file.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { createTestClient } from '../../factories/client.factory';
import { ClientsListPage } from '../../pages/clients-list.page';
import { ClientViewPage } from '../../pages/client-view.page';

test.describe('Clients · Find', () => {
  test('finds a client by name in the clients list and opens it @smoke', async ({ page, apiSetup, cleanupGuard }) => {
    const client = await createTestClient(apiSetup, cleanupGuard);
    const otherClient = await createTestClient(apiSetup, cleanupGuard);

    const listPage = new ClientsListPage(page);
    const viewPage = new ClientViewPage(page, client.resourceId);

    await listPage.navigate();
    await listPage.waitForLoad();
    await listPage.search(client.displayName);

    await expect(listPage.rowByName(client.displayName)).toBeVisible();
    await expect(listPage.rowByName(otherClient.displayName)).toHaveCount(0);

    await listPage.openClient(client.displayName);
    await viewPage.waitForLoad();
  });
});
