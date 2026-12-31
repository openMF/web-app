/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CheckerInboxCountService } from 'app/tasks/checker-inbox-count.service';
import { environment } from 'environments/environment';
/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  Input,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  inject
} from '@angular/core';
import { MatBadge } from '@angular/material/badge';
import { MatDialog } from '@angular/material/dialog';
import { IsActiveMatchOptions, Router, RouterLink, RouterLinkActive } from '@angular/router';

/** Custom Components */
import { KeyboardShortcutsDialogComponent } from 'app/shared/keyboard-shortcuts-dialog/keyboard-shortcuts-dialog.component';

/** Custom Services */
import { AuthenticationService } from '../../authentication/authentication.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { DocumentationLinksService } from 'app/shared/services/documentation-links.service';

/** Custom Imports */
import { frequentActivities } from './frequent-activities';
import { SettingsService } from 'app/settings/settings.service';
import { NgClass } from '@angular/common';
import { MatIconButton, MatButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatDivider } from '@angular/material/divider';
import { MatNavList, MatListItem } from '@angular/material/list';
import { MatIcon } from '@angular/material/icon';
import { MatLine } from '@angular/material/grid-list';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { remittanceConfig } from '../../../remittances/remittance.config';
import { LogoutDialogComponent } from 'app/shared/logout-dialog/logout-dialog.component';

import { catchError, finalize, of, take } from 'rxjs';

/**
 * Sidenav component.
 */
