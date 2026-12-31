/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { ClientsService } from '../clients.service';
import { GroupsService } from 'app/groups/groups.service';
import { ProductsService } from 'app/products/products.service';
import { ClientActionsResolver } from './client-actions.resolver';

describe('ClientActionsResolver', () => {
  const transferDate = [
    2026,
    12,
    26
  ];
  let resolver: ClientActionsResolver;
  let clientsService: { getClientTransferProposalDate: jest.Mock; getClientData: jest.Mock };
  let groupsService: { getGroupsByOfficeId: jest.Mock };

  const resolve = (name: string) =>
    firstValueFrom(
      resolver.resolve({ paramMap: convertToParamMap({ name, clientId: '5' }) } as unknown as ActivatedRouteSnapshot)
    );

  beforeEach(() => {
    clientsService = {
      getClientTransferProposalDate: jest.fn(() => of(transferDate)),
      getClientData: jest.fn(() => of({ transferToOfficeId: 3, groups: [{ id: 71 }] }))
    };
    groupsService = {
      getGroupsByOfficeId: jest.fn(() =>
        of([
          { id: 72, name: 'North Group', active: true },
          { id: 73, name: 'Pending Group', active: false }
        ])
      )
    };
    TestBed.configureTestingModule({
      providers: [
        ClientActionsResolver,
        { provide: ClientsService, useValue: clientsService },
        { provide: GroupsService, useValue: groupsService },
        { provide: ProductsService, useValue: {} }
      ]
    });
    resolver = TestBed.inject(ClientActionsResolver);
  });

  it('gets the active groups of the new office for a client who is in a group', async () => {
    const data = await resolve('Accept Transfer');

    expect(groupsService.getGroupsByOfficeId).toHaveBeenCalledWith(3);
    expect(data).toEqual({ transferDate, groups: [{ id: 72, name: 'North Group', active: true }] });
  });

  it('does not get the groups for a client who is not in a group', async () => {
    clientsService.getClientData.mockReturnValue(of({ transferToOfficeId: 3, groups: [] }));

    expect(await resolve('Accept Transfer')).toEqual({ transferDate, groups: null });
    expect(groupsService.getGroupsByOfficeId).not.toHaveBeenCalled();
  });

  it('still gets only the transfer date for the other transfer actions', async () => {
    expect(await resolve('Undo Transfer')).toEqual(transferDate);
    expect(await resolve('Reject Transfer')).toEqual(transferDate);
    expect(clientsService.getClientData).not.toHaveBeenCalled();
  });
});
