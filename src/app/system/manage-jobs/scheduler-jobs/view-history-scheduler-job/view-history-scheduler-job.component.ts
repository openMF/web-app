/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatPaginator } from '@angular/material/paginator';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatDialog } from '@angular/material/dialog';
import { ErrorDialogComponent } from 'app/shared/error-dialog/error-dialog.component';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTooltip } from '@angular/material/tooltip';
import { MatIconButton, MatButton } from '@angular/material/button';
import { DatetimeFormatPipe } from '../../../../pipes/datetime-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** rxjs Imports */
import { EMPTY, Observable, Subject, merge, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap, tap } from 'rxjs/operators';

/** Custom Services */
import { SystemService } from 'app/system/system.service';

/** Names that Fineract uses to sort the runs, by table column. */
const SORT_COLUMNS: Record<string, string> = {
  version: 'version',
  run_start_time: 'start_time',
  run_end_time: 'end_time',
  status: 'status',
  run_type: 'trigger_type',
  error_log: 'error_log'
};

/** Number of runs read around the place where a version should be. */
const SEARCH_WINDOW = 100;

@Component({
  selector: 'mifosx-view-history-scheduler-job',
  templateUrl: './view-history-scheduler-job.component.html',
  styleUrls: ['./view-history-scheduler-job.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    FaIconComponent,
    MatTooltip,
    MatIconButton,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DatetimeFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewHistorySchedulerJobComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private systemService = inject(SystemService);
  private destroyRef = inject(DestroyRef);

  /** Runs shown in the table. */
  runs = signal<any[]>([]);
  /** Number of runs the paginator counts. */
  totalRuns = signal(0);
  /** Version of the newest run. */
  private newestVersion = 0;
  /** Version to search for, or empty to show all runs. */
  private versionFilter = '';
  private filterChange = new Subject<string>();

  /** Columns to be displayed in Scheduler Job History. */
  displayedColumns: string[] = [
    'version',
    'run_start_time',
    'run_end_time',
    'status',
    'run_type',
    'error_log'
  ];

  /** Paginator for Scheduler Job History table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for Scheduler Job History table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the newest runs of the scheduler job from `resolve`.
   */
  constructor() {
    this.route.data.subscribe((data: { jobsSchedulerHistory: any }) => {
      this.setRuns(data.jobsSchedulerHistory);
      this.newestVersion = Number(this.runs()[0]?.version ?? 0);
    });
  }

  /**
   * Loads the runs again when the page, the sorting or the filter changes.
   */
  ngOnInit() {
    const filterChange$ = this.filterChange.pipe(
      debounceTime(500),
      distinctUntilChanged(),
      tap((version) => (this.versionFilter = version))
    );
    merge(
      this.paginator.page,
      merge(this.sort.sortChange, filterChange$).pipe(tap(() => (this.paginator.pageIndex = 0)))
    )
      .pipe(
        switchMap(() => this.loadRuns().pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((history) => this.setRuns(history));
  }

  /**
   * Shows only the run with a version.
   * @param {string} filterValue Version to search for.
   */
  applyFilter(filterValue: string) {
    this.filterChange.next(filterValue.trim());
  }

  private setRuns(history: any) {
    this.runs.set(history?.pageItems ?? []);
    this.totalRuns.set(history?.totalFilteredRecords ?? 0);
  }

  private loadRuns(): Observable<any> {
    if (this.versionFilter) {
      return this.findRun(Number(this.versionFilter));
    }
    const { active, direction } = this.sort;
    return this.systemService.getHistoryScheduler(
      this.jobId,
      direction ? SORT_COLUMNS[active] : undefined,
      direction ? direction.toUpperCase() : undefined,
      this.paginator.pageIndex * this.paginator.pageSize,
      this.paginator.pageSize
    );
  }

  /**
   * Finds the run with a version. Fineract can not filter the runs, but it counts the versions of a job up by
   * one. So the version tells where the run is, and only the runs around that place are read.
   * @param {number} version Version to search for.
   */
  private findRun(version: number): Observable<any> {
    const offset = Math.max(0, this.newestVersion - version - SEARCH_WINDOW / 2);
    const history$ = Number.isInteger(version)
      ? this.systemService.getHistoryScheduler(this.jobId, 'version', 'DESC', offset, SEARCH_WINDOW)
      : of({ pageItems: [] });
    return history$.pipe(
      map((history: any) => {
        const pageItems = history.pageItems.filter((run: any) => Number(run.version) === version);
        return { pageItems, totalFilteredRecords: pageItems.length };
      })
    );
  }

  private get jobId(): string {
    return this.route.snapshot.paramMap.get('id');
  }

  /**
   * Open Error Dialog.
   * @param version version Id.
   */
  openError(version: any) {
    this.dialog.open(ErrorDialogComponent, {
      width: '400px',
      data: this.runs().find((run: any) => run.version === version).jobRunErrorLog
    });
  }
}
