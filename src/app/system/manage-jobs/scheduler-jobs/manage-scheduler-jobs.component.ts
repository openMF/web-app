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
  DestroyRef,
  ElementRef,
  OnInit,
  TemplateRef,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { SelectionModel } from '@angular/cdk/collections';
import { MatDialog } from '@angular/material/dialog';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { Subscription } from 'rxjs';
import { debounceTime, finalize } from 'rxjs/operators';

/** Custom Services */
import { SystemService } from '../../system.service';
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';

/** Custom Dialog Component */
import { NextStepDialogComponent } from '../../../configuration-wizard/next-step-dialog/next-step-dialog.component';
import { CustomParametersPopoverComponent } from './custom-parameters-popover/custom-parameters-popover.component';
import { ErrorLogPopoverComponent } from './error-log-popover/error-log-popover.component';
import { RunSelectedJobsPopoverComponent } from './run-selected-jobs-popover/run-selected-jobs-popover.component';

/** Custom Models and Helpers */
import { SchedulerJob } from './models/scheduler-job.model';
import {
  JOB_RUN_STATE_LABELS,
  JOB_STATUS_FILTER_LABELS,
  JOB_STATUS_FILTERS,
  JobErrorSummary,
  JobRunState,
  JobStatusFilter,
  compareJobsForDisplay,
  countJobsByStatus,
  jobRunState,
  jobSortValue,
  lastRunDuration,
  matchesSearch,
  matchesStatusFilter,
  summarizeJobError
} from './scheduler-job-presentation';
import { DatetimeFormatPipe } from '../../../pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * Manage scheduler jobs component.
 *
 * Shows the scheduler's status, a summary of the jobs by state that doubles as a quick filter, the jobs table and a
 * panel with the details and last run of the selected job.
 */
