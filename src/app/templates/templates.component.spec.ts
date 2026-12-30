/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { TemplatesService } from './templates.service';
import { TemplatesComponent } from './templates.component';

const TEMPLATES = [
  { id: 1, name: 'Contract', entity: 'loan', type: 'Document', text: '<p>Hello</p>' },
  { id: 2, name: 'Greeting', entity: 'client', type: 'SMS', text: 'Hi' }
];

describe('TemplatesComponent', () => {
  const create = () =>
    createListPage(TemplatesComponent, [
      { provide: TemplatesService, useValue: { getTemplates: () => of(TEMPLATES) } }
    ]);

  it('shows the templates', () => {
    expect(create().rows()).toEqual([
      [
        'Contract',
        'Loan',
        'Document'
      ],
      [
        'Greeting',
        'Client',
        'SMS'
      ]
    ]);
  });

  it('shows the details of a template', () => {
    const page = create();
    page.select('Greeting');
    expect(page.details()).toEqual([
      'labels.inputs.Entity: Client',
      'labels.inputs.Type: SMS'
    ]);
  });
});