@Component({
  selector: 'mifosx-sidenav',
  templateUrl: './sidenav.component.html',
  styleUrls: ['./sidenav.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    NgClass,
    MatIconButton,
    MatTooltip,
    FaIconComponent,
    MatDivider,
    MatNavList,
    MatListItem,
    RouterLinkActive,
    MatBadge,
    MatIcon,
    MatLine
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SidenavComponent implements OnInit, AfterViewInit {
  checkerCount = inject(CheckerInboxCountService);
  readonly cbIldEnabled = environment.cbIldEnabled;
  private router = inject(Router);
  dialog = inject(MatDialog);
  private authenticationService = inject(AuthenticationService);
  private settingsService = inject(SettingsService);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private documentationLinks = inject(DocumentationLinksService);

  /** True if sidenav is in collapsed state. */
  @Input() sidenavCollapsed: boolean;
  /** Tooltip position */
  tooltipPosition = 'after';
  /** The origination dashboard lives under /dashboard and has its own entry, so only the exact path is active. */
  readonly dashboardActiveOptions: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored'
  };
  /** Username of authenticated user. */
  username: string;
  /** Array of all user activities */
  userActivity: string[];
  /** Mapped Activites */
  mappedActivities: any[] = [];
  /** Collection of possible frequent activities */
  frequentActivities: any[] = frequentActivities;
  /** Whether remittance feature is enabled */
  mifosRemittanceEnabled = remittanceConfig.isRemittanceEnabled;

  /* Refernce of logo */
  @ViewChild('logo') logo: ElementRef<any>;
  /* Template for popover on logo */
  @ViewChild('templateLogo') templateLogo: TemplateRef<any>;
  /* Reference of user panel */
  @ViewChild('userPanel') userPanel: ElementRef<any>;
  /* Template for popover on user panel */
  @ViewChild('templateUserPanel') templateUserPanel: TemplateRef<any>;
  /* Reference of frequently accessed */
  @ViewChild('frequentlyAccessed') frequentlyAccessed: ElementRef<any>;
  /* Template for popover on frequently accessed */
  @ViewChild('templateFrequentlyAccessed') templateFrequentlyAccessed: TemplateRef<any>;
  /* Reference of dashboard */
  @ViewChild('dashboard', { read: ElementRef }) dashboard: ElementRef<any>;
  /* Template for popover on dashboard */
  @ViewChild('templateDashboard') templateDashboard: TemplateRef<any>;
  /* Reference of navigation */
  @ViewChild('navigation', { read: ElementRef }) navigation: ElementRef<any>;
  /* Template for popover on navigation */
  @ViewChild('templateNavigation') templateNavigation: TemplateRef<any>;
  /* Reference of frequent postings */
  @ViewChild('frequentPostings', { read: ElementRef }) frequentPostings: ElementRef<any>;
  /* Template for popover on frequent postings */
  @ViewChild('templateFrequentPostings') templateFrequentPostings: TemplateRef<any>;
  /* Reference of create journal entry */
  @ViewChild('createJournalEntry', { read: ElementRef }) createJournalEntry: ElementRef<any>;
  /* Template for popover on create journal entry */
  @ViewChild('templateCreateJournalEntry') templateCreateJournalEntry: TemplateRef<any>;
  /* Refernce of chart of accounts */
  @ViewChild('chartOfAccounts', { read: ElementRef }) chartOfAccounts: ElementRef<any>;
  /* Template for popover on chart of accounts */
  @ViewChild('templateChartOfAccounts') templateChartOfAccounts: TemplateRef<any>;

  /**
   * @param {Router} router Router for navigation.
   * @param {MatDialog} dialog Mat Dialog
   * @param {AuthenticationService} authenticationService Authentication Service.
   * @param {SettingsService} settingsService Settings Service.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    this.userActivity = this.readUserActivity();
  }

  private readUserActivity(): string[] {
    const stored = localStorage.getItem('mifosXLocation');
    if (!stored) {
      return [];
    }
    try {
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Sets the username of the authenticated user.
   */
  ngOnInit() {
    const credentials = this.authenticationService.getCredentials();
    this.username = credentials.username;
    this.setMappedAcitivites();
  }

  /**
   * Logs out the authenticated user and redirects to login page.
   * Uses unified AuthenticationService which handles both OAuth2 and OIDC logout.
   */
  logout() {
    this.authenticationService
      .logout()
      .pipe(
        take(1),
        catchError(() => of(void 0)),
        finalize(() => this.router.navigate(['/login'], { replaceUrl: true }))
      )
      .subscribe();
  }

  /**
   * Opens the logout confirmation dialog and only runs the existing logout flow
   * once the operator confirms. Cancelling or dismissing the dialog preserves
   * the authenticated session.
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

  /**
   * Opens Mifos JIRA Wiki page.
   */
  help() {
    this.documentationLinks.open('userManual');
  }

  /**
   * Opens Keyboard shortcuts dialog.
   */
  showKeyboardShortcuts() {
    const dialogRef = this.dialog.open(KeyboardShortcutsDialogComponent);
    dialogRef.afterClosed().subscribe((response: any) => {});
  }

  /**
   * Returns top three frequent activities.
   */
  getFrequentActivities() {
    const frequencyCounts: any = {};
    let index = this.userActivity?.length;
    while (index) {
      const activity = this.userActivity[--index];
      frequencyCounts[activity] = (frequencyCounts[activity] || 0) + 1;
    }
    const frequencyCountsArray = Object.entries(frequencyCounts);
    const topThreeFrequentActivities = frequencyCountsArray
      .sort((a: any, b: any) => b[1] - a[1])
      .map((entry: any[]) => entry[0])
      .filter(
        (activity: string) => ![
            '/',
            '/login',
            '/home',
            '/dashboard'
          ].includes(activity)
      )
      .slice(0, 3);
    return topThreeFrequentActivities;
  }

  /**
   * Maps frequently accessed urls to button objects.
   */
  setMappedAcitivites() {
    const activities: string[] = this.getFrequentActivities();
    activities.forEach((activity: string) => {
      if (activity.includes('/clients')) {
        this.pushActivity('/clients');
      } else if (activity.includes('/groups')) {
        this.pushActivity('/groups');
      } else if (activity.includes('/centers')) {
        this.pushActivity('/centers');
      } else if (activity.includes('/accounting')) {
        this.pushActivity('/accounting');
      } else if (activity.includes('/reports')) {
        this.pushActivity('/reports');
      } else if (activity.includes('/appusers')) {
        this.pushActivity('/appusers');
      } else if (activity.includes('/organization')) {
        this.pushActivity('/organization');
      } else if (activity.includes('/system')) {
        this.pushActivity('/system');
      } else if (activity.includes('/products')) {
        this.pushActivity('/products');
      } else if (activity.includes('/templates')) {
        this.pushActivity('/templates');
      }
    });
    this.mappedActivities.reverse();
  }

  /**
   * Pushes activity to mapped activities
   * @param {string} path Activity Path
   */
  pushActivity(path: string) {
    const activity = this.frequentActivities.find((entry: any) => entry.path === path);
    if (!this.mappedActivities.includes(activity)) {
      this.mappedActivities.push(activity);
    }
  }

  /**
   * Popover function
   * @param template TemplateRef<any>.
   * @param target HTMLElement | ElementRef<any>.
   * @param position String.
   * @param backdrop Boolean.
   */
  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    if (!target) {
      return;
    }
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * Steps of the sidenav tour, in order. A step's target is undefined when
   * its element isn't rendered, e.g. a menu item hidden by mifosxHasPermission.
   */
  private get sidenavTourSteps(): {
    name: string;
    template: TemplateRef<any>;
    target: ElementRef<any> | undefined;
    position: string;
  }[] {
    return [
      { name: 'logo', template: this.templateLogo, target: this.logo, position: 'bottom' },
      { name: 'userPanel', template: this.templateUserPanel, target: this.userPanel, position: 'bottom' },
      {
        name: 'frequentlyAccessed',
        template: this.templateFrequentlyAccessed,
        target: this.frequentlyAccessed,
        position: 'bottom'
      },
      { name: 'dashboard', template: this.templateDashboard, target: this.dashboard, position: 'bottom' },
      { name: 'navigation', template: this.templateNavigation, target: this.navigation, position: 'bottom' },
      {
        name: 'frequentPostings',
        template: this.templateFrequentPostings,
        target: this.frequentPostings,
        position: 'top'
      },
      {
        name: 'createJournalEntry',
        template: this.templateCreateJournalEntry,
        target: this.createJournalEntry,
        position: 'top'
      },
      {
        name: 'chartOfAccounts',
        template: this.templateChartOfAccounts,
        target: this.chartOfAccounts,
        position: 'top'
      }
    ];
  }

  /**
   * Shows the popover of a sidenav tour step.
   * @param step Step to show; nothing is shown if undefined.
   */
  private showTourStep(step?: { template: TemplateRef<any>; target: ElementRef<any>; position: string }): void {
    if (step) {
      this.showPopover(step.template, step.target, step.position, true);
    }
  }

  /**
   * Shows the next rendered sidenav tour step after the current one,
   * or moves on to the breadcrumbs tour if there is none.
   * @param current Name of the current step.
   */
  showNextTourStep(current: string): void {
    const steps = this.sidenavTourSteps;
    const currentIndex = steps.findIndex((step) => step.name === current);
    const next = steps.slice(currentIndex + 1).find((step) => step.target);
    if (next) {
      this.showTourStep(next);
    } else {
      this.nextStep();
    }
  }

  /**
   * Shows the previous rendered sidenav tour step before the current one,
   * or moves back to the toolbar tour if there is none.
   * @param current Name of the current step.
   */
  showPreviousTourStep(current: string): void {
    const steps = this.sidenavTourSteps;
    const currentIndex = steps.findIndex((step) => step.name === current);
    const previous = steps
      .slice(0, currentIndex)
      .reverse()
      .find((step) => step.target);
    if (previous) {
      this.showTourStep(previous);
    } else {
      this.previousStep();
    }
  }

  /**
   * To show popovers
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showSideNav) {
      setTimeout(() => {
        this.showTourStep(this.sidenavTourSteps.find((step) => step.target));
      });
    }
    if (this.configurationWizardService.showSideNavChartofAccounts) {
      setTimeout(() => {
        this.showTourStep([...this.sidenavTourSteps].reverse().find((step) => step.target));
      });
    }
  }

  /**
   * Next Step (Breadcrumbs) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showSideNav = false;
    this.configurationWizardService.showSideNavChartofAccounts = false;
    this.configurationWizardService.showBreadcrumbs = true;
    this.router.routeReuseStrategy.shouldReuseRoute = () => false;
    this.router.onSameUrlNavigation = 'reload';
    this.router.navigate(['/home']);
  }

  /**
   * Previous Step (Toolbar) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showSideNav = false;
    this.configurationWizardService.showSideNavChartofAccounts = false;
    this.configurationWizardService.showToolbarAdmin = true;
    this.router.routeReuseStrategy.shouldReuseRoute = () => false;
    this.router.onSameUrlNavigation = 'reload';
    this.router.navigate(['/home']);
  }

  get tenantIdentifier(): string {
    if (!this.settingsService.tenantIdentifier || this.settingsService.tenantIdentifier === '') {
      return 'default';
    }
    return this.settingsService.tenantIdentifier;
  }
}
