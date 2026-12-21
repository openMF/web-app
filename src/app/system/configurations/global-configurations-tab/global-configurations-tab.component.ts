/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  TemplateRef,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import {
  MatTableDataSource,
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow,
  MatNoDataRow
} from '@angular/material/table';
import { Router } from '@angular/router';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatPrefix } from '@angular/material/form-field';
import { MatSlideToggle, MatSlideToggleChange } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { debounceTime, finalize, map } from 'rxjs/operators';

/** Custom Services */
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { SystemService } from '../../system.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';

/** Custom Models and Helpers */
import { GlobalConfiguration } from './configuration.model';
import {
  CONFIGURATION_CATEGORIES,
  CONFIGURATION_CATEGORY_ICONS,
  CONFIGURATION_CATEGORY_LABELS,
  CONFIGURATION_STATUS_FILTERS,
  CONFIGURATION_STATUS_FILTER_LABELS,
  ConfigurationCategory,
  ConfigurationCategoryFilter,
  ConfigurationStatusFilter,
  ConfigurationValueKind,
  configurationCategory,
  configurationValueKind,
  dateValueText,
  hasValue,
  matchesCategory,
  matchesSearch,
  matchesStatus,
  readableConfigurationName
} from './global-configuration-presentation';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A configuration with the fields the page shows. */
export interface ConfigurationRow extends GlobalConfiguration {
  /** Readable name, such as "Penalty wait period". */
  displayName: string;
  /** Area the configuration belongs to. */
  category: ConfigurationCategory;
  /** The value the configuration uses. */
  valueKind: ConfigurationValueKind;
}

/**
 * Adds the fields the page shows to a configuration.
 * @param configuration The configuration.
 */
export function toConfigurationRow(configuration: GlobalConfiguration): ConfigurationRow {
  return {
    ...configuration,
    displayName: readableConfigurationName(configuration.name),
    category: configurationCategory(configuration.name),
    valueKind: configurationValueKind(configuration)
  };
}

/**
 * Global configurations tab.
 *
 * Shows the configurations grouped by area, with a search, a status filter, a switch to
 * enable or disable each one and a panel with the details of the selected configuration.
 */
