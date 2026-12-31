/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { of, Subject } from 'rxjs';
import { nextSessionEpoch } from './core/authentication/session-epoch';

import { AlertService } from 'app/core/alert/alert.service';
import { ThemeStorageService } from 'app/shared/theme-picker/theme-storage.service';
import { Dates } from 'app/core/utils/dates';
import { IdleTimeoutService } from 'app/home/timeout-dialog/idle-timeout.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { DocumentationLinksService } from 'app/shared/services/documentation-links.service';
import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { LogoutDialogComponent } from 'app/shared/logout-dialog/logout-dialog.component';
import { SessionTimeoutDialogComponent } from './home/timeout-dialog/session-timeout-dialog.component';
import { SessionTimeoutWarningDialogComponent } from './home/timeout-dialog/session-timeout-warning-dialog.component';
import { WebAppComponent } from './web-app.component';

/* The component under test pulls in a large dependency graph; each dependency
   is replaced by a focused mock so the logout confirmation gate can be
   exercised in isolation. */

const mockDialogOpen = jest.fn();
const sessionTimeout$ = new Subject<void>();
const warningDeadline$ = new Subject<number | null>();

const mockRouter = {
  navigate: jest.fn(),
  events: of([]),
  url: '/home',
  routeReuseStrategy: {},
  onSameUrlNavigation: 'ignore'
} as any;

const mockActivatedRoute = { outlet: 'primary', firstChild: null, data: of({}) } as any;
const mockTitle = { setTitle: jest.fn() } as any;
const mockTranslateService = {
  addLangs: jest.fn(),
  use: jest.fn(),
  instant: jest.fn((key: string) => key),
  onLangChange: new Subject()
} as any;
const mockSnackBar = { open: jest.fn() } as any;
const mockAlertService = { alert: jest.fn(), alertEvent: new Subject() } as any;

const mockSettingsService = {
  themeDarkEnabled: false,
  language: null,
  languageCode: 'en-US',
  servers: ['/fineract-provider'],
  setDefaultLanguage: jest.fn(),
  setBusinessDate: jest.fn(),
  setServers: jest.fn(),
  setTenantIdentifier: jest.fn(),
  setTenantIdentifiers: jest.fn()
} as any;

const mockAuthenticationService = {
  logout: jest.fn(() => of(true)),
  isAuthenticated$: of(true),
  currentSignIn: 'sign-in-1'
} as any;

const mockThemeStorageService = { loadTenantTheme: jest.fn() } as any;
const mockDates = { formatDate: jest.fn(() => '14 October 2026') } as any;
const mockIdle = {
  start: jest.fn(),
  stop: jest.fn(),
  extend: jest.fn(),
  $onSessionTimeout: sessionTimeout$,
  warningDeadline$
} as any;
const mockMatDialog = { open: mockDialogOpen } as any;
const mockDocumentationLinks = { open: jest.fn() } as any;
const mockThemingService = {
  theme: of(''),
  setInitialDarkMode: jest.fn(),
  setDarkMode: jest.fn()
} as any;

