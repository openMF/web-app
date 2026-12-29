/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { SystemService } from '../system.service';
import { AccountNumberPreferencesComponent } from './account-number-preferences.component';

const PREFERENCES = [
  { id: 1, accountType: { value: 'LOAN' }, prefixType: { value: 'LOAN_PRODUCT_SHORT_NAME' } },
  { id: 2, accountType: { value: 'CLIENT' } }
];

describe('AccountNumberPreferencesComponent', () => {
  const create = () =>
    createListPage(AccountNumberPreferencesComponent, [
      { provide: SystemService, useValue: { getAccountNumberPreferences: () => of(PREFERENCES) } }
    ]);

  it('shows the preferences as words, also without a prefix', () => {
    expect(create().rows()).toEqual([
      [
        'Loan',
        'Loan Product Short Name'
      ],
      [
        'Client',
        '–'
      ]
    ]);
  });

  it('shows the details of a preference', () => {
    const page = create();
    page.select('Loan');
    expect(page.details()).toEqual(['labels.inputs.Prefix Type: Loan Product Short Name']);
  });
});
