/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSelectTrigger } from '@angular/material/select';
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
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { EMPTY, Subject } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { SettingsService } from 'app/settings/settings.service';
import { OrganizationService } from '../organization.service';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  Cashier,
  OutsidePeriod,
  PERIOD_LABELS,
  STATUS_LABELS,
  StatusFilter,
  Teller,
  TellerStatus,
  dayNumber,
  isoDate,
  matchesSearch,
  outsidePeriodOf,
  statusOf
} from './teller-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A teller with what the table shows and filters by, in the language of the page. */
interface TellerRow {
  teller: Teller;
  status: TellerStatus;
  statusLabel: string;
  startDate: string;
  endDate: string;
  outsidePeriod: OutsidePeriod | null;
  searchText: string;
}

/**
 * Tellers component.
 *
 * Shows the tellers with a search, filters for their branch and status, and a panel with the details
 * and the cashiers of the selected teller.
 */
@Component({
  selector: 'mifosx-tellers',
  templateUrl: './tellers.component.html',
  styleUrls: ['./tellers.component.scss'],
  providers: [DateFormatPipe],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
    MatProgressBar,
    MatSelectTrigger,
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
export class TellersComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService);
  private dateFormatPipe = inject(DateFormatPipe);

  /** Columns to be displayed in tellers table. */
  readonly displayedColumns: string[] = [
    'name',
    'officeName',
    'startDate',
    'endDate',
    'status',
    'actions'
  ];
  readonly statusLabels = STATUS_LABELS;
  readonly periodLabels = PERIOD_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<StatusFilter>('ALL', { nonNullable: true });
  /** Name of the branch to show the tellers of, or an empty text for all of them. */
  readonly branchControl = new FormControl('', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly status = toSignal(this.statusControl.valueChanges.pipe(map((status) => status ?? 'ALL')), {
    initialValue: 'ALL' as StatusFilter
  });
  private readonly branch = toSignal(this.branchControl.valueChanges, { initialValue: '' });

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Tellers data. */
  readonly tellers = signal<Teller[]>([]);

  private readonly rows = computed(() => {
    this.language();
    const today = dayNumber(this.settingsService.businessDate) ?? 0;
    return this.tellers().map((teller) => this.toRow(teller, today));
  });

  /** Branches that have tellers. */
  readonly branches = computed(() =>
    [...new Set(this.tellers().map((teller) => teller.officeName ?? ''))]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
  );

  /** Statuses to filter by. The ones that the teller form does not offer show only when a teller has them. */
  readonly statuses = computed<StatusFilter[]>(() => {
    const used = new Set(this.rows().map((row) => row.status));
    return [
      'ALL',
      'ACTIVE',
      'INACTIVE',
      ...([
          'PENDING',
          'CLOSED'
        ] as const).filter((status) => used.has(status))
    ];
  });

  /** Tellers that match the search and the branch. */
  private readonly searched = computed(() =>
    this.rows().filter(
      (row) =>
        (!this.branch() || row.teller.officeName === this.branch()) && matchesSearch(row.searchText, this.search())
    )
  );

  /** Tellers of each status, among those that match the other filters. */
  readonly statusCounts = computed(() => {
    const counts = new Map<StatusFilter, number>([
      [
        'ALL',
        this.searched().length
      ]
    ]);
    this.searched().forEach(({ status }) => counts.set(status, (counts.get(status) ?? 0) + 1));
    return counts;
  });

  /** ID of the teller shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  readonly selectedRow = computed(() => this.rows().find((row) => row.teller.id === this.selectedId()) ?? null);

  /** Cashiers of the selected teller. */
  readonly cashiers = signal<Cashier[]>([]);
  readonly cashiersLoading = signal(false);
  readonly cashiersFailed = signal(false);
  private readonly cashiersToLoad = new Subject<number | null>();

  /** Data source for tellers table. */
  readonly dataSource = new MatTableDataSource<TellerRow>([]);

  private readonly table = viewChild.required('table', { read: ElementRef<HTMLElement> });

  /** Paginator for tellers table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for tellers table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the tellers data from `resolve`, and loads the cashiers of a teller when it is selected.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { tellers?: Teller[] }) => {
      this.tellers.set(data.tellers ?? []);
    });

    // Clicking the selected chip clears the filter, which then selects All again.
    this.statusControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((status) => {
      if (status == null) {
        this.statusControl.setValue('ALL');
      }
    });

    this.cashiersToLoad
      .pipe(
        // Selecting another teller drops the previous request, so a late response cannot replace the cashiers.
        switchMap((tellerId) => {
          this.cashiers.set([]);
          this.cashiersFailed.set(false);
          this.cashiersLoading.set(tellerId !== null);
          if (tellerId === null) {
            return EMPTY;
          }
          return this.organizationService.getCashiers(String(tellerId)).pipe(
            catchError(() => {
              // The error handler shows the error. The panel offers to try again.
              this.cashiersLoading.set(false);
              this.cashiersFailed.set(true);
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((response: { cashiers?: Cashier[] } | null) => {
        this.cashiers.set(response?.cashiers ?? []);
        this.cashiersLoading.set(false);
      });

    effect(() => {
      this.dataSource.data = this.searched().filter((row) => this.status() === 'ALL' || row.status === this.status());
      this.dataSource.paginator?.firstPage();
    });
  }

  /**
   * Sets the paginator and sorter of the tellers table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: TellerRow, column: string): string | number => {
      switch (column) {
        case 'officeName':
          return (row.teller.officeName ?? '').toLowerCase();
        case 'startDate':
          return dayNumber(row.teller.startDate) ?? 0;
        case 'endDate':
          // A teller without an end date outlasts the others.
          return dayNumber(row.teller.endDate) ?? Number.MAX_SAFE_INTEGER;
        case 'status':
          return row.statusLabel.toLowerCase();
        default:
          return (row.teller.name ?? '').toLowerCase();
      }
    };
  }

  /**
   * Shows the details of a teller, or hides them when they are already shown.
   * @param id ID of the teller.
   */
  toggleDetails(id: number): void {
    this.selectedId.update((selectedId) => (selectedId === id ? null : id));
    this.loadCashiers();
  }

  /** Hides the details panel, and moves the keyboard focus from its Close button back to the row of the teller. */
  closeDetails(): void {
    const table: HTMLElement = this.table().nativeElement;
    // The row is not in the table when it is on another page, or when the filters hide it.
    (table.querySelector<HTMLElement>('.tellers-row-selected') ?? table).focus();
    this.selectedId.set(null);
    this.loadCashiers();
  }

  /** Loads the cashiers of the selected teller. */
  loadCashiers(): void {
    this.cashiersToLoad.next(this.selectedId());
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || !!this.branchControl.value || this.statusControl.value !== 'ALL';
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.branchControl.setValue('');
    this.statusControl.setValue('ALL');
  }

  private toRow(teller: Teller, today: number): TellerRow {
    const status = statusOf(teller);
    const statusLabel = this.translateService.instant(STATUS_LABELS[status]);
    const outsidePeriod = outsidePeriodOf(teller, today);
    const startDate = this.dateFormatPipe.transform(teller.startDate);
    const endDate = this.dateFormatPipe.transform(teller.endDate);
    return {
      teller,
      status,
      statusLabel,
      startDate,
      endDate,
      outsidePeriod,
      searchText: [
        teller.name,
        teller.description,
        teller.officeName,
        startDate,
        isoDate(teller.startDate),
        endDate,
        isoDate(teller.endDate),
        statusLabel,
        outsidePeriod ? this.translateService.instant(PERIOD_LABELS[outsidePeriod]) : ''
      ].join(' ')
    };
  }
}
