/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject, DestroyRef, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';
import { activities } from '../activities';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DashboardEngineComponent } from 'app/analytics/dashboard-engine/dashboard-engine.component';
import { GLOBAL_ANALYTICS_DASHBOARD } from 'app/analytics/global-dashboard.config';
import { MatTab, MatTabContent, MatTabGroup } from '@angular/material/tabs';
import { OnboardingBoardComponent } from './onboarding-board/onboarding-board.component';
import { CommercialPanelComponent } from './commercial-panel/commercial-panel.component';
import { OriginationDashboardComponent } from './origination-dashboard/origination-dashboard.component';
import { TranslateService } from '@ngx-translate/core';

/**
 * Dashboard component.
 */
@Component({
  selector: 'mifosx-dashboard',
  standalone: true,
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DashboardEngineComponent,
    MatTab,
    MatTabContent,
    MatTabGroup,
    OnboardingBoardComponent,
    CommercialPanelComponent,
    OriginationDashboardComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private translateService = inject(TranslateService);

  /** Search Text. */
  searchText: FormControl = new FormControl();
  /** Filtered Activities. */
  filteredActivities!: Observable<any[]>;
  /** All User Activities. */
  allActivities: any[] = activities;
  /** Dashboard definition */
  dashboardDefinition = GLOBAL_ANALYTICS_DASHBOARD;
  /** Office options from resolver */
  offices: any[] = [];
  /** Product options */
  products: any[] = [];
  /** Client group options */
  clientGroups: any[] = [];

  // Origination is optional and follows these tabs.
  readonly tabs = { dashboard: 0, onboarding: 1, commercial: 2 } as const;
  /** Selected tab. Analytics stays the landing view. */
  readonly selectedTab = signal<number>(this.tabs.dashboard);
  private tabBeforeTaskLink: number | null = null;
  /** Files and Retention is open in the financial panel. */
  readonly filesOpen = signal(false);

  constructor() {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('operationsTask')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((key) => {
        if (key !== null) {
          this.tabBeforeTaskLink ??= this.selectedTab();
          this.selectedTab.set(this.tabs.onboarding);
        } else {
          if (this.tabBeforeTaskLink !== null && this.router.currentNavigation()?.trigger === 'popstate') {
            this.selectedTab.set(this.tabBeforeTaskLink);
          }
          this.tabBeforeTaskLink = null;
        }
      });
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('financialPanel') === 'files'),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((open) => {
        this.filesOpen.set(open);
        if (open) this.selectedTab.set(this.tabs.onboarding);
      });
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { offices: any[]; products?: any[]; clientGroups?: any[] }) => {
        this.offices = data.offices || [];
        this.products = data.products || [];
        this.clientGroups = data.clientGroups || [];
      });
  }

  ngOnInit() {
    this.setFilteredActivities();
  }

  /**
   * Selects a tab. Leaving Onboarding Board clears its links, so reopening the same one is a new navigation.
   * @param {number} index Selected tab index.
   */
  selectTab(index: number): void {
    this.selectedTab.set(index);
    if (index === this.tabs.onboarding || (this.tabBeforeTaskLink === null && !this.filesOpen())) return;
    this.tabBeforeTaskLink = null;
    this.replaceParams({ operationsTask: null, ...(this.filesOpen() ? { financialPanel: null } : {}) });
  }

  /** Keeps Files and Retention in the address, so that the browser returns to it from one of its files. */
  linkFiles(open: boolean): void {
    if (open !== this.filesOpen()) this.replaceParams({ financialPanel: open ? 'files' : null });
  }

  private replaceParams(queryParams: Params): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  /**
   * Sets filtered activities for autocomplete.
   */
  setFilteredActivities() {
    this.filteredActivities = this.searchText.valueChanges.pipe(
      map((activity: any) => (typeof activity === 'string' ? activity : activity.activity)),
      map((activityName: string) => (activityName ? this.filterActivity(activityName) : this.allActivities))
    );
  }

  /**
   * Filters activities.
   * @param activityName Activity name to filter activity by.
   * @returns {any} Filtered activities.
   */
  private filterActivity(activityName: string): any {
    const filterValue = activityName.toLowerCase();
    return this.allActivities.filter(
      (activity) => this.translateService.instant(activity.activity).toLowerCase().indexOf(filterValue) === 0
    );
  }
}
