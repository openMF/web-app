/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it } from '@jest/globals';

import { ClientsViewComponent } from './clients-view.component';
import { LegalFiguresScope } from './legal-figures/legal-figures-scope';
import { ClientFileCompleteness } from './economic-activity/client-file-completeness.scope';
import { ClientsService } from '../clients.service';
import { CreditBureauService } from 'app/credit-bureau/credit-bureau.service';
import { InvestmentAccessService } from 'app/products/investment-products/investment-access.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';

describe('ClientsViewComponent Transfer Client action', () => {
  /** Opens the Actions menu of a client and returns the names of its buttons. */
  const openActionsMenu = async (status: string) => {
    const clientViewData = { id: 1, displayName: 'Asha Rao', status: { value: status }, groups: [] as any[] };
    await TestBed.configureTestingModule({
      imports: [
        ClientsViewComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of({ clientViewData, clientDatatables: [], clientTemplateData: {} }) }
        },
        { provide: ClientsService, useValue: { getClientProfileImage: () => of(null) } },
        { provide: CreditBureauService, useValue: { getRole: () => '' } },
        { provide: InvestmentAccessService, useValue: { has: () => false } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } }
      ]
    })
      .overrideComponent(ClientsViewComponent, {
        set: {
          providers: [
            { provide: LegalFiguresScope, useValue: { setCompany: () => {}, scope: (): any => null } },
            { provide: ClientFileCompleteness, useValue: { setClient: () => {}, enabled: false } }
          ]
        }
      })
      .compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);

    const fixture = TestBed.createComponent(ClientsViewComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button[accountMenu]').click();
    fixture.detectChanges();
    clickMenuItem('labels.buttons.Actions');
    fixture.detectChanges();
    return menuItems().map((item) => item.textContent.trim());
  };

  const menuItems = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button[mat-menu-item]'));
  const clickMenuItem = (name: string) =>
    menuItems()
      .find((item) => item.textContent.includes(name))
      .click();

  it.each([
    'Active',
    'Transfer in progress',
    'Transfer on hold'
  ])('should show Transfer Client when the client is %s', async (status) => {
    expect(await openActionsMenu(status)).toContain('labels.buttons.Transfer Client');
  });

  it.each([
    'Pending',
    'Rejected',
    'Withdrawn',
    'Closed'
  ])('should not show Transfer Client when the client is %s', async (status) => {
    const items = await openActionsMenu(status);

    // The other actions of the menu are still there
    expect(items).toContain(status === 'Closed' ? 'labels.buttons.Reactivate' : 'labels.buttons.Close');
    expect(items).not.toContain('labels.buttons.Transfer Client');
  });
});
