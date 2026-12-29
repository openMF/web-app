/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { OrganizationService } from '../organization.service';
import { LoanOriginatorsComponent } from './loan-originators.component';

const ORIGINATORS = [
  {
    id: 1,
    externalId: 'orig-001',
    name: 'City Motors',
    status: 'ACTIVE',
    originatorType: { id: 1, name: 'Merchant' },
    channelType: { id: 5, name: 'Online' }
  },
  { id: 3, externalId: 'orig-003', name: 'Partner Bank', status: 'PENDING' }
];

const deleteLoanOriginator = jest.fn(() => of({ resourceId: 1 }));

describe('LoanOriginatorsComponent', () => {
  const create = () =>
    createListPage(LoanOriginatorsComponent, [
      { provide: OrganizationService, useValue: { getLoanOriginators: () => of(ORIGINATORS), deleteLoanOriginator } },
      { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } }
    ]);

  it('shows the originators, also without a type or channel', () => {
    expect(create().rows()).toEqual([
      [
        'City Motors',
        'orig-001',
        'Merchant',
        'Online',
        'labels.inputs.Active'
      ],
      [
        'Partner Bank',
        'orig-003',
        '–',
        '–',
        'labels.status.Pending'
      ]
    ]);
  });

  it('shows the details of an originator', () => {
    const page = create();
    page.select('City Motors');
    expect(page.details()).toEqual([
      'labels.inputs.Id: 1',
      'labels.inputs.External Id: orig-001',
      'labels.inputs.Originator Type: Merchant',
      'labels.inputs.Channel Type: Online'
    ]);
  });

  it('deletes an originator', () => {
    const page = create();
    page.click(page.button('labels.buttons.Delete City Motors'));
    expect(deleteLoanOriginator).toHaveBeenCalledWith(1);
  });
});
