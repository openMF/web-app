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
import { OrganizationService } from '../organization.service';
import { ManageFundsComponent } from './manage-funds.component';

const FUNDS = [
  { id: 1, name: 'Agri Loans', externalId: 'LEND0012' },
  { id: 2, name: 'Wallet' }
];

describe('ManageFundsComponent', () => {
  const open = jest.fn();

  const create = (wizard: Partial<ConfigurationWizardService> = {}) =>
    createListPage(ManageFundsComponent, [
      { provide: OrganizationService, useValue: { getFunds: () => of(FUNDS) } },
      { provide: ConfigurationWizardService, useValue: wizard },
      { provide: PopoverService, useValue: { open } }
    ]);

  beforeEach(() => open.mockReset());

  it('shows the funds', () => {
    const page = create();
    expect(page.rows()).toEqual([
      [
        'Agri Loans',
        'LEND0012'
      ],
      [
        'Wallet',
        '–'
      ]
    ]);
    page.select('Agri Loans');
    expect(page.details()).toEqual(['labels.inputs.External Id: LEND0012']);
  });

  it('points the setup wizard at the Create button', fakeAsync(() => {
    const page = create({ showManageFunds: true });
    tick(200);
    const [
      template,
      target,
      position
    ] = open.mock.calls[0];
    expect(page.text(target)).toBe('labels.buttons.Create Fund');
    expect(position).toBe('bottom');
    expect(template).toBeDefined();
  }));

  it('goes on to the reports step of the setup wizard', fakeAsync(() => {
    const wizard = { showManageFunds: true, showManageReports: false };
    create(wizard);
    tick(200);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const step = open.mock.calls[0][0].createEmbeddedView({ popover: { close: jest.fn() } });
    step.detectChanges();
    const next = step.rootNodes
      .flatMap((node: Node) => (node instanceof HTMLElement ? Array.from(node.querySelectorAll('button')) : []))
      .find((button: HTMLElement) => button.textContent?.trim() === 'labels.buttons.Next');
    next.click();
    expect(wizard).toEqual({ showManageFunds: false, showManageReports: true });
    expect(navigate).toHaveBeenCalledWith(['/system']);
  }));

  it('does not open the setup wizard otherwise', fakeAsync(() => {
    create();
    tick(200);
    expect(open).not.toHaveBeenCalled();
  }));
});