@Component({
  selector: 'mifosx-global-configurations-tab',
  templateUrl: './global-configurations-tab.component.html',
  styleUrls: ['./global-configurations-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatPrefix,
    MatProgressBar,
    MatSlideToggle,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatSortHeader,
    MatTooltip,
    MatIconButton,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GlobalConfigurationsTabComponent implements OnInit, AfterViewInit {
  private alertService = inject(AlertService);
  private pendingApproval = inject(PendingApprovalService);
  private systemService = inject(SystemService);
  private router = inject(Router);
  private translateService = inject(TranslateService);
  private popoverService = inject(PopoverService);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in configurations table. */
  readonly displayedColumns: string[] = [
    'displayName',
    'category',
    'value',
    'enabled',
    'actions'
  ];

  readonly categories = CONFIGURATION_CATEGORIES;
  readonly categoryLabels = CONFIGURATION_CATEGORY_LABELS;
  readonly categoryIcons = CONFIGURATION_CATEGORY_ICONS;
  readonly statusFilters = CONFIGURATION_STATUS_FILTERS;
  readonly statusFilterLabels = CONFIGURATION_STATUS_FILTER_LABELS;
  readonly hasValue = hasValue;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<ConfigurationStatusFilter>('ALL', { nonNullable: true });
  readonly categoryControl = new FormControl<ConfigurationCategoryFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  // Clicking the selected chip clears the listbox, which then means all.
  private readonly status = toSignal(
    this.statusControl.valueChanges.pipe(map((value): ConfigurationStatusFilter => value ?? 'ALL')),
    { initialValue: 'ALL' as ConfigurationStatusFilter }
  );
  private readonly category = toSignal(
    this.categoryControl.valueChanges.pipe(map((value): ConfigurationCategoryFilter => value ?? 'ALL')),
    { initialValue: 'ALL' as ConfigurationCategoryFilter }
  );

  /** Configurations, or null before they are loaded. */
  readonly configurations = signal<ConfigurationRow[] | null>(null);
  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  /** IDs of the configurations being enabled or disabled. */
  readonly updating = signal<ReadonlySet<number>>(new Set());
  /** ID of the configuration shown in the details panel. */
  readonly selectedId = signal<number | null>(null);

  readonly selectedConfiguration = computed(
    () => this.configurations()?.find((configuration) => configuration.id === this.selectedId()) ?? null
  );

  /** Number of enabled configurations, for the summary. */
  readonly enabledCount = computed(
    () => (this.configurations() ?? []).filter((configuration) => configuration.enabled).length
  );
  readonly totalCount = computed(() => (this.configurations() ?? []).length);

  /** Configurations that match the search, for the counts. */
  private readonly searched = computed(() =>
    (this.configurations() ?? []).filter((configuration) => matchesSearch(configuration, this.search()))
  );

  /** Configurations in each category, among those that match the search and status. */
  readonly categoryCounts = computed(() => {
    const counts = { ALL: 0 } as Record<ConfigurationCategoryFilter, number>;
    CONFIGURATION_CATEGORIES.forEach((category) => (counts[category] = 0));
    this.searched()
      .filter((configuration) => matchesStatus(configuration, this.status()))
      .forEach((configuration) => {
        counts.ALL++;
        counts[configuration.category]++;
      });
    return counts;
  });

  /** Configurations of each status, among those that match the search and category. */
  readonly statusCounts = computed(() => {
    const inCategory = this.searched().filter((configuration) => matchesCategory(configuration, this.category()));
    return {
      ALL: inCategory.length,
      ENABLED: inCategory.filter((configuration) => configuration.enabled).length,
      DISABLED: inCategory.filter((configuration) => !configuration.enabled).length
    } as Record<ConfigurationStatusFilter, number>;
  });

  /** Configurations shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter(
      (configuration) => matchesStatus(configuration, this.status()) && matchesCategory(configuration, this.category())
    )
  );

  /** Data source for configurations table. */
  readonly dataSource = new MatTableDataSource<ConfigurationRow>([]);

  /** Paginator for configurations table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for configurations table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of filter */
  @ViewChild('filter') filter: ElementRef<any>;
  /* Template for popover on filter */
  @ViewChild('templateFilter') templateFilter: TemplateRef<any>;
  /* Reference of configurations table */
  @ViewChild('configurationsTable') configurationsTable: ElementRef<any>;
  /* Template for popover on configurations table */
  @ViewChild('templateConfigurationsTable') templateConfigurationsTable: TemplateRef<any>;

  /** IDs of the configurations changed since the configurations started loading. */
  private changedWhileLoading = new Set<number>();

  constructor() {
    effect(() => {
      this.dataSource.data = this.filtered();
    });
    this.selectAllWhenCleared(this.statusControl);
    this.selectAllWhenCleared(this.categoryControl);
  }

  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (configuration: ConfigurationRow, column: string) => {
      switch (column) {
        case 'displayName':
          return configuration.displayName.toLowerCase();
        case 'category':
          return this.translateService.instant(CONFIGURATION_CATEGORY_LABELS[configuration.category]);
        case 'enabled':
          return configuration.enabled ? 1 : 0;
        case 'value':
          return this.sortValue(configuration);
        default:
          return (configuration as any)[column];
      }
    };
    this.setConfigurationData();
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() || this.statusControl.value !== 'ALL' || this.categoryControl.value !== 'ALL'
    );
  }

  /**
   * Loads the configurations.
   */
  setConfigurationData(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    const changed = new Set<number>();
    this.changedWhileLoading = changed;
    this.systemService
      .getConfigurations()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (configurationData: { globalConfiguration?: GlobalConfiguration[] }) => {
          // A change saved while loading is newer than the loaded configuration, so it is kept.
          const shown = new Map(
            (this.configurations() ?? []).map((configuration) => [
              configuration.id,
              configuration
            ])
          );
          this.configurations.set(
            (configurationData?.globalConfiguration ?? []).map(
              (configuration) =>
                (changed.has(configuration.id) && shown.get(configuration.id)) || toConfigurationRow(configuration)
            )
          );
          this.syncBusinessDate(shown);
        },
        error: () => this.loadFailed.set(true)
      });
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.statusControl.setValue('ALL');
    this.categoryControl.setValue('ALL');
  }

  /**
   * Shows the details of a configuration, or hides them when it is already shown.
   * @param configuration The configuration.
   */
  toggleDetails(configuration: ConfigurationRow): void {
    this.selectedId.set(this.selectedId() === configuration.id ? null : configuration.id);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
  }

  /**
   * Enables or disables a configuration from its switch.
   * @param configuration The configuration.
   * @param change The switch change.
   */
  onToggle(configuration: ConfigurationRow, change: MatSlideToggleChange): void {
    this.setEnabled(configuration, change.checked, change.source);
  }

  /**
   * Enables or disables a configuration.
   * @param configuration The configuration.
   * @param enabled Whether to enable it.
   * @param toggle The switch that was used, put back when the change is not made.
   */
  setEnabled(configuration: ConfigurationRow, enabled: boolean, toggle?: MatSlideToggle): void {
    if (this.updating().has(configuration.id)) {
      return;
    }
    const restore = () => {
      if (toggle) {
        toggle.checked = configuration.enabled;
      }
    };
    this.setUpdating(configuration.id, true);
    this.systemService
      .updateConfiguration(String(configuration.id), { enabled })
      .pipe(finalize(() => this.setUpdating(configuration.id, false)))
      .subscribe({
        next: (response: any) => {
          // When a checker has to approve the change first, the configuration stays as it is.
          if (this.pendingApproval.handle(response)) {
            restore();
            return;
          }
          const saved: boolean = response?.changes?.enabled ?? enabled;
          this.patch(configuration.id, { enabled: saved });
          if (configuration.name === SettingsService.businessDateConfigName) {
            const msg = saved
              ? this.translateService.instant('labels.inputs.Enabled')
              : this.translateService.instant('labels.inputs.Disabled');
            this.alertBusinessDate(saved, msg);
          }
          this.alertService.alert({
            type: 'success',
            message: this.translateService.instant(
              saved ? 'labels.text.Configuration enabled' : 'labels.text.Configuration disabled',
              { name: configuration.displayName }
            )
          });
        },
        // The error is shown by the error handler; the switch goes back to the saved state.
        error: () => restore()
      });
  }

  /**
   * The value of a configuration used to sort the table.
   * @param configuration The configuration.
   */
  sortValue(configuration: ConfigurationRow): string | number {
    switch (configuration.valueKind) {
      case 'string':
        return String(configuration.stringValue).toLowerCase();
      case 'date':
        return dateValueText(configuration.dateValue);
      default:
        return configuration.value ?? -1;
    }
  }

  /**
   * Tells the application when a refresh shows that the business date was enabled or disabled elsewhere,
   * so the Business Date tab and the date the application uses match the table.
   * @param shown The configurations shown before the refresh, by ID.
   */
  private syncBusinessDate(shown: ReadonlyMap<number, ConfigurationRow>): void {
    const configuration = this.configurations()?.find(({ name }) => name === SettingsService.businessDateConfigName);
    const previous = configuration && shown.get(configuration.id);
    if (!previous || previous.enabled === configuration.enabled) {
      return;
    }
    this.alertBusinessDate(
      configuration.enabled,
      this.translateService.instant(
        configuration.enabled ? 'labels.text.Configuration enabled' : 'labels.text.Configuration disabled',
        { name: configuration.displayName }
      )
    );
  }

  /**
   * Tells the application whether the business date is enabled.
   * @param enabled Whether it is enabled.
   * @param message The message shown to the user.
   */
  private alertBusinessDate(enabled: boolean, message: string): void {
    // Do not change Type, It is linked to other stuffs
    this.alertService.alert({ type: SettingsService.businessDateType + ' Set Config', message, enabled });
  }

  private setUpdating(id: number, isUpdating: boolean): void {
    const next = new Set(this.updating());
    if (isUpdating) {
      next.add(id);
    } else {
      next.delete(id);
    }
    this.updating.set(next);
  }

  /**
   * Selects All again when the selected chip of a filter is clicked, which clears the filter.
   * @param control The filter.
   */
  private selectAllWhenCleared(control: FormControl<ConfigurationStatusFilter | ConfigurationCategoryFilter>): void {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue('ALL');
      }
    });
  }

  private patch(id: number, changes: Partial<GlobalConfiguration>): void {
    this.changedWhileLoading.add(id);
    this.configurations.update((configurations) =>
      (configurations ?? []).map((configuration) =>
        configuration.id === id ? toConfigurationRow({ ...configuration, ...changes }) : configuration
      )
    );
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
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showConfigurationsPage) {
      setTimeout(() => {
        this.showPopover(this.templateFilter, this.filter.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showConfigurationsList) {
      setTimeout(() => {
        this.showPopover(this.templateConfigurationsTable, this.configurationsTable.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Scheduler Jobs System Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showConfigurationsPage = false;
    this.configurationWizardService.showConfigurationsList = false;
    this.configurationWizardService.showSchedulerJobs = true;
    this.router.navigate(['/system']);
  }

  /**
   * Previous Step (Global Configurations System Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showConfigurationsPage = false;
    this.configurationWizardService.showConfigurationsList = false;
    this.configurationWizardService.showConfigurations = true;
    this.router.navigate(['/system']);
  }
}
