/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { SystemService } from '../system.service';
import { ExternalServiceProperty } from './external-service-presentation';
import { ExternalServicesComponent } from './external-services.component';
import {
  EXTERNAL_SERVICE_REGISTRY,
  ExternalServiceConfiguration,
  getVisibleExternalServices
} from './external-services.config';

const CONFIGURATIONS: Record<string, ExternalServiceProperty[]> = {
  S3: [
    { name: 's3_access_key' },
    { name: 's3_bucket_name' },
    { name: 's3_secret_key' }
  ],
  SMS: [
    { name: 'host_name', value: 'sms.example.com' },
    { name: 'port_number', value: '9191' },
    { name: 'end_point', value: '/' },
    { name: 'tenant_app_key' }
  ],
  SMTP: [
    { name: 'username', value: 'support' },
    { name: 'password', value: 's****rt81' },
    { name: 'host', value: 'mail.example.com' },
    { name: 'port', value: '3025' },
    { name: 'useTLS', value: 'true' },
    { name: 'fromEmail', value: 'support@example.com' },
    { name: 'fromName', value: 'Support' }
  ],
  NOTIFICATION: [
    { name: 'server_key', value: 'A****RShS' },
    { name: 'gcm_end_point', value: 'https://gcm.example.com' },
    { name: 'fcm_end_point', value: 'https://fcm.example.com' }
  ]
};

/** Parts of a registry entry that the permission and availability rules do not use. */
const NO_SETTINGS: Pick<ExternalServiceConfiguration, 'configurationName' | 'settings' | 'addressSettings'> = {
  configurationName: 'NONE',
  settings: [],
  addressSettings: []
};

