/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, RouterModule, ROUTES } from '@angular/router';
import { describe, expect, it } from '@jest/globals';

import { CentersRoutingModule } from 'app/centers/centers-routing.module';
import { FixedDepositsRoutingModule } from 'app/deposits/fixed-deposits/fixed-deposits-routing.module';
import { RecurringDepositsRoutingModule } from 'app/deposits/recurring-deposits/recurring-deposits-routing.module';
import { GroupsRoutingModule } from 'app/groups/groups-routing.module';
import { OrganizationRoutingModule } from 'app/organization/organization-routing.module';
import { RecordDocumentsTabComponent } from './record-documents-tab.component';
import { RecordDocumentsResolver } from './record-documents.resolver';

/** The routes from the root to the documents tab, read from the routes the module registers. */
function pathToDocuments(routes: Route[]): Route[] | undefined {
  for (const route of routes) {
    if (route.component === RecordDocumentsTabComponent) {
      return [route];
    }
    const rest = pathToDocuments(route.children ?? []);
    if (rest) {
      return [
        route,
        ...rest
      ];
    }
  }
  return undefined;
}

describe('Documents tab routes', () => {
  it.each<[
      string,
      Type<unknown>,
      string,
      string
    ]>([
    [
      'group',
      GroupsRoutingModule,
      'groups',
      'groupId'
    ],
    [
      'center',
      CentersRoutingModule,
      'centers',
      'centerId'
    ],
    [
      'employee',
      OrganizationRoutingModule,
      'staff',
      'id'
    ],
    [
      'fixed deposit',
      FixedDepositsRoutingModule,
      'savings',
      'fixedDepositAccountId'
    ],
    [
      'recurring deposit',
      RecurringDepositsRoutingModule,
      'savings',
      'recurringDepositAccountId'
    ]
  ])('opens the documents of a %s', (_record, module, resource, param) => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        module
      ] });

    const path = pathToDocuments(TestBed.inject(ROUTES).flat());
    const documents = path.at(-1);

    expect(documents.path).toBe('documents');
    expect(documents.resolve).toEqual({ recordDocuments: RecordDocumentsResolver });
    expect(documents.data).toMatchObject({ documentsResource: resource, documentsRecordParam: param });
    // The tab reads the record id from this parameter, so the path above it has to have it.
    expect(path.map((route) => route.path)).toContain(`:${param}`);
  });
});
