/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { MatSidenav } from '@angular/material/sidenav';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { DocumentationLinksService } from 'app/shared/services/documentation-links.service';
import { LanguageSelectorComponent } from 'app/shared/language-selector/language-selector.component';
import { NotificationsTrayComponent } from 'app/shared/notifications-tray/notifications-tray.component';
import { SearchToolComponent } from 'app/shared/search-tool/search-tool.component';
import { ThemeToggleComponent } from 'app/shared/theme-toggle/theme-toggle.component';
import { environment } from 'environments/environment';
import { ToolbarComponent } from './toolbar.component';

@Component({ template: '' })
class BlankComponent {}

/** WEB-1497: Catalog Updates is reached from the Specials tab of the toolbar. */
describe('ToolbarComponent Specials tab', () => {
  let fixture: ComponentFixture<ToolbarComponent>;
  const originalRbac = environment.productionModeEnableRBAC;

  async function render(permissions: string[]): Promise<void> {
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        ToolbarComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([
          { path: 'home', component: BlankComponent },
          { path: 'specials/catalog-updates', component: BlankComponent }
        ]),
        provideNoopAnimations(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false }) } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: DocumentationLinksService, useValue: { open: jest.fn() } }
      ]
    });
    // The tab is under test, not the self-contained widgets that share the toolbar.
    TestBed.overrideComponent(ToolbarComponent, {
      remove: {
        imports: [
          FaIconComponent,
          SearchToolComponent,
          LanguageSelectorComponent,
          NotificationsTrayComponent,
          ThemeToggleComponent
        ]
      },
      add: { schemas: [NO_ERRORS_SCHEMA] }
    });
    fixture = TestBed.createComponent(ToolbarComponent);
    fixture.componentInstance.sidenav = { opened: false } as MatSidenav;
    fixture.detectChanges();
  }

  const specialsTab = (): HTMLElement | null => fixture.nativeElement.querySelector('.specials-link');

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  it.each([
    ['READ_BASE_TELLER_CATALOG_UPDATE'],
    ['ALL_FUNCTIONS_READ'],
    ['ALL_FUNCTIONS']
  ])('shows the Specials tab to a user with %s', async (permission) => {
    await render([permission]);

    expect(specialsTab()?.textContent).toContain('labels.menus.Specials');
  });

  it('hides the Specials tab from a user who cannot read catalog updates', async () => {
    await render([
      'UPDATE_BASE_TELLER_CATALOG_UPDATE',
      'READ_REPORT'
    ]);

    expect(specialsTab()).toBeNull();
  });

  it('marks the Specials tab as the current location only while a Specials screen is shown', async () => {
    await render(['READ_BASE_TELLER_CATALOG_UPDATE']);
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/specials/catalog-updates');
    fixture.detectChanges();
    expect(specialsTab()!.classList).toContain('tab-link-active');
    expect(specialsTab()!.getAttribute('aria-current')).toBe('true');

    await router.navigateByUrl('/home');
    fixture.detectChanges();
    expect(specialsTab()!.classList).not.toContain('tab-link-active');
    expect(specialsTab()!.hasAttribute('aria-current')).toBe(false);
  });
});
