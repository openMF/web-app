/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/* eslint-disable @angular-eslint/prefer-inject */
/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  HostListener,
  HostBinding,
  OnDestroy,
  inject
} from '@angular/core';
import { Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

/** rxjs Imports */
import { merge, Subscription, Subject } from 'rxjs';
import { filter, map, mergeMap, takeUntil, take } from 'rxjs/operators';

/** Translation Imports */
import { TranslateService } from '@ngx-translate/core';

/** Environment Configuration */
import { environment } from '../environments/environment';

/** Custom Services */
import { Logger } from './core/logger/logger.service';
import { ThemeStorageService } from './shared/theme-picker/theme-storage.service';
import { AlertService } from './core/alert/alert.service';
import { AuthenticationService } from './core/authentication/authentication.service';
import { SettingsService } from './settings/settings.service';
import { DocumentationLinksService } from 'app/shared/services/documentation-links.service';
import { IdleTimeoutService } from './home/timeout-dialog/idle-timeout.service';
import { SessionTimeoutDialogComponent } from './home/timeout-dialog/session-timeout-dialog.component';
import {
  SessionTimeoutWarningDialogComponent,
  SessionTimeoutWarningDialogData,
  SessionTimeoutWarningResult
} from './home/timeout-dialog/session-timeout-warning-dialog.component';
import { LogoutDialogComponent } from './shared/logout-dialog/logout-dialog.component';

/** Custom Items */
import { Alert } from './core/alert/alert.model';
import { KeyboardShortcutsConfiguration, ButtonCombination } from './keyboards-shortcut-config';
import { Dates } from './core/utils/dates';
import { animate, style, transition, trigger } from '@angular/animations';
import { I18nService } from './core/i18n/i18n.service';
import { DocumentLanguageService } from './core/i18n/document-language.service';
import { ThemingService } from './shared/theme-toggle/theming.service';

/** Initialize Logger */
const log = new Logger('MifosX');

import { registerLocaleData } from '@angular/common';
import localeAZ from '@angular/common/locales/az';
import localeCS from '@angular/common/locales/cs';
import localeEN from '@angular/common/locales/en';
import localeES from '@angular/common/locales/es';
import localeDE from '@angular/common/locales/de';
import localeFR from '@angular/common/locales/fr';
import localeIT from '@angular/common/locales/it';
import localeKO from '@angular/common/locales/ko';
import localeLT from '@angular/common/locales/lt';
import localeLV from '@angular/common/locales/lv';
import localeNE from '@angular/common/locales/ne';
import localePT from '@angular/common/locales/pt';
import localeSW from '@angular/common/locales/sw';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

registerLocaleData(localeAZ);
registerLocaleData(localeCS);
registerLocaleData(localeEN);
registerLocaleData(localeES);
registerLocaleData(localeDE);
registerLocaleData(localeFR);
registerLocaleData(localeIT);
registerLocaleData(localeKO);
registerLocaleData(localeLT);
registerLocaleData(localeLV);
registerLocaleData(localeNE);
registerLocaleData(localePT);
registerLocaleData(localeSW);

/**
 * Main web app component.
 */
@Component({
  selector: 'mifosx-web-app',
  templateUrl: './web-app.component.html',
  styleUrls: ['./web-app.component.scss'],
  animations: [
    trigger('opacityScale', [
      transition(':enter', [
        style({ opacity: 0, transform: 'scale(.95)' }),
        animate('100ms ease-out', style({ opacity: 1, transform: 'scale(1)' }))
      ]),
      transition(':leave', [
        style({ opacity: 1, transform: 'scale(1)' }),
        animate('75ms ease-in', style({ opacity: 0, transform: 'scale(.95)' }))
      ])
    ])
  ],

  // eslint-disable-next-line @angular-eslint/prefer-standalone
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WebAppComponent implements OnInit, OnDestroy {
  buttonConfig: KeyboardShortcutsConfiguration;

  i18nService: I18nService;
  private documentLanguageService = inject(DocumentLanguageService);

  private authSubscription: Subscription;
  /** The idle warning currently shown, if any. */
  private idleWarningDialogRef: MatDialogRef<SessionTimeoutWarningDialogComponent, SessionTimeoutWarningResult> | null =
    null;
  /** The sign-in the open idle warning was shown for. */
  private idleWarningSignIn: string | null = null;
  private destroy$ = new Subject<void>();

  /**
   * @param {Router} router Router for navigation.
   * @param {ActivatedRoute} activatedRoute Activated Route.
   * @param {Title} titleService Title Service.
   * @param {TranslateService} translateService Translate Service.
   * @param {ThemeStorageService} themeStorageService Theme Storage Service.
   * @param {MatSnackBar} snackBar Material Snackbar for notifications.
   * @param {AlertService} alertService Alert Service.
   * @param {SettingsService} settingsService Settings Service.
   * @param {AuthenticationService} authenticationService Authentication service.
   * @param {Dates} dateUtils Dates service.
   * @param {IdleTimeoutService} idle Idle timeout service.
   * @param {MatDialog} dialog Dialog component.
   */
  constructor(
    private router: Router,
    private activatedRoute: ActivatedRoute,
    private titleService: Title,
    private translateService: TranslateService,
    private themeStorageService: ThemeStorageService,
    public snackBar: MatSnackBar,
    private alertService: AlertService,
    private settingsService: SettingsService,
    private authenticationService: AuthenticationService,
    private themingService: ThemingService,
    private dateUtils: Dates,
    private idle: IdleTimeoutService,
    private dialog: MatDialog,
    private documentationLinks: DocumentationLinksService
  ) {}

  @HostBinding('class') public cssClass: string;

  /**
   * Initial Setup:
   *
   * 1) Logger
   *
   * 2) Language and Translations
   *
   * 3) Page Title
   *
   * 4) Alerts
   */

  ngOnInit() {
    this.themingService.theme.subscribe((value: string) => {
      this.cssClass = value;
    });
    this.themingService.setInitialDarkMode();
    this.themingService.setDarkMode(!!this.settingsService.themeDarkEnabled);

    // Setup logger
    if (environment.production) {
      Logger.enableProductionMode();
    }
    log.debug('init');

    // Setup translations
    this.translateService.addLangs(environment.supportedLanguages.split(','));
    if (this.settingsService.language) {
      this.translateService.use(this.settingsService.languageCode);
    } else {
      this.translateService.use(environment.defaultLanguage);
    }
    if (this.translateService.currentLang) {
      this.documentLanguageService.setDocumentLanguage(this.translateService.currentLang);
    }

    this.i18nService = new I18nService(this.translateService);

    // Change page title on navigation or language change, based on route data
    const onNavigationEnd = this.router.events.pipe(filter((event) => event instanceof NavigationEnd));
    merge(this.translateService.onLangChange, onNavigationEnd)
      .pipe(
        map(() => {
          // Start from the router's current root. Some components set shouldReuseRoute to
          // false, after which the injected root route is replaced and no longer updates.
          let route = this.router.routerState.root;
          while (route.firstChild) {
            route = route.firstChild;
          }
          return route;
        }),
        filter((route) => route.outlet === 'primary'),
        mergeMap((route) => route.data),
        takeUntil(this.destroy$)
      )
      .subscribe((event) => {
        const rawTitle = event['title'];
        if (!rawTitle) {
          this.i18nService
            .translate('APP_NAME')
            .pipe(take(1))
            .subscribe((t: any) => this.titleService.setTitle(t));
          return;
        }
        const translationKey = rawTitle.includes('.') ? rawTitle : `labels.text.${rawTitle}`;
        this.i18nService
          .translate(translationKey)
          .pipe(take(1))
          .subscribe((translated: any) => {
            // If the translation key was not found, ngx-translate returns the key itself
            const finalTitle = translated === translationKey ? rawTitle : translated;
            this.titleService.setTitle(finalTitle);
          });
      });

    // Stores top 100 user activites as local storage object.
    let activities: string[] = [];
    const storedLocation = localStorage.getItem('mifosXLocation');
    if (storedLocation) {
      try {
        const activitiesArray = JSON.parse(storedLocation);
        if (Array.isArray(activitiesArray)) {
          const length = activitiesArray.length;
          activities = length > 100 ? activitiesArray.slice(length - 100) : activitiesArray;
        }
      } catch {
        activities = [];
      }
    }
    // Store route URLs array in local storage on navigation end.
    onNavigationEnd.pipe(takeUntil(this.destroy$)).subscribe(() => {
      activities.push(this.router.url);
      localStorage.setItem('mifosXLocation', JSON.stringify(activities));
    });

    // Setup alerts with hover behavior
    this.alertService.alertEvent.subscribe((alertEvent: Alert) => {
      const action = alertEvent.action;
      const snackBarRef = this.snackBar.open(
        `${alertEvent.message}`,
        action ? action.label : this.translateService.instant('labels.buttons.Close'),
        {
          duration: 0, // Set to 0 - no auto-dismiss initially
          horizontalPosition: 'right',
          verticalPosition: 'top'
        }
      );
      if (action) {
        snackBarRef
          .onAction()
          .subscribe(() => this.router.navigate(action.commands, { queryParams: action.queryParams }));
      }
      // Handle hover behavior. An alert with a button to click needs more time than one that is only read.
      this.handleSnackbarHover(snackBarRef, action ? 10000 : 2000);
    });

    this.buttonConfig = new KeyboardShortcutsConfiguration();

    // initialize language and date format if they are null.
    if (!localStorage.getItem('mifosXLanguage')) {
      this.settingsService.setDefaultLanguage();
    }
    // Set default max date picker as Today
    this.settingsService.setBusinessDate(this.dateUtils.formatDate(new Date(), SettingsService.businessDateFormat));
    // Set the server list from the env var FINERACT_API_URLS, but avoid overwriting "Add new server" user choice
    if (!this.settingsService.servers?.length) {
      this.settingsService.setServers(environment.baseApiUrls.split(','));
    }
    // Set the Tenant Identifier(s) list from the env var
    if (!localStorage.getItem('mifosXTenantIdentifier')) {
      this.settingsService.setTenantIdentifier(environment.fineractPlatformTenantId || 'default');
    }
    this.settingsService.setTenantIdentifiers(environment.fineractPlatformTenantIds.split(','));

    // Apply the tenant's brand colour: the cached value is painted first so
    // there is no flash, then refreshed from the server. Read anonymously, so
    // it does not wait for authentication and the login screen is branded too.
    //
    // Deliberately after the server and tenant are settled above: the read
    // carries no credentials, so the tenant header is the only thing saying
    // whose branding to return. Re-run when the session changes, since signing
    // in can switch tenant; it is a no-op for a tenant already read.
    this.authenticationService.isAuthenticated$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.themeStorageService.loadTenantTheme());

    // Subscribe to session timeout If IdleTimeout is higher than 0 (zero)
    if (environment.session.timeout.idleTimeout > 0) {
      this.idle.warningDeadline$.pipe(takeUntil(this.destroy$)).subscribe((deadline) => {
        if (deadline === null) {
          // The user stayed signed in, here or in another tab.
          this.closeIdleWarning();
        } else {
          this.openIdleWarning(deadline);
        }
      });

      this.idle.$onSessionTimeout.pipe(takeUntil(this.destroy$)).subscribe(() => {
        const expiredSignIn = this.authenticationService.currentSignIn;
        this.closeIdleWarning();
        this.alertService.alert({
          type: 'Session timeout',
          message: this.translateService.instant('labels.text.Session timed out')
        });
        this.dialog.open(SessionTimeoutDialogComponent);
        setTimeout(() => {
          // Sign out only the sign-in that expired, not one that replaced it meanwhile. A sign-in that
          // was still waiting for its second factor keeps its id, so it is ended even if that completes now.
          if (this.authenticationService.currentSignIn === expiredSignIn) {
            this.logout();
          }
        }, 1000);
      });

      // Subscribed last: starting the service for a restored session can end it at once, and the
      // warning and timeout handlers above must already be listening when it does.
      this.authSubscription = this.authenticationService.isAuthenticated$.subscribe((loggedIn) => {
        if (loggedIn) {
          this.idle.start();
        } else {
          this.idle.stop();
        }
      });
    }
  }

  /**
   * Handle snackbar hover behavior - pause dismiss on hover, resume on leave
   * @param snackBarRef Reference to the snackbar
   * @param defaultDuration Default duration in milliseconds before auto-dismiss
   */
  private handleSnackbarHover(snackBarRef: MatSnackBarRef<any>, defaultDuration: number): void {
    snackBarRef
      .afterOpened()
      .pipe(take(1))
      .subscribe(() => {
        const snackbarContainer = document.querySelector('.mat-mdc-snack-bar-container');
        if (!snackbarContainer) {
          snackBarRef.dismiss();
          return;
        }

        let dismissTimer: any;

        // Start the auto-dismiss timer
        const startDismissTimer = () => {
          dismissTimer = setTimeout(() => {
            snackBarRef.dismiss();
          }, defaultDuration);
        };

        // Pause auto-dismiss on hover (mouseenter)
        snackbarContainer.addEventListener('mouseenter', () => {
          if (dismissTimer) {
            clearTimeout(dismissTimer);
            dismissTimer = null;
          }
        });

        // Resume auto-dismiss when cursor leaves (mouseleave)
        snackbarContainer.addEventListener('mouseleave', () => {
          startDismissTimer();
        });

        // Start initial timer
        startDismissTimer();
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.authSubscription) {
      this.authSubscription.unsubscribe();
    }
  }

  /**
   * Shows the idle warning, which counts down to the deadline and lets the user stay signed in.
   * @param {number} deadline Time (epoch ms) at which the session ends.
   */
  private openIdleWarning(deadline: number): void {
    // The choice applies only to the sign-in the warning was shown for, not to one that replaced it.
    const signIn = this.authenticationService.currentSignIn;
    if (this.idleWarningDialogRef) {
      if (this.idleWarningSignIn === signIn) {
        this.idleWarningDialogRef.componentInstance?.setDeadline(deadline);
        return;
      }
      // Another sign-in took over while the warning was open: warn again for that one.
      this.closeIdleWarning();
    }
    const dialogRef = this.dialog.open<
      SessionTimeoutWarningDialogComponent,
      SessionTimeoutWarningDialogData,
      SessionTimeoutWarningResult
    >(SessionTimeoutWarningDialogComponent, {
      data: { deadline },
      disableClose: true,
      // Going back or forward in the browser must not close the warning while the session runs out.
      closeOnNavigation: false,
      ariaLabelledBy: 'session-timeout-warning-title',
      ariaDescribedBy: 'session-timeout-warning-message'
    });
    this.idleWarningDialogRef = dialogRef;
    this.idleWarningSignIn = signIn;
    // Act as soon as the dialog starts to close, not after its exit animation, so a choice made just
    // before the deadline is not judged after it.
    dialogRef.beforeClosed().subscribe((result) => {
      if (this.idleWarningDialogRef === dialogRef) {
        this.idleWarningDialogRef = null;
      }
      if (signIn !== this.authenticationService.currentSignIn) {
        return;
      }
      if (result === 'stay') {
        this.idle.extend();
      } else if (result === 'signOut') {
        this.logout();
      }
    });
  }

  /** Closes the idle warning without acting on it. */
  private closeIdleWarning(): void {
    const dialogRef = this.idleWarningDialogRef;
    this.idleWarningDialogRef = null;
    dialogRef?.close();
  }

  logout() {
    this.authenticationService.logout().subscribe(() => this.router.navigate(['/login'], { replaceUrl: true }));
  }

  /**
   * Opens the logout confirmation dialog and only runs the existing logout flow
   * once the operator confirms. Cancelling or dismissing the dialog preserves
   * the authenticated session. Automatic flows (such as the session idle
   * timeout) keep calling {@link logout} directly and are never interrupted by
   * this dialog.
   */
  confirmLogout() {
    this.dialog
      .open(LogoutDialogComponent)
      .afterClosed()
      .pipe(take(1))
      .subscribe((confirmed: boolean) => {
        if (confirmed) {
          this.logout();
        }
      });
  }

  help() {
    this.documentationLinks.open('userManual');
  }

  // Monitor all keyboard events and execute keyboard shortcuts
  @HostListener('window:keydown', ['$event'])
  onKeydownHandler(event: KeyboardEvent) {
    if (event.isComposing) {
      return;
    }

    const isEditable = this.isEditableTarget(event.target);

    // In editable targets (inputs, textareas, etc.), only allow Submit and Cancel.
    // On non-macOS platforms (Windows/Linux), require a plain Latin letter to keep
    // AltGr characters like ś and € safe. On macOS, Option modifies event.key
    // (e.g. Ctrl+Option+S reports 'ß' and Ctrl+Option+X reports '≈'), so skip the
    // Latin-letter check to let Submit and Cancel resolve through the code fallback.
    if (isEditable && !this.isMacOS() && !/^[a-zA-Z]$/.test(event.key)) {
      return;
    }

    const routeD = this.findShortcut(event);

    if (!routeD) {
      return;
    }

    // In editable targets, only Submit and Cancel shortcuts are permitted.
    if (isEditable && routeD.id !== 'submit' && routeD.id !== 'cancel') {
      return;
    }

    // The event is an application shortcut, so its browser default must not run.
    // This happens before dispatch so a missing optional DOM target still cannot
    // let the browser perform an unrelated action.
    event.preventDefault();

    switch (routeD.id) {
      case 'logout':
        this.confirmLogout();
        break;
      case 'help':
        this.help();
        break;
      case 'runReport':
        // The Run Report button in run-report.component.html uses the lowercase id.
        document.getElementById('runreport')?.click();
        break;
      case 'cancel':
        this.clickButtonByLabel('Cancel');
        break;
      case 'submit':
        this.clickButtonByLabel('Submit');
        break;
      default:
        this.router.navigate([routeD.route], { relativeTo: this.activatedRoute });
    }
  }

  /**
   * Clicks the first button whose text is the given label, in the current language
   * (`labels.buttons.<label>`) or in English, since a few templates still hardcode it.
   */
  private clickButtonByLabel(label: string): void {
    const labels = [
      this.translateService.instant(`labels.buttons.${label}`),
      label
    ];
    const button = Array.from(document.querySelectorAll('button')).find((el) => labels.includes(el.textContent.trim()));
    button?.click();
  }

  /**
   * Resolves the configured shortcut for a keyboard event.
   *
   * The character produced by the event wins, because that is what the operator
   * sees on their own layout. The physical `code` is only a fallback on macOS for
   * keys that do not produce a Latin letter, which is how macOS reports characters
   * while Option is held (`⌥N` yields `˜`). On other platforms like Windows and
   * Linux, Ctrl+Alt can represent AltGr, so falling back to `code` could trigger
   * shortcuts on layout-specific AltGr characters (such as AltGr+E producing `€`).
   */
  private findShortcut(event: KeyboardEvent): ButtonCombination | undefined {
    if (event.metaKey) {
      return undefined;
    }

    const candidates = this.buttonConfig.buttonCombinations.filter(
      (x) => x.ctrlKey === event.ctrlKey && x.shiftKey === event.shiftKey && x.altKey === event.altKey
    );

    const key = event.key.toLowerCase();
    const keyMatch = candidates.find((x) => x.key.toLowerCase() === key);
    if (keyMatch) {
      return keyMatch;
    }

    if (/^[a-z]$/.test(key)) {
      return undefined;
    }

    if (!this.isMacOS()) {
      return undefined;
    }

    return candidates.find((x) => event.code === `Key${x.key.toUpperCase()}`);
  }

  /**
   * Returns true when the client is running on macOS.
   * Limiting the physical code fallback to macOS prevents AltGr key combinations
   * on Windows and Linux from erroneously triggering shortcuts.
   */
  isMacOS(): boolean {
    if (typeof navigator === 'undefined') {
      return false;
    }
    const nav = navigator as { userAgentData?: { platform?: string }; platform?: string; userAgent?: string };
    const platform = (nav.userAgentData?.platform || nav.platform || nav.userAgent || '').toLowerCase();
    return platform.includes('mac') || platform.includes('darwin');
  }

  /**
   * Returns true when a keyboard event comes from a control the user can edit.
   * Shortcuts must not run while text is being entered, and contenteditable
   * events may target a nested element rather than the editable container.
   */
  private isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }

    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
      return true;
    }

    // Angular Material renders mat-select as a custom element with a combobox role
    // rather than a native <select>, and ARIA text controls may wrap non-editable
    // elements. Form controls like checkboxes, radios, and slide toggles are also guarded.
    if (
      target.closest(
        'mat-select, mat-checkbox, mat-radio-button, mat-slide-toggle, [role="combobox"], [role="textbox"], [role="searchbox"], [role="checkbox"], [role="radio"], [role="switch"]'
      ) !== null
    ) {
      return true;
    }

    if (target.isContentEditable) {
      return true;
    }

    const editableAncestor = target.closest('[contenteditable]');
    return editableAncestor !== null && editableAncestor.getAttribute('contenteditable') !== 'false';
  }
}
