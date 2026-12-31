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
  Signal,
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
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { debounceTime, filter, finalize, map } from 'rxjs/operators';

/* Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { SystemService } from '../system.service';
import { AlertService } from '../../core/alert/alert.service';

/** Custom Dialog Component */
import { CompletionDialogComponent } from '../../configuration-wizard/completion-dialog/completion-dialog.component';
import { UploadReportFileDialogComponent } from './upload-report-file-dialog/upload-report-file-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Custom Models and Helpers */
import {
  ALL,
  REPORT_ORIGIN_FILTERS,
  REPORT_ORIGIN_FILTER_LABELS,
  Report,
  ReportOriginFilter,
  UNCATEGORIZED,
  byFrequency,
  descriptionSummary,
  matchesCategory,
  matchesOrigin,
  matchesSearch,
  matchesType,
  reportCategoryIcon,
  reportCategoryKey,
  reportTypeIcon
} from './manage-reports-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A report with the fields the page shows. */
export interface ReportRow extends Report {
  /** Category the report is listed under, or `UNCATEGORIZED`. */
  category: string;
  /** First paragraph of the description, on one line. */
  summary: string;
}

/**
 * Adds the fields the page shows to a report.
 * @param report The report.
 */
export function toReportRow(report: Report): ReportRow {
  return {
    ...report,
    category: reportCategoryKey(report.reportCategory),
    summary: descriptionSummary(report.description)
  };
}

/**
 * Manage Reports Component.
 *
 * Shows the reports grouped by category, with a search, type and core/custom filters
 * and a panel with the details of the selected report.
 */
