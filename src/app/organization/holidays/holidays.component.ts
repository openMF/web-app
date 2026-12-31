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
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { EMPTY, Subject, interval } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { OrganizationService } from '../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  Holiday,
  HolidayOffice,
  STATUS_LABELS,
  StatusFilter,
  TIMING_LABELS,
  TimingFilter,
  dayNumber,
  durationOf,
  isDeleted,
  isoDate,
  matchesSearch,
  movesToNextRepaymentDate,
  officeDepth,
  statusOf,
  timingOf,
  topOffice
} from './holiday-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** How often to check whether a new day has started. */
export const DAY_CHECK_MS = 60 * 1000;

/** A holiday with what the table shows and filters by, in the language of the page. */
interface HolidayRow {
  holiday: Holiday;
  timing: TimingFilter | null;
  status: StatusFilter | null;
  statusLabel: string;
  duration: number;
  /** First day of the holiday, for the calendar tile. */
  month: string;
  day: string;
  fromDate: string;
  toDate: string;
  nextRepaymentDate: boolean;
  rescheduledTo: string;
  searchText: string;
}

/**
 * Holidays component.
 *
 * Shows the holidays of an office with a search, filters for when they take place and for their status,
 * and a panel with the details of the selected holiday.
 */
@Component({
  selector: 'mifosx-holidays',
  templateUrl: './holidays.component.html',
  styleUrls: ['./holidays.component.scss'],
  providers: [DateFormatPipe],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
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
export class HolidaysComponent implements OnInit, AfterViewInit {
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private popoverService = inject(PopoverService);
  private dateFormatPipe = inject(DateFormatPipe);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in holidays table. */
  readonly displayedColumns: string[] = [
    'name',
    'fromDate',
    'toDate',
    'duration',
    'repaymentsRescheduledTo',
    'status',
    'actions'
  ];

  readonly timings: TimingFilter[] = [
    'ALL',
    'UPCOMING',
    'ONGOING',
    'COMPLETED'
  ];
  readonly timingLabels = TIMING_LABELS;
  readonly statuses: StatusFilter[] = [
    'ALL',
    'ACTIVE',
    'PENDING'
  ];
  readonly statusLabels = STATUS_LABELS;

  /** Office selector. */
  readonly officeControl = new FormControl<number | null>(null);

  /** Filters. They stay when the office changes. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly timingControl = new FormControl<TimingFilter>('ALL', { nonNullable: true });
  readonly statusControl = new FormControl<StatusFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly timing = this.filterValue(this.timingControl);
  private readonly status = this.filterValue(this.statusControl);

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Offices to choose from, each with its depth below the highest one. */
  readonly offices = signal<{ id: number; name: string; depth: number }[]>([]);

  /** Holidays of the selected office. */
  readonly holidays = signal<Holiday[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  private readonly officeToLoad = new Subject<number>();

  /** Day of the browser, which the business date follows when it is not enabled in Fineract. */
  private readonly browserDay = signal(dayNumber(new Date()));

  /** Day that the holidays are compared to. */
  private readonly today = computed(() => {
    this.browserDay();
    return dayNumber(this.settingsService.businessDate) ?? 0;
  });

  private readonly rows = computed(() => {
    this.language();
    const today = this.today();
    return this.holidays().map((holiday) => this.toRow(holiday, today));
  });

  /** ID of the holiday shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  readonly selectedRow = computed(() => this.rows().find((row) => row.holiday.id === this.selectedId()) ?? null);

  private readonly searched = computed(() => this.rows().filter((row) => matchesSearch(row.searchText, this.search())));

  /** Holidays of each timing and status, among those that match the other filters. */
  readonly timingCounts = computed(() =>
    this.countBy(
      this.searched().filter((row) => this.matchesStatus(row)),
      (row) => row.timing
    )
  );
  readonly statusCounts = computed(() =>
    this.countBy(
      this.searched().filter((row) => this.matchesTiming(row)),
      (row) => row.status
    )
  );

  /** Data source for holidays table. */
  readonly dataSource = new MatTableDataSource<HolidayRow>([]);

  /** Paginator for holidays table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for holidays table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create holiday button */
  @ViewChild('buttonCreateHoliday') buttonCreateHoliday: ElementRef<any>;
  /* Template for popover on create holiday button */
  @ViewChild('templateButtonCreateHoliday') templateButtonCreateHoliday: TemplateRef<any>;
  /* Reference of filter */
  @ViewChild('filterRef') filterRef: ElementRef<any>;
  /* Template to show popover on filter */
  @ViewChild('templateFilterRef') templateFilterRef: TemplateRef<any>;

  /**
   * Loads the holidays when the office changes, and opens with the highest office of the user.
   */
  constructor() {
    this.officeToLoad
      .pipe(
        // Changing the office again drops the previous request, so a late response cannot replace the holidays.
        switchMap((officeId) => {
          this.closeDetails();
          this.loading.set(true);
          this.failed.set(false);
          return this.organizationService.getHolidays(String(officeId)).pipe(
            catchError(() => {
              // The error handler shows the error. The page offers to try again.
              this.holidays.set([]);
              this.loading.set(false);
              this.failed.set(true);
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((holidays: Holiday[] | null) => {
        this.holidays.set((holidays ?? []).filter((holiday) => !isDeleted(holiday)));
        this.loading.set(false);
      });

    this.officeControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadHolidays());

    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { offices?: HolidayOffice[] }) => {
      const offices = data.offices ?? [];
      const top = topOffice(offices);
      const topDepth = top ? officeDepth(top) : 0;
      this.offices.set(offices.map((office) => ({ ...office, depth: officeDepth(office) - topDepth })));
      this.officeControl.setValue(top?.id ?? null);
    });

    interval(DAY_CHECK_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.browserDay.set(dayNumber(new Date())));

    effect(() => {
      this.dataSource.data = this.searched().filter((row) => this.matchesTiming(row) && this.matchesStatus(row));
      this.dataSource.paginator?.firstPage();
    });
  }

  /**
   * Sets the paginator and sorter of the holidays table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: HolidayRow, column: string): string | number => {
      switch (column) {
        case 'fromDate':
          return dayNumber(row.holiday.fromDate) ?? 0;
        case 'toDate':
          return dayNumber(row.holiday.toDate) ?? 0;
        case 'duration':
          return row.duration;
        case 'repaymentsRescheduledTo':
          return row.nextRepaymentDate
            ? Number.MAX_SAFE_INTEGER
            : (dayNumber(row.holiday.repaymentsRescheduledTo) ?? 0);
        case 'status':
          return row.statusLabel.toLowerCase();
        default:
          return (row.holiday.name ?? '').toLowerCase();
      }
    };
  }

  /** Loads the holidays of the selected office. */
  loadHolidays(): void {
    const officeId = this.officeControl.value;
    if (officeId !== null) {
      this.officeToLoad.next(officeId);
    }
  }

  /**
   * Shows the details of a holiday, or hides them when they are already shown.
   * @param id ID of the holiday.
   */
  toggleDetails(id: number): void {
    this.selectedId.update((selectedId) => (selectedId === id ? null : id));
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() || this.timingControl.value !== 'ALL' || this.statusControl.value !== 'ALL'
    );
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.timingControl.setValue('ALL');
    this.statusControl.setValue('ALL');
  }

  private matchesTiming(row: HolidayRow): boolean {
    return this.timing() === 'ALL' || row.timing === this.timing();
  }

  private matchesStatus(row: HolidayRow): boolean {
    return this.status() === 'ALL' || row.status === this.status();
  }

  private toRow(holiday: Holiday, today: number): HolidayRow {
    const status = statusOf(holiday);
    const statusLabel = status ? this.translateService.instant(STATUS_LABELS[status]) : (holiday.status?.value ?? '');
    const nextRepaymentDate = movesToNextRepaymentDate(holiday);
    const rescheduledTo = nextRepaymentDate
      ? this.translateService.instant('labels.inputs.Next Repayment Date')
      : this.dateFormatPipe.transform(holiday.repaymentsRescheduledTo);
    const fromDate = this.dateFormatPipe.transform(holiday.fromDate);
    const toDate = this.dateFormatPipe.transform(holiday.toDate);
    return {
      holiday,
      timing: timingOf(holiday, today),
      status,
      statusLabel,
      duration: durationOf(holiday),
      month: this.dateFormatPipe.transform(holiday.fromDate, 'MMM'),
      day: this.dateFormatPipe.transform(holiday.fromDate, 'dd'),
      fromDate,
      toDate,
      nextRepaymentDate,
      rescheduledTo,
      searchText: [
        holiday.name,
        holiday.description,
        fromDate,
        isoDate(holiday.fromDate),
        toDate,
        isoDate(holiday.toDate),
        rescheduledTo,
        nextRepaymentDate ? '' : isoDate(holiday.repaymentsRescheduledTo),
        statusLabel
      ].join(' ')
    };
  }

  private countBy<T extends string>(rows: HolidayRow[], key: (row: HolidayRow) => T | null) {
    const counts = new Map<T | 'ALL' | null, number>().set('ALL', rows.length);
    rows.map(key).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    return counts;
  }

  /**
   * Value of a chip filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   */
  private filterValue<T extends string>(control: FormControl<T | 'ALL'>) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue('ALL');
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? 'ALL')), { initialValue: 'ALL' as T | 'ALL' });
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
    if (this.configurationWizardService.showHolidayPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonCreateHoliday, this.buttonCreateHoliday.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showHolidayFilter) {
      setTimeout(() => {
        this.showPopover(this.templateFilterRef, this.filterRef.nativeElement, 'bottom', true);
      });
    }
  }

  /**
   * Next Step (Create Employee) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showHolidayPage = false;
    this.configurationWizardService.showHolidayFilter = false;
    this.configurationWizardService.showCreateEmployee = true;
    this.router.navigate(['/organization']);
  }

  /**
   * Previous Step (Manage Holidays) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showHolidayPage = false;
    this.configurationWizardService.showHolidayFilter = false;
    this.configurationWizardService.showCreateHoliday = true;
    this.router.navigate(['/organization']);
  }
}
