/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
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
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { EMPTY, Subject, defer, timer } from 'rxjs';
import { catchError, debounceTime, map, repeat, switchMap } from 'rxjs/operators';

/** Custom Services */
import { ProductsService } from '../products.service';
import { SettingsService } from 'app/settings/settings.service';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  FloatingRate,
  STATUS_LABELS,
  StatusFilter,
  TIMING_LABELS,
  dayNumber,
  matchesSearch,
  statusOf,
  timePeriods
} from './floating-rate-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

function millisecondsToMidnight(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/**
 * Floating Rates Component.
 *
 * Shows the floating rates with a search, a status filter, and a panel with the rate that applies today
 * and the other periods of the selected floating rate.
 */
@Component({
  selector: 'mifosx-floating-rates',
  templateUrl: './floating-rates.component.html',
  styleUrls: ['./floating-rates.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DateFormatPipe,
    DecimalPipe,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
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
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FloatingRatesComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private productsService = inject(ProductsService);
  private settingsService = inject(SettingsService);

  /** Columns to be displayed in floating rates table. */
  readonly displayedColumns: string[] = [
    'name',
    'isBaseLendingRate',
    'createdBy',
    'createdOn',
    'isActive',
    'actions'
  ];

  readonly statuses: StatusFilter[] = [
    'ALL',
    'ACTIVE',
    'INACTIVE'
  ];
  readonly statusLabels = STATUS_LABELS;
  readonly timingLabels = TIMING_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<StatusFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  // Clicking the selected chip clears the filter, which shows every status.
  private readonly status = toSignal(this.statusControl.valueChanges.pipe(map((status) => status ?? 'ALL')), {
    initialValue: 'ALL' as StatusFilter
  });

  readonly floatingRates = signal<FloatingRate[]>([]);

  private readonly searched = computed(() =>
    this.floatingRates().filter((rate) => matchesSearch(`${rate.name} ${rate.createdBy ?? ''}`, this.search()))
  );

  /** Floating rates of each status, among those that match the search. */
  readonly statusCounts = computed<Record<StatusFilter, number>>(() => {
    const active = this.searched().filter((rate) => rate.isActive).length;
    return { ALL: this.searched().length, ACTIVE: active, INACTIVE: this.searched().length - active };
  });

  /** Floating rates that match the search and the status filter. */
  private readonly filtered = computed(() =>
    this.searched().filter((rate) => this.status() === 'ALL' || statusOf(rate) === this.status())
  );

  /** ID of the floating rate shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  /** The selected floating rate, unless the filters hide it. */
  readonly selectedRate = computed(() => this.filtered().find((rate) => rate.id === this.selectedId()) ?? null);

  /** The selected floating rate with its periods, once they are loaded. */
  private readonly details = signal<FloatingRate | null>(null);
  readonly detailsFailed = signal(false);
  readonly detailsLoading = computed(() => !this.details() && !this.detailsFailed());
  /** Changes at midnight: without a configured business date, the business date is the day of this computer. */
  private readonly systemDay = signal(0);
  readonly periods = computed(() => {
    this.systemDay();
    return timePeriods(this.details()?.ratePeriods, dayNumber(this.settingsService.businessDate) ?? 0);
  });
  readonly currentPeriod = computed(() => this.periods().find((period) => period.timing === 'CURRENT') ?? null);
  private readonly rateToLoad = new Subject<number | null>();

  /** Data source for floating rates table. */
  readonly dataSource = new MatTableDataSource<FloatingRate>([]);

  /** Paginator for floating rates table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for floating rates table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { floatingrates?: FloatingRate[] }) => {
      this.floatingRates.set(data.floatingrates ?? []);
    });

    this.statusControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((status) => {
      if (status == null) {
        this.statusControl.setValue('ALL');
      }
    });

    this.rateToLoad
      .pipe(
        // Selecting another rate drops the previous request, so a late response cannot replace the periods.
        switchMap((id) => {
          this.details.set(null);
          this.detailsFailed.set(false);
          if (id === null) {
            return EMPTY;
          }
          return this.productsService.getFloatingRate(String(id)).pipe(
            catchError(() => {
              // The error handler shows the error. The panel offers to try again.
              this.detailsFailed.set(true);
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((rate: FloatingRate) => this.details.set(rate));

    defer(() => timer(millisecondsToMidnight()))
      .pipe(repeat(), takeUntilDestroyed())
      .subscribe(() => this.systemDay.update((day) => day + 1));

    effect(() => {
      this.dataSource.data = this.filtered();
      this.dataSource.paginator?.firstPage();
    });
  }

  /**
   * Sets the paginator and sorter of the floating rates table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (rate: FloatingRate, column: string): string | number => {
      switch (column) {
        case 'isBaseLendingRate':
          return Number(rate.isBaseLendingRate);
        case 'isActive':
          return Number(rate.isActive);
        case 'createdOn':
          return dayNumber(rate.createdOn) ?? 0;
        case 'createdBy':
          return (rate.createdBy ?? '').toLowerCase();
        default:
          return (rate.name ?? '').toLowerCase();
      }
    };
  }

  /**
   * Shows the details of a floating rate, or hides them when they are already shown.
   * @param id ID of the floating rate.
   */
  toggleDetails(id: number): void {
    if (this.selectedId() === id) {
      this.closeDetails();
      return;
    }
    this.selectedId.set(id);
    this.loadDetails();
  }

  /** Loads the periods of the selected floating rate. */
  loadDetails(): void {
    this.rateToLoad.next(this.selectedId());
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
    this.rateToLoad.next(null);
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || this.statusControl.value !== 'ALL';
  }

  /** Clears the search and the status filter. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.statusControl.setValue('ALL');
  }
}