describe('ExternalServicesComponent', () => {
  let component: ExternalServicesComponent;
  let fixture: ComponentFixture<ExternalServicesComponent>;
  let getExternalConfiguration: jest.Mock<(name: string) => Observable<ExternalServiceProperty[]>>;
  let permissions: string[];

  const element = (): HTMLElement => fixture.nativeElement;
  const cardOf = (id: string): HTMLButtonElement => element().querySelector(`[data-service="${id}"]`)!;
  const panel = (): HTMLElement | null => element().querySelector('.services-detail');
  const shownIds = (): string[] => component.filteredCards().map(({ service }) => service.id);

  const create = () => {
    fixture = TestBed.createComponent(ExternalServicesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const open = (id: string) => {
    cardOf(id).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    permissions = ['ALL_FUNCTIONS'];
    getExternalConfiguration = jest.fn((name: string) => of(CONFIGURATIONS[name]));
    await TestBed.configureTestingModule({
      imports: [
        ExternalServicesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: SystemService, useValue: { getExternalConfiguration } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
  });

  it('shows every service with its status and address', () => {
    create();

    expect(shownIds()).toEqual([
      'amazon-s3',
      'sms',
      'email',
      'notification'
    ]);
    expect(cardOf('amazon-s3').textContent).toContain('labels.text.Not configured');
    expect(cardOf('sms').textContent).toContain('labels.inputs.INCOMPLETE');
    expect(cardOf('sms').textContent).toContain('3/4');
    expect(cardOf('email').textContent).toContain('labels.inputs.COMPLETE');
    expect(cardOf('email').textContent).toContain('mail.example.com:3025');
  });

  it('counts the services of each status and filters by it', () => {
    create();
    expect(component.statusCounts()).toEqual({ ALL: 4, COMPLETE: 2, INCOMPLETE: 1, NOT_CONFIGURED: 1 });

    component.statusControl.setValue('INCOMPLETE');
    fixture.detectChanges();

    expect(shownIds()).toEqual(['sms']);
  });

  it('shows every service again when the selected status is cleared', () => {
    create();
    component.statusControl.setValue('COMPLETE');
    component.statusControl.setValue(null as any);

    expect(component.statusControl.value).toBe('ALL');
    expect(shownIds()).toHaveLength(4);
  });

  it('offers to clear a filter that matches nothing', () => {
    getExternalConfiguration.mockImplementation(() => of([]));
    create();
    component.statusControl.setValue('COMPLETE');
    fixture.detectChanges();
    expect(element().textContent).toContain('labels.inputs.No records match the selected filter');

    element().querySelector<HTMLButtonElement>('.services-message button')!.click();
    fixture.detectChanges();

    expect(shownIds()).toHaveLength(4);
  });

  it('opens and closes the settings of a service from its card', () => {
    create();
    expect(panel()).toBeNull();

    open('sms');
    expect(panel()?.textContent).toContain('labels.inputs.Tenant App Key');
    expect(panel()?.textContent).toContain('labels.text.Not set');
    expect(cardOf('sms').getAttribute('aria-expanded')).toBe('true');

    open('sms');
    expect(panel()).toBeNull();
  });

  it('moves the focus back to the card when the panel is closed', () => {
    create();
    document.body.appendChild(element());
    open('sms');
    const close = panel()!.querySelector<HTMLButtonElement>('header button')!;
    close.focus();
    close.click();
    fixture.detectChanges();

    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(cardOf('sms'));
  });

  it.each([
    [
      'scrolls to',
      true,
      1
    ],
    [
      'does not scroll to',
      false,
      0
    ]
  ])('%s the panel when being below the services is %s', (_case, stacked, calls) => {
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    jest.spyOn(TestBed.inject(BreakpointObserver), 'isMatched').mockReturnValue(stacked);
    try {
      create();
      open('sms');
      TestBed.tick();

      expect(scrollIntoView).toHaveBeenCalledTimes(calls);
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it('closes the panel when the filter hides its service', () => {
    create();
    open('sms');
    component.statusControl.setValue('COMPLETE');
    fixture.detectChanges();

    expect(panel()).toBeNull();
  });

  it('does not show a key that Fineract returns unmasked', () => {
    getExternalConfiguration.mockImplementation(() =>
      of([
        { name: 's3_access_key', value: 'plain-access' },
        { name: 's3_bucket_name', value: 'documents' },
        { name: 's3_secret_key', value: 'plain-secret' }
      ])
    );
    create();
    open('amazon-s3');

    expect(panel()?.textContent).toContain('documents');
    expect(element().innerHTML).not.toContain('plain-');
  });

  it('links to the existing view and edit pages', () => {
    create();
    open('email');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const [
      view,
      edit
    ] = Array.from(panel()!.querySelectorAll<HTMLButtonElement>('.services-detail-actions button'));

    view.click();
    edit.click();

    expect(navigate.mock.calls.map(([url]) => String(url))).toEqual([
      '/email',
      '/email/edit'
    ]);
  });

  it('shows a progress bar until the settings are loaded', () => {
    const response = new Subject<ExternalServiceProperty[]>();
    getExternalConfiguration.mockImplementation((name) => (name === 'SMS' ? response : of(CONFIGURATIONS[name])));
    create();
    expect(cardOf('sms').querySelector('mat-progress-bar')).not.toBeNull();
    expect(component.statusCounts().INCOMPLETE).toBe(0);

    response.next(CONFIGURATIONS['SMS']);
    fixture.detectChanges();

    expect(cardOf('sms').querySelector('mat-progress-bar')).toBeNull();
    expect(component.statusCounts().INCOMPLETE).toBe(1);
  });

  it('keeps the other services when one fails, and loads it again on Retry', () => {
    getExternalConfiguration.mockImplementation((name) =>
      name === 'SMTP' ? throwError(() => new Error('failed')) : of(CONFIGURATIONS[name])
    );
    create();
    expect(cardOf('email').textContent).toContain('labels.text.Failed to load');
    expect(cardOf('sms').textContent).toContain('labels.inputs.INCOMPLETE');

    open('email');
    getExternalConfiguration.mockImplementation((name) => of(CONFIGURATIONS[name]));
    panel()!.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    fixture.detectChanges();

    expect(cardOf('email').textContent).toContain('labels.inputs.COMPLETE');
    expect(getExternalConfiguration).toHaveBeenCalledTimes(5);
  });

  it('hides Edit from users who cannot change external services', () => {
    const rbacEnabled = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
    permissions = ['ALL_FUNCTIONS_READ'];
    try {
      create();
      open('email');

      expect(panel()?.textContent).toContain('labels.buttons.View');
      expect(panel()?.textContent).not.toContain('labels.buttons.Edit');
    } finally {
      environment.productionModeEnableRBAC = rbacEnabled;
    }
  });

  it('shows an empty state when no services are visible', () => {
    create();
    component.cards.set([]);
    fixture.detectChanges();

    expect(element().textContent).toContain('labels.text.No data found');
  });

  it('keeps the configured route selection for existing deep links', () => {
    expect(EXTERNAL_SERVICE_REGISTRY.find((service) => service.id === 'amazon-s3')?.route).toEqual(['amazon-s3']);
    expect(EXTERNAL_SERVICE_REGISTRY.find((service) => service.id === 'sms')?.route).toEqual(['sms']);
    expect(EXTERNAL_SERVICE_REGISTRY.find((service) => service.id === 'email')?.route).toEqual(['email']);
  });

  it('filters services by configured permission when RBAC is enabled', () => {
    const registry: ExternalServiceConfiguration[] = [
      {
        id: 'visible',
        label: 'Visible',
        description: 'Visible description',
        icon: 'key',
        route: ['visible'],
        ...NO_SETTINGS,
        requiredPermission: 'READ_VISIBLE_SERVICE'
      },
      {
        id: 'hidden',
        label: 'Hidden',
        description: 'Hidden description',
        icon: 'key',
        route: ['hidden'],
        ...NO_SETTINGS,
        requiredPermission: 'UPDATE_HIDDEN_SERVICE'
      }
    ];

    expect(getVisibleExternalServices(registry, {}, ['ALL_FUNCTIONS_READ'], true).map((service) => service.id)).toEqual(
      [
        'visible'
      ]
    );
  });

  it('does not apply configured permissions when RBAC is disabled', () => {
    const registry: ExternalServiceConfiguration[] = [
      {
        id: 'legacy-visible',
        label: 'Legacy visible',
        description: 'Legacy visible description',
        icon: 'key',
        route: ['legacy-visible'],
        ...NO_SETTINGS,
        requiredPermission: 'UPDATE_LEGACY_SERVICE'
      }
    ];

    expect(getVisibleExternalServices(registry, {}, [], false).map((service) => service.id)).toEqual([
      'legacy-visible'
    ]);
  });

  it('filters services by availability when a registry entry has an existing availability context', () => {
    const registry: ExternalServiceConfiguration[] = [
      {
        id: 'enabled',
        label: 'Enabled',
        description: 'Enabled description',
        icon: 'key',
        route: ['enabled'],
        ...NO_SETTINGS,
        isAvailable: (context) => context['enabled'] === true
      },
      {
        id: 'disabled',
        label: 'Disabled',
        description: 'Disabled description',
        icon: 'key',
        route: ['disabled'],
        ...NO_SETTINGS,
        isAvailable: (context) => context['enabled'] === false
      }
    ];

    expect(getVisibleExternalServices(registry, { enabled: true }, [], false).map((service) => service.id)).toEqual([
      'enabled'
    ]);
  });
});
