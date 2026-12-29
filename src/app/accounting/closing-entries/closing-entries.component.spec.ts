/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { AccountingService } from '../accounting.service';
import { ClosingEntriesComponent } from './closing-entries.component';

const CLOSURES = [
  {
    id: 1,
    officeName: 'Head Office',
    closingDate: [
      2025,
      10,
      5
    ],
    comments: 'Year-end close',
    createdByUsername: 'mifos',
    createdDate: [
      2025,
      10,
      6
    ],
    lastUpdatedByUsername: 'admin',
    lastUpdatedDate: [
      2025,
      10,
      7
    ]
  },
  { id: 2, officeName: 'alpha branch', closingDate: [
      2025,
      2,
      15
    ], createdByUsername: 'Admin' }
];

describe('ClosingEntriesComponent', () => {
  const open = jest.fn();

  const create = (wizard: Partial<ConfigurationWizardService> = {}) =>
    createListPage(ClosingEntriesComponent, [
      { provide: AccountingService, useValue: { getAccountingClosures: () => of(CLOSURES) } },
      { provide: ConfigurationWizardService, useValue: wizard },
      { provide: PopoverService, useValue: { open } }
    ]);

  beforeEach(() => open.mockReset());

  it('shows the closures, and sorts them by date', () => {
    const page = create();
    page.sort('labels.inputs.Closure Date');
    expect(page.rows()).toEqual([
      [
        'alpha branch',
        '15 February 2025',
        '–',
        'Admin'
      ],
      [
        'Head Office',
        '05 October 2025',
        'Year-end close',
        'mifos'
      ]
    ]);
  });

  it('shows the details of a closure', () => {
    const page = create();
    page.select('Head Office');
    expect(page.details()).toEqual([
      'labels.inputs.Closure Date: 05 October 2025',
      'labels.inputs.Comments: Year-end close',
      'labels.inputs.Created By: mifos',
      'labels.inputs.Closure Creation Date: 06 October 2025',
      'labels.inputs.Updated By: admin',
      'labels.inputs.Updated on: 07 October 2025'
    ]);
  });

  it('opens the View and Edit pages below "view"', () => {
    const page = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.select('Head Office');
    page.click(page.button('labels.buttons.View'));
    page.click(page.button('labels.buttons.Edit'));
    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/view/1',
      '/view/1/edit'
    ]);
  });

  it('points the setup wizard at the Create button or the table', fakeAsync(() => {
    const page = create({ showClosingEntriesPage: true, showClosingEntriesList: true });
    tick(200);
    expect(page.text(open.mock.calls[0][1])).toBe('labels.buttons.Create Closure');
    expect(open.mock.calls[1][1].querySelector('table')).not.toBeNull();
    expect(open.mock.calls.map((call) => call[2])).toEqual([
      'bottom',
      'top'
    ]);
  }));

  it('goes through the steps of the setup wizard', fakeAsync(() => {
    const wizard = { showClosingEntriesPage: true, showCreateJournalEntries: false };
    const page = create(wizard);
    tick(200);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const next = () => {
      const step = open.mock.lastCall![0].createEmbeddedView({ popover: { close: jest.fn() } });
      step.detectChanges();
      step.rootNodes
        .flatMap((node: Node) => (node instanceof HTMLElement ? Array.from(node.querySelectorAll('button')) : []))
        .find((button: HTMLElement) => page.text(button) === 'labels.buttons.Next')
        .click();
      tick(200);
    };
    next();
    expect(open.mock.lastCall![1].classList).toContain('list-page-toolbar');
    next();
    expect(open.mock.lastCall![1].querySelector('table')).not.toBeNull();
    next();
    expect(wizard).toEqual({
      showClosingEntriesPage: false,
      showClosingEntriesList: false,
      showCreateJournalEntries: true
    });
    expect(navigate).toHaveBeenCalledWith(['/accounting']);
  }));

  it('does not open the setup wizard otherwise', fakeAsync(() => {
    create();
    tick(200);
    expect(open).not.toHaveBeenCalled();
  }));
});
