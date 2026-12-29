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
import { ManageHooksComponent } from './manage-hooks.component';

const HOOKS = [
  {
    id: 1,
    name: 'Web',
    displayName: 'New clients',
    isActive: true,
    createdAt: [
      2026,
      1,
      2
    ],
    updatedAt: [
      2026,
      1,
      3
    ],
    events: [
      { actionName: 'CREATE', entityName: 'CLIENT' },
      { actionName: 'CLOSE', entityName: 'CLIENT' }
    ],
    config: [
      { fieldName: 'Content Type', fieldValue: 'json' },
      { fieldName: 'Payload URL', fieldValue: 'https://example.com' }
    ]
  },
  {
    id: 2,
    name: 'SMS Bridge',
    displayName: 'Messages',
    isActive: false,
    config: [{ fieldName: 'SMS Provider Token', fieldValue: 'secret' }]
  }
];

describe('ManageHooksComponent', () => {
  const create = () =>
    createListPage(ManageHooksComponent, [
      { provide: SystemService, useValue: { getHooks: () => of(HOOKS) } }
    ]);

  it('shows the hooks', () => {
    expect(create().rows()).toEqual([
      [
        'New clients',
        'labels.text.Web',
        '03 January 2026',
        'labels.inputs.Active'
      ],
      [
        'Messages',
        'labels.text.SMS Bridge',
        '–',
        'labels.catalogs.Inactive'
      ]
    ]);
  });

  it('shows where a hook sends its events', () => {
    const page = create();
    page.select('New clients');
    expect(page.details()).toEqual([
      'labels.inputs.Hook Template: labels.text.Web',
      'labels.inputs.Payload URL: https://example.com',
      'labels.inputs.Content Type: json',
      'labels.inputs.Activation Date: 02 January 2026',
      'labels.inputs.Updated on: 03 January 2026',
      'labels.inputs.Events: CREATE - CLIENT, CLOSE - CLIENT'
    ]);
  });

  it('does not show the token of the SMS provider', () => {
    const page = create();
    page.select('Messages');
    expect(page.text(page.element)).not.toContain('secret');
  });
});