const testingModuleMetadata = {
  imports: [TranslateModule.forRoot()],
  providers: [
    { provide: Router, useValue: mockRouter },
    { provide: ActivatedRoute, useValue: mockActivatedRoute },
    { provide: Title, useValue: mockTitle },
    { provide: TranslateService, useValue: mockTranslateService },
    { provide: MatSnackBar, useValue: mockSnackBar },
    { provide: AlertService, useValue: mockAlertService },
    { provide: ThemeStorageService, useValue: mockThemeStorageService },
    { provide: Dates, useValue: mockDates },
    { provide: IdleTimeoutService, useValue: mockIdle },
    { provide: AuthenticationService, useValue: mockAuthenticationService },
    { provide: SettingsService, useValue: mockSettingsService },
    { provide: ThemingService, useValue: mockThemingService },
    { provide: DocumentationLinksService, useValue: mockDocumentationLinks },
    { provide: MatDialog, useValue: mockMatDialog }
  ],
  declarations: [WebAppComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
};

/** Dispatch a real keydown event on a detached target without reaching the window listener. */
function keydown(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('WebAppComponent', () => {
  let fixture: ComponentFixture<WebAppComponent>;
  let component: WebAppComponent;

  beforeEach(async () => {
    mockDialogOpen.mockReturnValue({ afterClosed: () => of(true) });

    await TestBed.configureTestingModule(testingModuleMetadata).compileComponents();

    fixture = TestBed.createComponent(WebAppComponent);
    component = fixture.componentInstance;
    jest.spyOn(component, 'logout').mockImplementation(() => {});
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('confirmLogout opens LogoutDialogComponent and logs out when confirmed', () => {
    component.confirmLogout();

    expect(mockDialogOpen).toHaveBeenCalledWith(LogoutDialogComponent);
    expect(mockDialogOpen).toHaveBeenCalledTimes(1);
    expect(component.logout).toHaveBeenCalledTimes(1);
  });

  it('preserves the session when the dialog is confirmed false', () => {
    mockDialogOpen.mockReturnValueOnce({ afterClosed: () => of(false) });

    component.confirmLogout();

    expect(mockDialogOpen).toHaveBeenCalledWith(LogoutDialogComponent);
    expect(component.logout).not.toHaveBeenCalled();
  });

  it('preserves the session when the dialog is dismissed (undefined)', () => {
    mockDialogOpen.mockReturnValueOnce({ afterClosed: () => of(undefined) });

    component.confirmLogout();

    expect(component.logout).not.toHaveBeenCalled();
  });

  it('routes a configured logout shortcut through confirmLogout', () => {
    const event = keydown(document.createElement('div'), {
      ctrlKey: true,
      altKey: true,
      key: 'o',
      code: 'KeyO'
    });
    component.onKeydownHandler(event);

    expect(mockDialogOpen).toHaveBeenCalledWith(LogoutDialogComponent);
    expect(component.logout).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('keeps the automatic session-expiry logout free of the confirmation dialog', () => {
    jest.useFakeTimers();

    sessionTimeout$.next();
    jest.advanceTimersByTime(1000);

    // The timeout shows its own dialog and then logs out directly.
    expect(mockDialogOpen).toHaveBeenCalledWith(SessionTimeoutDialogComponent);
    expect(mockDialogOpen).not.toHaveBeenCalledWith(LogoutDialogComponent);
    expect(component.logout).toHaveBeenCalledTimes(1);

    jest.useRealTimers();
  });

  describe('alert duration', () => {
    let container: HTMLElement;
    let dismiss: jest.Mock;

    beforeEach(() => {
      jest.useFakeTimers();
      container = document.createElement('div');
      container.className = 'mat-mdc-snack-bar-container';
      document.body.appendChild(container);
      dismiss = jest.fn();
      mockSnackBar.open.mockReturnValue({ afterOpened: () => of(undefined), onAction: () => of(), dismiss });
    });

    afterEach(() => {
      container.remove();
      jest.useRealTimers();
    });

    it('closes a plain alert after 2 seconds', () => {
      mockAlertService.alertEvent.next({ type: 'Test', message: 'Saved' });

      jest.advanceTimersByTime(1999);
      expect(dismiss).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(dismiss).toHaveBeenCalled();
    });

    it('keeps an alert with an action open for 10 seconds', () => {
      mockAlertService.alertEvent.next({
        type: 'Pending Approval',
        message: 'Sent for approval',
        action: { label: 'View My Requests', commands: ['/system/audit-trails'] }
      });

      jest.advanceTimersByTime(9999);
      expect(dismiss).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(dismiss).toHaveBeenCalled();
    });
  });

  describe('idle timeout warning', () => {
    let beforeClosed$: Subject<string | undefined>;
    let close: jest.Mock;
    let setDeadline: jest.Mock;

    beforeEach(() => {
      beforeClosed$ = new Subject<string | undefined>();
      close = jest.fn(() => beforeClosed$.next(undefined));
      setDeadline = jest.fn();
      mockDialogOpen.mockReturnValue({ beforeClosed: () => beforeClosed$, close, componentInstance: { setDeadline } });
    });

    afterEach(() => {
      // Make sure no warning stays open for the next test.
      warningDeadline$.next(null);
      mockAuthenticationService.currentSignIn = 'sign-in-1';
    });

    it('opens the warning with the deadline, once', () => {
      warningDeadline$.next(12345);
      warningDeadline$.next(12345);

      expect(mockDialogOpen).toHaveBeenCalledTimes(1);
      expect(mockDialogOpen).toHaveBeenCalledWith(
        SessionTimeoutWarningDialogComponent,
        expect.objectContaining({ data: { deadline: 12345 }, disableClose: true })
      );
    });

    it('keeps the warning open when the browser navigates back or forward', () => {
      warningDeadline$.next(12345);

      expect(mockDialogOpen).toHaveBeenCalledWith(
        SessionTimeoutWarningDialogComponent,
        expect.objectContaining({ closeOnNavigation: false })
      );
    });

    it('moves the countdown of the open warning when the deadline changes', () => {
      warningDeadline$.next(12345);
      warningDeadline$.next(67890);

      expect(mockDialogOpen).toHaveBeenCalledTimes(1);
      expect(setDeadline).toHaveBeenCalledWith(67890);
    });

    it('acts on the choice when another tab only shares the same sign-in again', () => {
      warningDeadline$.next(12345);
      nextSessionEpoch(); // a new tab asked for the session, and this tab picked up the same sign-in

      beforeClosed$.next('stay');

      expect(mockIdle.extend).toHaveBeenCalledTimes(1);
    });

    it('ignores a choice made for an earlier sign-in', () => {
      warningDeadline$.next(12345);
      mockAuthenticationService.currentSignIn = 'sign-in-2'; // another tab signed in again meanwhile

      beforeClosed$.next('stay');
      beforeClosed$.next('signOut');

      expect(mockIdle.extend).not.toHaveBeenCalled();
      expect(component.logout).not.toHaveBeenCalled();
    });

    it('warns again when another sign-in takes over while the warning is open', () => {
      warningDeadline$.next(12345);
      mockAuthenticationService.currentSignIn = 'sign-in-2';
      warningDeadline$.next(67890);

      expect(close).toHaveBeenCalledTimes(1);
      expect(mockDialogOpen).toHaveBeenCalledTimes(2);
      expect(mockDialogOpen).toHaveBeenLastCalledWith(
        SessionTimeoutWarningDialogComponent,
        expect.objectContaining({ data: { deadline: 67890 } })
      );
      expect(setDeadline).not.toHaveBeenCalled();

      beforeClosed$.next('stay');
      expect(mockIdle.extend).toHaveBeenCalledTimes(1);
    });

    it('signs out a sign-in that completes its second factor after time ran out', () => {
      jest.useFakeTimers();
      mockAuthenticationService.currentSignIn = 'pending-1'; // still waiting for the one-time password

      sessionTimeout$.next();
      // The one-time password is accepted: the same sign-in, now complete, keeps its id.
      jest.advanceTimersByTime(1000);

      expect(component.logout).toHaveBeenCalledTimes(1);
      jest.useRealTimers();
    });

    it('does not sign out a sign-in that replaced one waiting for its second factor', () => {
      jest.useFakeTimers();
      mockAuthenticationService.currentSignIn = 'pending-1';

      sessionTimeout$.next();
      mockAuthenticationService.currentSignIn = 'sign-in-2'; // another tab signed in meanwhile
      jest.advanceTimersByTime(1000);

      expect(component.logout).not.toHaveBeenCalled();
      jest.useRealTimers();
    });

    it('does not sign out a sign-in that starts after a timeout without one', () => {
      jest.useFakeTimers();
      mockAuthenticationService.currentSignIn = null;

      sessionTimeout$.next();
      mockAuthenticationService.currentSignIn = 'sign-in-2'; // another tab signed in meanwhile
      jest.advanceTimersByTime(1000);

      expect(component.logout).not.toHaveBeenCalled();
      jest.useRealTimers();
    });

    it('does not sign out a sign-in that replaced the expired one', () => {
      jest.useFakeTimers();

      sessionTimeout$.next();
      mockAuthenticationService.currentSignIn = 'sign-in-2'; // another tab signed in again meanwhile
      jest.advanceTimersByTime(1000);

      expect(component.logout).not.toHaveBeenCalled();
      jest.useRealTimers();
    });

    it('extends the session when the user stays signed in', () => {
      warningDeadline$.next(12345);
      beforeClosed$.next('stay');

      expect(mockIdle.extend).toHaveBeenCalledTimes(1);
      expect(component.logout).not.toHaveBeenCalled();
    });

    it('signs out when the user chooses to', () => {
      warningDeadline$.next(12345);
      beforeClosed$.next('signOut');

      expect(component.logout).toHaveBeenCalledTimes(1);
      expect(mockIdle.extend).not.toHaveBeenCalled();
    });

    it('closes the warning without acting when another tab keeps the session going', () => {
      warningDeadline$.next(12345);
      warningDeadline$.next(null);

      expect(close).toHaveBeenCalledTimes(1);
      expect(mockIdle.extend).not.toHaveBeenCalled();
      expect(component.logout).not.toHaveBeenCalled();
    });

    it('handles a timeout raised while the service starts for a restored session', () => {
      jest.useFakeTimers();
      fixture.destroy();
      mockDialogOpen.mockClear();
      mockIdle.start.mockImplementationOnce(() => sessionTimeout$.next());

      const restored = TestBed.createComponent(WebAppComponent);
      jest.spyOn(restored.componentInstance, 'logout').mockImplementation(() => {});
      restored.detectChanges();
      jest.advanceTimersByTime(1000);

      expect(mockDialogOpen).toHaveBeenCalledWith(SessionTimeoutDialogComponent);
      expect(restored.componentInstance.logout).toHaveBeenCalledTimes(1);
      restored.destroy();
      jest.useRealTimers();
    });

    it('closes the warning when the session times out', () => {
      jest.useFakeTimers();
      warningDeadline$.next(12345);

      sessionTimeout$.next();
      jest.advanceTimersByTime(1000);

      expect(close).toHaveBeenCalledTimes(1);
      expect(mockDialogOpen).toHaveBeenCalledWith(SessionTimeoutDialogComponent);
      expect(component.logout).toHaveBeenCalledTimes(1);
      jest.useRealTimers();
    });
  });

  describe('document language synchronization', () => {
    it('synchronizes the document root language when a language change event occurs', () => {
      mockTranslateService.onLangChange.next({
        lang: 'de-DE',
        translations: {}
      });

      expect(document.documentElement.lang).toBe('de-DE');
    });
  });
  describe('global keyboard shortcuts', () => {
    it('runs a configured shortcut from a non-editable target and suppresses its default', () => {
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        altKey: true,
        key: 'n',
        code: 'KeyN'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['navigation'], { relativeTo: mockActivatedRoute });
      expect(event.defaultPrevented).toBe(true);
    });

    it.each([
      'input',
      'textarea',
      'select',
      'mat-select'
    ])('ignores shortcuts from a %s', (tagName) => {
      const event = keydown(document.createElement(tagName), {
        ctrlKey: true,
        altKey: true,
        key: 'n',
        code: 'KeyN'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('allows Submit shortcut from an editable target when key is a plain Latin letter', () => {
      const submitButton = document.createElement('button');
      submitButton.textContent = 'Submit';
      document.body.appendChild(submitButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});

      try {
        const input = document.createElement('input');
        const event = keydown(input, {
          ctrlKey: true,
          altKey: true,
          key: 's',
          code: 'KeyS'
        });

        component.onKeydownHandler(event);

        expect(submitClick).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      } finally {
        submitButton.remove();
      }
    });

    it('allows Cancel shortcut from an editable target when key is a plain Latin letter', () => {
      const cancelButton = document.createElement('button');
      cancelButton.textContent = 'Cancel';
      document.body.appendChild(cancelButton);
      const cancelClick = jest.spyOn(cancelButton, 'click').mockImplementation(() => {});

      try {
        const input = document.createElement('input');
        const event = keydown(input, {
          ctrlKey: true,
          altKey: true,
          key: 'x',
          code: 'KeyX'
        });

        component.onKeydownHandler(event);

        expect(cancelClick).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      } finally {
        cancelButton.remove();
      }
    });

    it('clicks the translated Submit and Cancel buttons when the language is not English', () => {
      const labels: Record<string, string> = {
        'labels.buttons.Submit': 'Aceptar',
        'labels.buttons.Cancel': 'Cancelar'
      };
      mockTranslateService.instant.mockImplementation((key: string) => labels[key] ?? key);
      const submitButton = document.createElement('button');
      submitButton.textContent = ' Aceptar ';
      const cancelButton = document.createElement('button');
      cancelButton.textContent = 'Cancelar';
      document.body.append(submitButton, cancelButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});
      const cancelClick = jest.spyOn(cancelButton, 'click').mockImplementation(() => {});

      try {
        const input = document.createElement('input');
        component.onKeydownHandler(keydown(input, { ctrlKey: true, altKey: true, key: 's', code: 'KeyS' }));
        component.onKeydownHandler(keydown(input, { ctrlKey: true, altKey: true, key: 'x', code: 'KeyX' }));

        expect(submitClick).toHaveBeenCalledTimes(1);
        expect(cancelClick).toHaveBeenCalledTimes(1);
      } finally {
        mockTranslateService.instant.mockImplementation((key: string) => key);
        submitButton.remove();
        cancelButton.remove();
      }
    });

    it('does not trigger Submit from editable targets on AltGr non-Latin characters', () => {
      jest.spyOn(component, 'isMacOS').mockReturnValue(false);
      const submitButton = document.createElement('button');
      submitButton.textContent = 'Submit';
      document.body.appendChild(submitButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});

      try {
        const input = document.createElement('input');
        // On Polish layout, AltGr+S produces 'ś' with ctrlKey and altKey set
        const event = keydown(input, {
          ctrlKey: true,
          altKey: true,
          key: 'ś',
          code: 'KeyS'
        });

        component.onKeydownHandler(event);

        expect(submitClick).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
      } finally {
        submitButton.remove();
      }
    });

    it('allows Submit and Cancel shortcuts from editable targets on macOS via physical code fallback', () => {
      jest.spyOn(component, 'isMacOS').mockReturnValue(true);

      const submitButton = document.createElement('button');
      submitButton.textContent = 'Submit';
      document.body.appendChild(submitButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});

      const cancelButton = document.createElement('button');
      cancelButton.textContent = 'Cancel';
      document.body.appendChild(cancelButton);
      const cancelClick = jest.spyOn(cancelButton, 'click').mockImplementation(() => {});

      try {
        const input = document.createElement('input');
        // On macOS, Ctrl+Option+S produces 'ß' with code 'KeyS'
        const submitEvent = keydown(input, {
          ctrlKey: true,
          altKey: true,
          key: 'ß',
          code: 'KeyS'
        });
        component.onKeydownHandler(submitEvent);

        expect(submitClick).toHaveBeenCalledTimes(1);
        expect(submitEvent.defaultPrevented).toBe(true);

        // On macOS, Ctrl+Option+X produces '≈' with code 'KeyX'
        const cancelEvent = keydown(input, {
          ctrlKey: true,
          altKey: true,
          key: '≈',
          code: 'KeyX'
        });
        component.onKeydownHandler(cancelEvent);

        expect(cancelClick).toHaveBeenCalledTimes(1);
        expect(cancelEvent.defaultPrevented).toBe(true);
      } finally {
        submitButton.remove();
        cancelButton.remove();
      }
    });

    it('allows Submit shortcut from a checkbox when key is a plain Latin letter', () => {
      const submitButton = document.createElement('button');
      submitButton.textContent = 'Submit';
      document.body.appendChild(submitButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});

      try {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        const event = keydown(checkbox, {
          ctrlKey: true,
          altKey: true,
          key: 's',
          code: 'KeyS'
        });

        component.onKeydownHandler(event);

        expect(submitClick).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      } finally {
        submitButton.remove();
      }
    });

    it('allows Cancel shortcut from a checkbox when key is a plain Latin letter', () => {
      const cancelButton = document.createElement('button');
      cancelButton.textContent = 'Cancel';
      document.body.appendChild(cancelButton);
      const cancelClick = jest.spyOn(cancelButton, 'click').mockImplementation(() => {});

      try {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        const event = keydown(checkbox, {
          ctrlKey: true,
          altKey: true,
          key: 'x',
          code: 'KeyX'
        });

        component.onKeydownHandler(event);

        expect(cancelClick).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      } finally {
        cancelButton.remove();
      }
    });

    it('ignores navigation shortcuts from a checkbox', () => {
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      const event = keydown(checkbox, {
        ctrlKey: true,
        altKey: true,
        key: 'n',
        code: 'KeyN'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('ignores navigation shortcuts from a mat-checkbox child element', () => {
      const matCheckbox = document.createElement('mat-checkbox');
      const innerSpan = document.createElement('span');
      matCheckbox.appendChild(innerSpan);
      const event = keydown(innerSpan, {
        ctrlKey: true,
        altKey: true,
        key: 'n',
        code: 'KeyN'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('ignores shortcuts from an ARIA textbox', () => {
      const target = document.createElement('div');
      target.setAttribute('role', 'textbox');

      const event = keydown(target, { ctrlKey: true, altKey: true, key: 'n', code: 'KeyN' });
      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('ignores shortcuts from contenteditable elements and their descendants', () => {
      const editable = document.createElement('div');
      editable.setAttribute('contenteditable', 'true');
      const child = document.createElement('span');
      editable.appendChild(child);

      const editableEvent = keydown(editable, { ctrlKey: true, altKey: true, key: 'n', code: 'KeyN' });
      component.onKeydownHandler(editableEvent);

      const childEvent = keydown(child, { ctrlKey: true, altKey: true, key: 'n', code: 'KeyN' });
      component.onKeydownHandler(childEvent);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(editableEvent.defaultPrevented).toBe(false);
      expect(childEvent.defaultPrevented).toBe(false);
    });

    it('does not treat contenteditable=false content as editable', () => {
      const target = document.createElement('div');
      target.setAttribute('contenteditable', 'false');

      const event = keydown(target, { ctrlKey: true, altKey: true, key: 'n', code: 'KeyN' });
      component.onKeydownHandler(event);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['navigation'], { relativeTo: mockActivatedRoute });
      expect(event.defaultPrevented).toBe(true);
    });

    it('matches a macOS Option-modified key by its physical code', () => {
      jest.spyOn(component, 'isMacOS').mockReturnValue(true);
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        altKey: true,
        key: 'ç',
        code: 'KeyC'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).toHaveBeenCalledWith(['clients/create'], { relativeTo: mockActivatedRoute });
      expect(event.defaultPrevented).toBe(true);
    });

    it('does not fall back to the physical key code on non-macOS platforms when the key is not a Latin letter', () => {
      jest.spyOn(component, 'isMacOS').mockReturnValue(false);
      // e.g. On German keyboard on Windows, AltGr+E produces '€' with ctrlKey and altKey
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        altKey: true,
        key: '€',
        code: 'KeyE'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('does not suppress unrelated keydown events', () => {
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        altKey: true,
        key: 'z',
        code: 'KeyZ'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('does not handle the browser-reserved bare Ctrl combination', () => {
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        key: 'n',
        code: 'KeyN'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('does not match a shortcut when Meta is also pressed', () => {
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        altKey: true,
        metaKey: true,
        key: 'n',
        code: 'KeyN'
      });

      component.onKeydownHandler(event);

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it('handles a missing Run Report target without throwing', () => {
      const event = keydown(document.createElement('div'), {
        ctrlKey: true,
        altKey: true,
        key: 'p',
        code: 'KeyP'
      });

      expect(document.getElementById('runreport')).toBeNull();
      expect(() => component.onKeydownHandler(event)).not.toThrow();
      expect(event.defaultPrevented).toBe(true);
    });

    it('clicks the Run Report target when it is present', () => {
      const runReportButton = document.createElement('button');
      runReportButton.id = 'runreport';
      document.body.appendChild(runReportButton);
      const click = jest.spyOn(runReportButton, 'click').mockImplementation(() => {});

      try {
        const event = keydown(document.createElement('div'), {
          ctrlKey: true,
          altKey: true,
          key: 'p',
          code: 'KeyP'
        });

        component.onKeydownHandler(event);

        expect(click).toHaveBeenCalledTimes(1);
        expect(event.defaultPrevented).toBe(true);
      } finally {
        runReportButton.remove();
      }
    });

    /* The character the operator sees must win over the physical key, otherwise a
       layout whose KeyS produces "o" would run the earlier "s" entry (submit). */
    it('prefers the typed key over a code match belonging to another action', () => {
      component.buttonConfig = {
        buttonCombinations: [
          {
            title: 'Save/Submit Forms',
            ctrlKey: true,
            shiftKey: false,
            altKey: true,
            key: 's',
            route: '',
            id: 'submit'
          },
          { title: 'Logout', ctrlKey: true, shiftKey: false, altKey: true, key: 'o', route: '', id: 'logout' }
        ]
      } as any;

      const submitButton = document.createElement('button');
      submitButton.textContent = 'Submit';
      document.body.appendChild(submitButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});

      try {
        const event = keydown(document.createElement('div'), {
          ctrlKey: true,
          altKey: true,
          key: 'o',
          code: 'KeyS'
        });

        component.onKeydownHandler(event);

        expect(mockDialogOpen).toHaveBeenCalledWith(LogoutDialogComponent);
        expect(submitClick).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(true);
      } finally {
        submitButton.remove();
      }
    });

    it('falls back to the physical code only when the key is not a Latin letter', () => {
      jest.spyOn(component, 'isMacOS').mockReturnValue(true);
      component.buttonConfig = {
        buttonCombinations: [
          {
            title: 'Save/Submit Forms',
            ctrlKey: true,
            shiftKey: false,
            altKey: true,
            key: 's',
            route: '',
            id: 'submit'
          },
          { title: 'Logout', ctrlKey: true, shiftKey: false, altKey: true, key: 'o', route: '', id: 'logout' }
        ]
      } as any;

      const submitButton = document.createElement('button');
      submitButton.textContent = 'Submit';
      document.body.appendChild(submitButton);
      const submitClick = jest.spyOn(submitButton, 'click').mockImplementation(() => {});

      try {
        // Option+O on macOS reports a non-Latin character, so the code decides.
        const event = keydown(document.createElement('div'), {
          ctrlKey: true,
          altKey: true,
          key: 'ø',
          code: 'KeyO'
        });

        component.onKeydownHandler(event);

        expect(mockDialogOpen).toHaveBeenCalledWith(LogoutDialogComponent);
        expect(submitClick).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(true);
      } finally {
        submitButton.remove();
      }
    });
  });
});

describe('WebAppComponent page title', () => {
  const routeWithTitle = (title: string) => ({ outlet: 'primary', firstChild: null as any, data: of({ title }) });

  it('uses the current route tree after the injected root route is replaced', async () => {
    // Setting shouldReuseRoute to false makes the router replace the root route, so the
    // ActivatedRoute injected at startup keeps pointing at the old page (here: Reports).
    const staleRoot = { outlet: 'primary', firstChild: routeWithTitle('Reports'), data: of({}) };
    const currentRoot = { outlet: 'primary', firstChild: routeWithTitle('Clients'), data: of({}) };
    const navigationEvents = new Subject<any>();
    const router = { ...mockRouter, events: navigationEvents, routerState: { root: currentRoot } };
    const translateService = { ...mockTranslateService, get: jest.fn((key: string) => of(key)) };

    await TestBed.configureTestingModule({
      ...testingModuleMetadata,
      providers: [
        ...testingModuleMetadata.providers,
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: staleRoot },
        { provide: TranslateService, useValue: translateService }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(WebAppComponent);
    fixture.detectChanges();

    navigationEvents.next(new NavigationEnd(1, '/clients', '/clients'));

    expect(mockTitle.setTitle).toHaveBeenLastCalledWith('Clients');
    fixture.destroy();
  });
});