@Component({
  selector: 'mifosx-manage-reports',
  templateUrl: './manage-reports.component.html',
  styleUrls: ['./manage-reports.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatPrefix,
    MatProgressBar,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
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
export class ManageReportsComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private dialog = inject(MatDialog);
  private systemService = inject(SystemService);
  private alertService = inject(AlertService);
  private translateService = inject(TranslateService);

  /** Columns to be displayed in reports table. */
  readonly displayedColumns: string[] = [
    'reportName',
    'reportType',
    'reportCategory',
    'coreReport',
    'userReport',
    'actions'
  ];

  readonly ALL = ALL;
  readonly UNCATEGORIZED = UNCATEGORIZED;
  readonly originFilters = REPORT_ORIGIN_FILTERS;
  readonly originFilterLabels = REPORT_ORIGIN_FILTER_LABELS;
  readonly categoryIcon = reportCategoryIcon;
  readonly typeIcon = reportTypeIcon;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly categoryControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly typeControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly originControl = new FormControl<ReportOriginFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly category = this.chipSelection(this.categoryControl);
  private readonly type = this.chipSelection(this.typeControl);
  private readonly origin = this.chipSelection(this.originControl);

  /** Active language, so labels used in filtering follow a language switch. */
  private readonly language = toSignal(this.translateService.onLangChange.pipe(map((event) => event.lang)), {
    initialValue: this.translateService.currentLang
  });

  /** Reports, or null before they are loaded. */
  readonly reports = signal<ReportRow[] | null>(null);
  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  /** ID of the report shown in the details panel. */
  readonly selectedId = signal<number | null>(null);

  readonly selectedReport = computed(() => this.reports()?.find((report) => report.id === this.selectedId()) ?? null);

  /** Counts for the summary. */
  readonly totalCount = computed(() => (this.reports() ?? []).length);
  readonly coreCount = computed(() => (this.reports() ?? []).filter((report) => report.coreReport).length);
  readonly customCount = computed(() => this.totalCount() - this.coreCount());

  /** Categories, most reports first, with "Other" and uncategorized reports last. */
  readonly categories = computed(() =>
    byFrequency(
      (this.reports() ?? []).map((report) => report.category),
      [
        'Other',
        UNCATEGORIZED
      ]
    )
  );

  /** Report types, most reports first. */
  readonly types = computed(() =>
    byFrequency((this.reports() ?? []).map((report) => report.reportType).filter((type): type is string => !!type))
  );

  /** Reports that match the search, for the counts. */
  private readonly searched = computed(() => {
    this.language();
    return (this.reports() ?? []).filter((report) =>
      matchesSearch(report, this.search(), [
        this.categoryLabel(report.category),
        this.typeLabel(report.reportType)
      ])
    );
  });

  /** Reports in each category, among those that match the search, type and origin. */
  readonly categoryCounts = computed(() => {
    const counts: Record<string, number> = { [ALL]: 0 };
    this.categories().forEach((category) => (counts[category] = 0));
    this.searched()
      .filter((report) => matchesType(report, this.type()) && matchesOrigin(report, this.origin()))
      .forEach((report) => {
        counts[ALL]++;
        counts[report.category]++;
      });
    return counts;
  });

  /** Reports of each type, among those that match the search, category and origin. */
  readonly typeCounts = computed(() => {
    const counts: Record<string, number> = { [ALL]: 0 };
    this.types().forEach((type) => (counts[type] = 0));
    this.searched()
      .filter((report) => matchesCategory(report, this.category()) && matchesOrigin(report, this.origin()))
      .forEach((report) => {
        counts[ALL]++;
        if (report.reportType) {
          counts[report.reportType]++;
        }
      });
    return counts;
  });

  /** Core and custom reports, among those that match the search, category and type. */
  readonly originCounts = computed(() => {
    const matching = this.searched().filter(
      (report) => matchesCategory(report, this.category()) && matchesType(report, this.type())
    );
    return {
      ALL: matching.length,
      CORE: matching.filter((report) => report.coreReport).length,
      CUSTOM: matching.filter((report) => !report.coreReport).length
    } as Record<ReportOriginFilter, number>;
  });

  /** Reports shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter(
      (report) =>
        matchesCategory(report, this.category()) &&
        matchesType(report, this.type()) &&
        matchesOrigin(report, this.origin())
    )
  );

  /** Data source for reports table. */
  readonly dataSource = new MatTableDataSource<ReportRow>([]);

  /** Paginator for reports table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for reports table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of Create Report Button */
  @ViewChild('buttonCreateReport') buttonCreateReport: ElementRef<any>;
  /* Template for popover on Create Report Button */
  @ViewChild('templateButtonCreateReport') templateButtonCreateReport: TemplateRef<any>;

  constructor() {
    effect(() => {
      this.dataSource.data = this.filtered();
    });
  }

  /**
   * Shows the reports from `resolve`.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (report: ReportRow, column: string) => {
      switch (column) {
        case 'reportName':
          return (report.reportName ?? '').toLowerCase();
        case 'reportType':
          return this.typeLabel(report.reportType).toLowerCase();
        case 'reportCategory':
          return this.categoryLabel(report.category).toLowerCase();
        case 'coreReport':
          return report.coreReport ? 1 : 0;
        case 'userReport':
          return report.useReport ? 1 : 0;
        default:
          return (report as any)[column];
      }
    };
    this.route.data.subscribe((data: { reports: Report[] }) => {
      this.reports.set((data.reports ?? []).map(toReportRow));
    });
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() ||
      this.categoryControl.value !== ALL ||
      this.typeControl.value !== ALL ||
      this.originControl.value !== 'ALL'
    );
  }

  /**
   * Loads the reports again.
   */
  refresh(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.systemService
      .getReports()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (reports: Report[]) => this.reports.set((reports ?? []).map(toReportRow)),
        error: () => this.loadFailed.set(true)
      });
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.categoryControl.setValue(ALL);
    this.typeControl.setValue(ALL);
    this.originControl.setValue('ALL');
  }

  /**
   * Shows the details of a report, or hides them when they are already shown.
   * @param report The report.
   */
  toggleDetails(report: ReportRow): void {
    this.selectedId.set(this.selectedId() === report.id ? null : report.id);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
  }

  /**
   * Readable name of a category. Categories are free text, so one without a
   * translation is shown as it is.
   * @param category The category, as `reportCategoryKey` returns it.
   */
  categoryLabel(category: string): string {
    if (category === UNCATEGORIZED) {
      return this.translateService.instant('labels.catalogs.Uncategorized');
    }
    return this.translateOrKeep('labels.catalogs.', category);
  }

  /**
   * Readable name of a report type or sub type.
   * @param type The type, such as "Table".
   */
  typeLabel(type: string | null | undefined): string {
    return type ? this.translateOrKeep('labels.text.', type) : '';
  }

  /**
   * Installs an Eclipse BIRT report design on the server.
   *
   * Only the success case is announced here. Every failure the server returns already reaches the
   * user through the global error interceptor, with the server's own message, so reporting it again
   * would show the same problem twice.
   */
  uploadReportDesign(): void {
    const dialogRef = this.dialog.open(UploadReportFileDialogComponent, { width: '33rem' });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (!response?.file) {
        return;
      }
      this.systemService.uploadBirtReportFile(response.file).subscribe((result: any) => {
        this.alertService.alert({
          type: 'Report Design Uploaded',
          message: this.translateService.instant(
            result?.overwritten ? 'labels.text.Report design replaced' : 'labels.text.Report design uploaded',
            { fileName: result?.fileName ?? response.file.name }
          )
        });
      });
    });
  }

  /**
   * Value of a chip filter as a signal. Clicking the selected chip deselects it, so an
   * empty selection goes back to "All" and the "All" chip is selected again.
   * @param control The control of the chip listbox.
   */
  private chipSelection<T extends string>(control: FormControl<T>): Signal<T> {
    control.valueChanges
      .pipe(
        filter((value) => !value),
        takeUntilDestroyed()
      )
      .subscribe(() => control.setValue(ALL as T));
    return toSignal(control.valueChanges.pipe(map((value) => value || (ALL as T))), { initialValue: control.value });
  }

  /**
   * Translates `prefix + value`, or returns the value when there is no translation.
   * @param prefix Translation key prefix.
   * @param value The value.
   */
  private translateOrKeep(prefix: string, value: string): string {
    const key = prefix + value;
    const translated = this.translateService.instant(key);
    return translated && translated !== key ? translated : value;
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showManageReports) {
      setTimeout(() => {
        this.showPopover(this.templateButtonCreateReport, this.buttonCreateReport.nativeElement, 'bottom', true);
      });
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
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * Next Step (Home) Configuration Wizard Tour Complete.
   */
  nextStep() {
    this.configurationWizardService.showManageReports = false;
    this.openNextStepDialog();
  }

  /**
   * Previous Step (Manage Reports System Page) Configuration Wizard.
   */
  previousStep() {
    this.router.navigate(['/system']);
  }

  /**
   * Completed Configuration Wizard Tour Dialog.
   */
  openNextStepDialog() {
    const completionDialogRef = this.dialog.open(CompletionDialogComponent);
    completionDialogRef.afterClosed().subscribe(() => {
      this.router.navigate(['/home']);
    });
  }
}
