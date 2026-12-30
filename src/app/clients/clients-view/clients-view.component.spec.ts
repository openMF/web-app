/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { ClientsViewComponent } from './clients-view.component';
import { ClientsService } from '../clients.service';
import { CreditBureauService } from 'app/credit-bureau/credit-bureau.service';
import { InvestmentAccessService } from 'app/products/investment-products/investment-access.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { HasPermissionDirective } from 'app/directives/has-permission/has-permission.directive';
import { LegalFiguresScope } from './legal-figures/legal-figures-scope';
import { ClientFileCompleteness } from './economic-activity/client-file-completeness.scope';
import { readFileSync } from 'fs';
import { join } from 'path';
import { environment } from '../../../environments/environment';

/** The Actions menu of the real template, so the status and permission conditions are tested as they ship. */
const actionsMenu = (() => {
  const template = readFileSync(join(__dirname, 'clients-view.component.html'), 'utf8');
  const start = template.indexOf('<mat-menu #Actions="matMenu">');
  const end = template.indexOf('</mat-menu>', start) + '</mat-menu>'.length;
  return `<button [matMenuTriggerFor]="Actions">Actions</button>${template.slice(start, end)}`;
})();

describe('ClientsViewComponent Actions menu', () => {
  let fixture: ComponentFixture<ClientsViewComponent>;
  let router: { navigate: jest.Mock; url: string };
  let route: any;

  const rbacEnabled = environment.productionModeEnableRBAC;

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  const setup = async (status: string, permissions: string[] = ['ALL_FUNCTIONS']) => {
    router = { navigate: jest.fn(), url: '/clients/1' };
    route = {
      data: of({ clientViewData: { id: 1, status: { value: status } }, clientDatatables: [], clientTemplateData: {} })
    };
    await TestBed.configureTestingModule({
      imports: [
        ClientsViewComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: ClientsService, useValue: { getClientProfileImage: () => of(null) } },
        { provide: CreditBureauService, useValue: {} },
        { provide: InvestmentAccessService, useValue: { has: () => false } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    })
      .overrideComponent(ClientsViewComponent, {
        set: {
          template: actionsMenu,
          imports: [
            MatMenuModule,
            TranslateModule,
            HasPermissionDirective
          ],
          schemas: [CUSTOM_ELEMENTS_SCHEMA],
          providers: [
            { provide: LegalFiguresScope, useValue: { setCompany: jest.fn() } },
            { provide: ClientFileCompleteness, useValue: { setClient: jest.fn() } }
          ]
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(ClientsViewComponent);
    fixture.detectChanges();
  };

  /** Opens the menu and returns its items, keyed by their label. */
  const openMenu = () => {
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]'));
    return new Map(
      items.map((item) => [
        item.textContent.trim(),
        item
      ])
    );
  };

  it('should offer Undo Withdrawal on a withdrawn client and open its form', async () => {
    await setup('Withdrawn');

    openMenu().get('labels.buttons.Undo Withdrawal').click();

    expect(router.navigate).toHaveBeenCalledWith(['actions/Undo Withdrawal'], { relativeTo: route });
  });

  it.each([
    'Pending',
    'Active',
    'Rejected',
    'Closed',
    'Transfer in progress'
  ])('should not offer Undo Withdrawal on a client that is %s', async (status) => {
    await setup(status);

    const items = openMenu();

    expect(items.has(status === 'Closed' ? 'labels.buttons.Reactivate' : 'labels.buttons.Close')).toBe(true);
    expect(items.has('labels.buttons.Undo Withdrawal')).toBe(false);
  });

  it('should not offer Undo Withdrawal without the permission', async () => {
    await setup('Withdrawn', ['READ_CLIENT']);

    const items = openMenu();

    expect(items.has('labels.buttons.Close')).toBe(true);
    expect(items.has('labels.buttons.Undo Withdrawal')).toBe(false);
  });

  it('should offer Undo Withdrawal to a user who only has its own permission', async () => {
    await setup('Withdrawn', ['UNDOWITHDRAWAL_CLIENT']);

    expect(openMenu().has('labels.buttons.Undo Withdrawal')).toBe(true);
  });

  it.each([
    'Transfer in progress',
    'Transfer on hold'
  ])('should offer Undo Transfer on a client that is %s and open its form', async (status) => {
    await setup(status);

    openMenu().get('labels.buttons.Undo Transfer').click();

    expect(router.navigate).toHaveBeenCalledWith(['actions/Undo Transfer'], { relativeTo: route });
  });

  it.each([
    'Pending',
    'Active',
    'Rejected',
    'Withdrawn',
    'Closed'
  ])('should not offer Undo Transfer on a client that is %s', async (status) => {
    await setup(status);

    const items = openMenu();

    expect(items.has(status === 'Closed' ? 'labels.buttons.Reactivate' : 'labels.buttons.Close')).toBe(true);
    expect(items.has('labels.buttons.Undo Transfer')).toBe(false);
  });

  it('should not offer Accept or Reject Transfer on a client that is Transfer on hold', async () => {
    await setup('Transfer on hold');

    const items = openMenu();

    expect(items.has('labels.buttons.Accept Transfer')).toBe(false);
    expect(items.has('labels.buttons.Reject transfer')).toBe(false);
  });
});