@Component({
  selector: 'mifosx-manage-scheduler-jobs',
  templateUrl: './manage-scheduler-jobs.component.html',
  styleUrls: ['./manage-scheduler-jobs.component.scss'],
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
    MatPaginator,
    DatetimeFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageSchedulerJobsComponent implements OnInit, AfterViewInit {
  private systemService = inject(SystemService);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);

  /** Columns to be displayed in manage scheduler jobs table. */
  readonly displayedColumns: string[] = [
    'select',
    'displayName',
    'status',
    'lastRun',
    'nextRunTime'
  ];
  readonly statusFilters = JOB_STATUS_FILTERS;
  readonly statusFilterLabels = JOB_STATUS_FILTER_LABELS;
  readonly runStateLabels = JOB_RUN_STATE_LABELS;

  /** Data source for manage scheduler jobs table. */
  readonly dataSource = new MatTableDataSource<SchedulerJob>([]);
  /** Jobs chosen to run or to run with custom parameters. */
  readonly selection = new SelectionModel<SchedulerJob>(true, [], true, (a, b) => a.jobId === b.jobId);

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<JobStatusFilter>('ALL', { nonNullable: true });

  /** Every job Fineract returned, or `null` before the first load. */
  readonly jobs = signal<SchedulerJob[] | null>(null);
  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  /** Whether the scheduler runs jobs on their schedules, or `null` while unknown. */
  readonly schedulerActive = signal<boolean | null>(null);
  readonly schedulerStatusFailed = signal(false);
  /** True from sending a scheduler command until its status has been read again. */
  readonly schedulerUpdating = signal(false);
  /** The scheduler status read still pending, cancelled when a newer read or a command replaces it. */
  private schedulerStatusRead?: Subscription;
  /** Id of the job shown in the details panel. */
  readonly selectedJobId = signal<number | null>(null);
  /** Bumped when the selection or the filtered rows change, so the toolbar and header checkbox update. */
  private readonly selectionVersion = signal(0);

  readonly statusCounts = computed(() => countJobsByStatus(this.jobs() ?? []));
  readonly selectedJob = computed(() => this.jobs()?.find((job) => job.jobId === this.selectedJobId()) ?? null);
  readonly selectedJobError = computed<JobErrorSummary | null>(() => {
    const job = this.selectedJob();
    return job && jobRunState(job) === 'failed' ? summarizeJobError(job.lastRunHistory?.jobRunErrorMessage) : null;
  });
  readonly selectedCount = computed(() => {
    this.selectionVersion();
    return this.selection.selected.length;
  });
  readonly allVisibleSelected = computed(() => {
    this.selectionVersion();
    const selectable = this.selectableRows();
    return selectable.length > 0 && selectable.every((job) => this.selection.isSelected(job));
  });
  readonly someVisibleSelected = computed(() => {
    this.selectionVersion();
    return !this.allVisibleSelected() && this.selectableRows().some((job) => this.selection.isSelected(job));
  });

  /** Paginator for table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for manage scheduler jobs table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of scheduler status */
  @ViewChild('schedulerStatus', { static: true }) schedulerStatus: ElementRef<any>;
  /* Template for popover on scheduler status */
  @ViewChild('templateSchedulerStatus', { static: true }) templateSchedulerStatus: TemplateRef<any>;
  /* Reference of jobs table */
  @ViewChild('jobsTable', { static: true }) jobsTable: ElementRef<any>;
  /* Template for popover on jobs table */
  @ViewChild('templateJobsTable') templateJobsTable: TemplateRef<any>;

  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (job, column) => jobSortValue(job, column);
    this.dataSource.filterPredicate = (job) =>
      matchesStatusFilter(job, this.statusControl.value) &&
      matchesSearch(job, this.searchControl.value.trim().toLowerCase());

    this.searchControl.valueChanges
      .pipe(debounceTime(SEARCH_DEBOUNCE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());
    this.statusControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((status) => {
      // Clicking the selected chip deselects it, so an empty selection falls back to all jobs.
      if (!status) {
        this.statusControl.setValue('ALL');
        return;
      }
      this.applyFilters();
    });
    this.selection.changed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.selectionChanged());

    this.setJobs();
    this.getScheduler();
  }

  /** Loads the jobs, keeping the details panel on the same job when it is still listed. */
  setJobs() {
    this.loading.set(true);
    this.systemService
      .getJobs()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (jobData: SchedulerJob[]) => {
          const jobs = [...(jobData ?? [])].sort(compareJobsForDisplay);
          // Cleared only now, so the rows of a failed load stay hidden while a retry is pending.
          this.loadFailed.set(false);
          this.selection.clear();
          this.jobs.set(jobs);
          this.dataSource.data = jobs;
          this.applyFilters();
          if (!jobs.some((job) => job.jobId === this.selectedJobId())) this.selectedJobId.set(null);
        },
        error: () => {
          // The rows are hidden, so no job should stay selected to run.
          this.selection.clear();
          this.loadFailed.set(true);
        }
      });
  }

  /** Reads the scheduler's status, cancelling any read still pending so an older answer never replaces a newer one. */
  getScheduler(): void {
    this.schedulerStatusRead?.unsubscribe();
    this.schedulerStatusRead = this.systemService
      .getScheduler()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (schedulerData: { active: boolean }) => {
          this.schedulerActive.set(schedulerData?.active === true);
          this.schedulerStatusFailed.set(false);
          this.schedulerUpdating.set(false);
        },
        error: () => {
          this.schedulerActive.set(null);
          this.schedulerStatusFailed.set(true);
          this.schedulerUpdating.set(false);
        }
      });
  }

  suspendScheduler(): void {
    this.runSchedulerCommand('stop');
  }

  activateScheduler(): void {
    this.runSchedulerCommand('start');
  }

  /** Sends a scheduler command, keeping the action disabled until the status has been read again. */
  private runSchedulerCommand(command: 'start' | 'stop'): void {
    // A status read from before the command must not replace the one read after it.
    this.schedulerStatusRead?.unsubscribe();
    this.schedulerUpdating.set(true);
    this.systemService
      .runCommandOnScheduler(command)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.getScheduler(), error: () => this.getScheduler() });
  }

  refresh(): void {
    this.setJobs();
    // While a command is pending, its own status read follows it.
    if (!this.schedulerUpdating()) this.getScheduler();
  }

  /** Shows only the jobs under the given quick filter. */
  filterByStatus(filter: JobStatusFilter): void {
    this.statusControl.setValue(filter);
  }

  clearFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.statusControl.setValue('ALL', { emitEvent: false });
    this.applyFilters();
  }

  get hasFilters(): boolean {
    return this.statusControl.value !== 'ALL' || this.searchControl.value.trim() !== '';
  }

  private applyFilters(): void {
    // Any non-empty value makes the table run the predicate, which reads the controls directly.
    this.dataSource.filter = `${this.statusControl.value}|${this.searchControl.value.trim().toLowerCase()}`;
    this.paginator?.firstPage();
    this.selectionChanged();
  }

  private selectionChanged(): void {
    this.selectionVersion.update((version) => version + 1);
  }

  /** Visible jobs that can be selected: a running job cannot be started again. */
  private selectableRows(): SchedulerJob[] {
    return this.dataSource.filteredData.filter((job) => !job.currentlyRunning);
  }

  isAnyJobSelected(): boolean {
    return this.selectedCount() > 0;
  }

  /** Selects every visible job that can run, or clears them when they are all selected already. */
  masterToggle(): void {
    const rows = this.selectableRows();
    if (this.allVisibleSelected()) {
      this.selection.deselect(...rows);
    } else {
      this.selection.select(...rows);
    }
  }

  clearSelection(): void {
    this.selection.clear();
  }

  /** Opens the job in the details panel, or closes the panel when it is already open on it. */
  toggleDetails(job: SchedulerJob): void {
    this.selectedJobId.set(this.selectedJobId() === job.jobId ? null : job.jobId);
  }

  closeDetails(): void {
    this.selectedJobId.set(null);
  }

  runState(job: SchedulerJob): JobRunState {
    return jobRunState(job);
  }

  duration(job: SchedulerJob): string | null {
    return lastRunDuration(job);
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
    if (this.configurationWizardService.showSchedulerJobsPage) {
      setTimeout(() => {
        this.showPopover(this.templateSchedulerStatus, this.schedulerStatus.nativeElement, 'bottom', true);
      });
    }
    if (this.configurationWizardService.showSchedulerJobsList) {
      setTimeout(() => {
        this.showPopover(this.templateJobsTable, this.jobsTable.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Opens Dialog for next step.
   */
  nextStep() {
    this.configurationWizardService.showSchedulerJobsPage = false;
    this.configurationWizardService.showSchedulerJobsList = false;
    this.openNextStepDialog();
  }

  /**
   * Previous Step (Scheduler Jobs) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showSchedulerJobsPage = false;
    this.configurationWizardService.showSchedulerJobsList = false;
    this.configurationWizardService.showSchedulerJobs = true;
    this.router.navigate(['/system']);
  }

  /**
   * Next Step (Accounting) Dialog Configuration Wizard.
   */
  openNextStepDialog() {
    const nextStepDialogRef = this.dialog.open(NextStepDialogComponent, {
      data: {
        nextStepName: 'Setup Accounting',
        previousStepName: 'System',
        stepPercentage: 60
      }
    });
    nextStepDialogRef.afterClosed().subscribe((response: { nextStep: boolean }) => {
      if (response.nextStep) {
        this.configurationWizardService.showSchedulerJobsPage = false;
        this.configurationWizardService.showSchedulerJobsList = false;
        this.configurationWizardService.showChartofAccounts = true;
        this.router.navigate(['/accounting']);
      } else {
        this.configurationWizardService.showSchedulerJobsPage = false;
        this.configurationWizardService.showSchedulerJobsList = false;
        this.router.navigate(['/home']);
      }
    });
  }

  /**
   * Open Custom Parameters Dialog
   */
  openCustomParametersDialog() {
    this.dialog.open(CustomParametersPopoverComponent, {
      data: {
        selectedJobs: this.selection
      }
    });
  }

  showErrorLog(job: SchedulerJob): void {
    if (job.lastRunHistory) {
      this.dialog.open(ErrorLogPopoverComponent, {
        data: {
          job: job
        }
      });
    }
  }

  /**
   * Open Run Selected Jobs Confirmation Dialog
   */
  openRunSelectedJobsDialog() {
    const dialog = this.dialog.open(RunSelectedJobsPopoverComponent, {
      data: {
        selectedJobs: this.selection
      }
    });

    dialog.componentInstance.confirmedJobs.subscribe((result) => {
      if (result) {
        const confirmedJobIds = result.map((job) => job.jobId);

        this.selection.selected.forEach((job) => {
          if (!confirmedJobIds.includes(job.jobId)) {
            this.selection.deselect(job);
          }
        });

        dialog.close();
      }
    });
  }
}
