/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test, expect } from '../../fixtures/test-fixtures';
import { ClientsListPage } from '../../pages/clients-list.page';
import { CreateClientPage } from '../../pages/create-client.page';
import { ClientViewPage } from '../../pages/client-view.page';
import type { GeneralStepData } from '../../types/test-data.types';

/**
 * The shortest way to a new client: the clients list, the create form
 * with its required fields, submit, and the client page.
 *
 * This file is the same in openMF/web-app and openMF/mifos-x-web-app-react.
 * Change it in both.
 */

const SUBMITTED_ON_DATE = '01 January 2024';

test.describe('Create client · smoke', () => {
  const createdClientIds: number[] = [];

  test.afterEach(async ({ fineractApi }) => {
    for (const clientId of createdClientIds.splice(0)) {
      try {
        await fineractApi.deleteClient(clientId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[create-client-smoke cleanup] client ${clientId} not deleted: ${message}`);
      }
    }
  });

  test('creates a pending client from the clients list @smoke', async ({ page, fineractApi }) => {
    const officeId = await fineractApi.getFirstOfficeId();
    const offices = await fineractApi.getOffices();
    const office = offices.find((candidate) => candidate.id === officeId);
    if (!office?.name) {
      throw new Error(`office ${officeId} has no name`);
    }

    const formData: GeneralStepData = {
      office: office.name,
      legalForm: 'PERSON',
      firstname: `Smoke${Date.now()}`,
      lastname: 'Client',
      submittedOnDate: SUBMITTED_ON_DATE
    };

    const clientsListPage = new ClientsListPage(page);
    const createClientPage = new CreateClientPage(page);

    await clientsListPage.navigate();
    await clientsListPage.waitForLoad();
    await clientsListPage.clickCreateClient();

    await createClientPage.waitForLoad();
    await createClientPage.fillGeneralStep(formData);

    // Some tenants switch on an Address step that has to hold one address
    // before the client can be submitted.
    if ((await createClientPage.stepHeader('Address').count()) > 0) {
      await createClientPage.goToStep('Address');
      await createClientPage.fillAddressStep([
        {
          street: '1 Test Street',
          addressLine1: '1 Test Street',
          city: 'Test City',
          postalCode: '00001'
        }
      ]);
    }

    const clientId = await createClientPage.previewAndSubmit();
    createdClientIds.push(clientId);

    const clientViewPage = new ClientViewPage(page, clientId);
    await clientViewPage.waitForLoad();

    const created = await fineractApi.getClient(clientId);
    expect(created.displayName).toBe(`${formData.firstname} ${formData.lastname}`);
    expect(created.officeId).toBe(officeId);
    expect(created.status?.value).toBe('Pending');
  });
});
