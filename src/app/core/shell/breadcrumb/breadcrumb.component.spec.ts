/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { BreadcrumbComponent } from './breadcrumb.component';
import { Breadcrumb } from './breadcrumb.model';

describe('BreadcrumbComponent', () => {
  let fixture: ComponentFixture<BreadcrumbComponent>;
  let translate: TranslateService;

  const breadcrumbs: Breadcrumb[] = [
    { label: 'Home', url: '/', queryParams: {} },
    { label: 'Clients', url: '/clients', queryParams: {} }
  ];

  const ariaLabel = (selector: string): string | null =>
    fixture.nativeElement.querySelector(selector).getAttribute('aria-label');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        BreadcrumbComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        { provide: ConfigurationWizardService, useValue: { showBreadcrumbs: false } },
        { provide: PopoverService, useValue: {} }
      ]
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: { menus: { Navigation: 'Navigation', Breadcrumbs: 'Breadcrumbs' }, breadcrumbs: { Home: 'Home' } }
    });
    translate.setTranslation('es', {
      labels: { menus: { Navigation: 'Navegación', Breadcrumbs: 'Migas de pan' }, breadcrumbs: { Home: 'Inicio' } }
    });
    translate.use('en');

    fixture = TestBed.createComponent(BreadcrumbComponent);
    fixture.componentInstance.breadcrumbs = breadcrumbs;
    fixture.detectChanges();
  });

  it('uses the selected language for the accessible names', () => {
    expect(ariaLabel('nav.breadcrumb-wrapper')).toBe('Navigation');
    expect(ariaLabel('ol.breadcrumb-trail')).toBe('Breadcrumbs');
    expect(ariaLabel('a.breadcrumb-link--home')).toBe('Home');
  });

  it('updates the accessible names when the language changes', () => {
    translate.use('es');
    // The component rebuilds its breadcrumbs from the route on language change; restore the test ones.
    fixture.componentInstance.breadcrumbs = breadcrumbs;
    fixture.detectChanges();

    expect(ariaLabel('nav.breadcrumb-wrapper')).toBe('Navegación');
    expect(ariaLabel('ol.breadcrumb-trail')).toBe('Migas de pan');
    expect(ariaLabel('a.breadcrumb-link--home')).toBe('Inicio');
  });

  it('shows the last breadcrumb as the title', () => {
    expect(fixture.nativeElement.querySelector('.breadcrumb-title').textContent.trim()).toBe('Clients');
  });

  it('shows no title or trail, and does not fail, when the route has no breadcrumbs', () => {
    const emptyFixture = TestBed.createComponent(BreadcrumbComponent);
    emptyFixture.componentInstance.breadcrumbs = [];

    expect(() => emptyFixture.detectChanges()).not.toThrow();
    expect(emptyFixture.nativeElement.querySelector('.breadcrumb-title')).toBeNull();
    expect(emptyFixture.nativeElement.querySelector('.breadcrumb-trail')).toBeNull();
  });
});
