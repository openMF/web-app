/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { MatSidenav } from '@angular/material/sidenav';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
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

/** WEB-1567: the manual Catalog Updates screen and its Specials tab were retired; the other tabs stay as they were. */
describe('ToolbarComponent navigation', () => {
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
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false }) } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: DocumentationLinksService, useValue: { open: jest.fn() } }
      ]
    });
    // The tabs are under test, not the self-contained widgets that share the toolbar.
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

  const tabs = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('.tab-nav-bar .tab-link'));
  const tabLabels = (): string[] => tabs().map((tab) => tab.textContent?.trim() ?? '');
  const openMenuItems = (): string[] =>
    Array.from(document.querySelectorAll('.cdk-overlay-container [mat-menu-item]')).map(
      (item) => item.textContent?.trim() ?? ''
    );

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  it.each([
    [['ALL_FUNCTIONS']],
    [['ALL_FUNCTIONS_READ']],
    [[
        'READ_BASE_TELLER_CATALOG_UPDATE',
        'UPDATE_BASE_TELLER_CATALOG_UPDATE'
      ]]
  ])('offers no Specials tab or Catalog Updates entry to a user with %j', async (permissions) => {
    await render(permissions);

    expect(fixture.nativeElement.querySelector('.specials-link')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('labels.menus.Specials');
    expect(fixture.nativeElement.textContent).not.toContain('labels.heading.Catalog Updates');
  });

  it('keeps every other tab, in its usual order, for a user with all functions', async () => {
    await render(['ALL_FUNCTIONS']);

    expect(tabLabels()).toEqual([
      'labels.menus.Institution',
      'labels.menus.Accounting',
      'labels.menus.Reports',
      'labels.menus.Admin',
      'labels.menus.Configuration Wizard'
    ]);
  });

  it('still shows each tab only to users with its permissions', async () => {
    await render(['READ_REPORT']);

    expect(tabLabels()).toEqual(['labels.menus.Reports']);
  });

  it('opens the institution menu with its usual destinations and no Specials submenu', async () => {
    await render(['ALL_FUNCTIONS']);

    tabs()[0].click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(openMenuItems()).toEqual([
      'labels.menus.Clients',
      'labels.menus.Loans',
      'labels.menus.Groups',
      'labels.menus.Centers',
      'labels.menus.Accounting',
      'labels.menus.Reports',
      'labels.menus.Admin'
    ]);
  });

  it.each([
    [
      'names a tab whose label has no room',
      90,
      1,
      false
    ],
    [
      'leaves a tab with its whole label alone',
      90,
      90,
      true
    ]
  ])('%s in a tooltip (WEB-1373)', async (_case, labelWidth, room, disabled) => {
    await render(['ALL_FUNCTIONS']);
    const tab = fixture.debugElement.query(By.css('.accounting-link'));
    const label = tab.nativeElement.querySelector('.tab-label');
    Object.defineProperty(label, 'scrollWidth', { value: labelWidth });
    Object.defineProperty(label, 'clientWidth', { value: room });

    tab.nativeElement.dispatchEvent(new Event('pointerenter'));

    const tooltip = tab.injector.get(MatTooltip);
    expect(tooltip.message).toBe('labels.menus.Accounting');
    expect(tooltip.disabled).toBe(disabled);
  });
});
