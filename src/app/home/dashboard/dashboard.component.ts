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
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { activities } from '../activities';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DashboardEngineComponent } from 'app/analytics/dashboard-engine/dashboard-engine.component';
import { GLOBAL_ANALYTICS_DASHBOARD } from 'app/analytics/global-dashboard.config';
import { MatTab, MatTabContent, MatTabGroup } from '@angular/material/tabs';
import { OnboardingBoardComponent } from './onboarding-board/onboarding-board.component';
import { OperationsDashboardComponent } from './operations-dashboard/operations-dashboard.component';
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
    OriginationDashboardComponent,
    OperationsDashboardComponent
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

  /** Index of the Operations tab, opened by `?operationsTask=` links from the boards. */
  readonly operationsTab = 3;
  /** Selected tab. Analytics stays the landing view. */
  readonly selectedTab = signal(0);
  /** Whether the URL still carries an `?operationsTask=` link. */
  private taskLinked = false;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.taskLinked = params.has('operationsTask');
      if (this.taskLinked) this.selectedTab.set(this.operationsTab);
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
   * Selects a tab. Leaving Operations clears the task link, so reopening the same link is a new navigation.
   * @param {number} index Selected tab index.
   */
  selectTab(index: number): void {
    this.selectedTab.set(index);
    if (index === this.operationsTab || !this.taskLinked) return;
    this.taskLinked = false;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { operationsTask: null },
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
