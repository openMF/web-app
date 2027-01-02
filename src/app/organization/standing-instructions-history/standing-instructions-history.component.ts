/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute } from '@angular/router';
import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { EMPTY, Observable, Subject, from } from 'rxjs';
import { catchError, debounceTime, map, mergeMap, switchMap, toArray } from 'rxjs/operators';

/** Custom Services */
import { OrganizationService } from '../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { InstructionPanelComponent } from './instruction-panel/instruction-panel.component';
import { RunStripComponent } from './run-strip/run-strip.component';
import {
  DayWindow,
  HealthFilter,
  InstructionHistory,
  RunPage,
  RunRecord,
  dateOfDay,
  dayNumber,
  daysPerBar,
  groupByInstruction,
  matchesSearch,
  toTicks
} from './run-history';

/** How long to wait after typing before the filters are applied. */
export const FILTER_DEBOUNCE_MS = 300;
/** Runs asked for first. Fineract may send fewer: newer versions send at most 100 at a time. */
export const FIRST_RUNS = 1000;
/** Most runs loaded for a period, so a large bank does not download its whole history. */
export const MAX_RUNS = 5000;
/** Pages of runs loaded at the same time, after the first one. */
const PARALLEL_PAGES = 4;
/** Where the details panel moves below the list, as in the stylesheet. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1100px)';

/** Length of the period in days, or `CUSTOM` for two chosen dates. */
type Period = 30 | 90 | 365 | 'CUSTOM';

interface TemplateOption {
  id: number;
  /** Such as `accountType.savings`, which also names its label. */
  code: string;
}

interface InstructionsTemplate {
  transferTypeOptions?: TemplateOption[];
  fromAccountTypeOptions?: TemplateOption[];
}

/** The runs loaded, with the period they were loaded for. */
interface LoadedRuns {
  window: DayWindow;
  records: RunRecord[];
  /** Runs that Fineract has for the period but did not send. */
  missing: number;
}

/**
 * Standing Instructions History Component.
 *
 * Shows how the runs of each standing instruction ended, day by day. Those that fail now come first,
 * and a panel tells why the selected one fails and what to do about it.
 */
@Component({
  selector: 'mifosx-standing-instructions-history',
  templateUrl: './standing-instructions-history.component.html',
  styleUrls: ['./standing-instructions-history.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DateFormatPipe,
    FaIconComponent,
    FormatNumberPipe,
    InstructionPanelComponent,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatPaginator,
    MatPrefix,
    MatProgressBar,
    RunStripComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StandingInstructionsHistoryComponent implements OnInit {
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private breakpointObserver = inject(BreakpointObserver);
  private injector = inject(Injector);

  readonly dateOfDay = dateOfDay;
  readonly periods: Period[] = [
    30,
    90,
    365,
    'CUSTOM'
  ];
  readonly healthFilters: HealthFilter[] = [
    'ALL',
    'FAILING',
    'RECOVERED',
    'WORKING'
  ];
  readonly healthIcons: Record<HealthFilter, IconProp> = {
    ALL: 'exchange-alt',
    FAILING: 'exclamation-circle',
    RECOVERED: 'undo',
    WORKING: 'check'
  };
  readonly optionLabels = 'labels.selections.standingInstructions.';
  readonly pageSizeOptions = [
    10,
    25,
    50,
    100
  ];

  /** Minimum Date allowed. */
  readonly minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  readonly maxDate = dateOfDay(this.latestDay());

  readonly template = signal<InstructionsTemplate>({});

  /** Filters applied to the runs loaded. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(FILTER_DEBOUNCE_MS)), {
    initialValue: ''
  });
  readonly healthFilter = signal<HealthFilter>('ALL');

  /** Filters sent to Fineract. */
  readonly periodControl = new FormControl<Period>(90, { nonNullable: true });
  readonly rangeForm = new FormGroup({
    fromDate: new FormControl<Date | null>(null, Validators.required),
    toDate: new FormControl<Date | null>(null, Validators.required)
  });
  readonly requestForm = new FormGroup({
    clientId: new FormControl('', { nonNullable: true }),
    transferType: new FormControl<number | ''>('', { nonNullable: true }),
    fromAccountType: new FormControl<number | ''>('', { nonNullable: true }),
    // Fineract only reads the account ID together with an account type.
    fromAccountId: new FormControl({ value: '', disabled: true }, { nonNullable: true })
  });
  readonly showMoreFilters = signal(false);

  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  readonly loaded = signal<LoadedRuns | null>(null);
  private readonly reload = new Subject<void>();
  /** Period asked for last, which may still be loading. */
  private lastWindow: DayWindow | null = null;

  private readonly histories = computed(() => groupByInstruction(this.loaded()?.records ?? []));
  private readonly searched = computed(() =>
    this.histories().filter((history) => matchesSearch(history, this.search().trim()))
  );
  /** Standing instructions of each state, among those that match the search. */
  readonly healthCounts = computed(() => {
    const counts: Record<HealthFilter, number> = { ALL: 0, FAILING: 0, RECOVERED: 0, WORKING: 0 };
    this.searched().forEach((history) => {
      counts.ALL += 1;
      counts[history.health] += 1;
    });
    return counts;
  });
  readonly runCounts = computed(() => {
    const failed = this.searched().reduce((total, history) => total + history.failedCount, 0);
    const total = this.searched().reduce((sum, history) => sum + history.runs.length, 0);
    const partial = this.searched().reduce((sum, history) => sum + history.partialCount, 0);
    return { total, failed, partial, succeeded: total - failed - partial };
  });
  readonly filtered = computed(() =>
    this.searched().filter((history) => this.healthFilter() === 'ALL' || history.health === this.healthFilter())
  );

  readonly pageSize = signal(25);
  private readonly requestedPage = signal(0);
  /** Page shown. Filters can leave fewer pages than the one asked for. */
  readonly pageIndex = computed(() =>
    Math.min(this.requestedPage(), Math.max(0, Math.ceil(this.filtered().length / this.pageSize()) - 1))
  );
  readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  readonly ticks = computed(() => (this.loaded() ? toTicks(this.loaded().window) : []));
  readonly barDays = computed(() => (this.loaded() ? daysPerBar(this.loaded().window) : 1));

  private readonly selectedId = signal<number | null>(null);
  /** The selected standing instruction, unless the filters hide it. */
  readonly selected = computed(() => this.filtered().find((history) => history.id === this.selectedId()) ?? null);
  private readonly detailPanel = viewChild(InstructionPanelComponent, { read: ElementRef });

  /**
   * Retrieves the instructions template from `resolve`, and loads the runs again when a filter changes.
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed())
      .subscribe((data: { standingInstructionsTemplate?: InstructionsTemplate }) => {
        this.template.set(data.standingInstructionsTemplate ?? {});
      });

    this.reload
      .pipe(
        // A newer request drops the previous one, so a late answer cannot replace the runs shown.
        switchMap(() => {
          const window = this.requestedWindow();
          if (!window) {
            this.loading.set(false);
            return EMPTY;
          }
          this.lastWindow = window;
          this.loading.set(true);
          this.loadFailed.set(false);
          return this.fetchRuns(window).pipe(
            catchError(() => {
              // The error handler shows the error. The page offers to try again.
              this.loading.set(false);
              this.loadFailed.set(true);
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((loaded) => {
        this.loading.set(false);
        this.loaded.set(loaded);
        this.requestedPage.set(0);
      });

    this.requestForm.controls.fromAccountType.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      const accountId = this.requestForm.controls.fromAccountId;
      if (type) {
        accountId.enable({ emitEvent: false });
      } else {
        accountId.reset('', { emitEvent: false });
        accountId.disable({ emitEvent: false });
      }
    });
    this.periodControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((period) => this.changePeriod(period));
    this.rangeForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.reload.next());
    this.requestForm.valueChanges
      .pipe(debounceTime(FILTER_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe(() => this.reload.next());
  }

  ngOnInit() {
    this.reload.next();
  }

  retry(): void {
    this.reload.next();
  }

  filterByHealth(health: HealthFilter): void {
    this.healthFilter.set(health);
    this.requestedPage.set(0);
  }

  changePage(event: PageEvent): void {
    this.pageSize.set(event.pageSize);
    this.requestedPage.set(event.pageIndex);
  }

  /** Shows the details of a standing instruction, or hides them when they are already shown. */
  toggleDetails(history: InstructionHistory): void {
    if (this.selectedId() === history.id) {
      this.selectedId.set(null);
      return;
    }
    this.selectedId.set(history.id);
    this.revealDetails();
  }

  /** Brings the details panel into view where it is below the list, out of sight of the row that opened it. */
  private revealDetails(): void {
    if (!this.breakpointObserver.isMatched(STACKED_LAYOUT_QUERY)) {
      return;
    }
    afterNextRender(() => this.detailPanel()?.nativeElement.scrollIntoView({ block: 'nearest' }), {
      injector: this.injector
    });
  }

  closeDetails(): void {
    this.selectedId.set(null);
  }

  /** Whether any filter other than the period is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() ||
      this.healthFilter() !== 'ALL' ||
      Object.values(this.requestForm.value).some((value) => value !== '')
    );
  }

  /** Clears every filter. The period stays. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.filterByHealth('ALL');
    this.requestForm.reset();
  }

  /** Starts a custom period with the dates asked for last, so runs that are still loading match the dates shown. */
  private changePeriod(period: Period): void {
    const window = this.lastWindow;
    if (period === 'CUSTOM' && window) {
      this.rangeForm.setValue({ fromDate: dateOfDay(window.from), toDate: dateOfDay(window.to) }, { emitEvent: false });
      return;
    }
    this.reload.next();
  }

  /**
   * Last day that can have runs. Fineract stores the real time of a run, so when the business date is behind, the
   * latest runs are after it.
   */
  private latestDay(): number {
    return Math.max(dayNumber(this.settingsService.businessDate), dayNumber(new Date()));
  }

  /** First and last day to load, or `null` while the custom dates are not complete. */
  private requestedWindow(): DayWindow | null {
    const period = this.periodControl.value;
    if (period !== 'CUSTOM') {
      const to = this.latestDay();
      return { from: to - period + 1, to };
    }
    const from = dayNumber(this.rangeForm.value.fromDate);
    const to = dayNumber(this.rangeForm.value.toDate);
    return this.rangeForm.valid && from !== null && to !== null && from <= to ? { from, to } : null;
  }

  /**
   * Loads the runs of a period, latest first. Fineract compares the end date with the time of a run, which leaves
   * out the runs of that day, so the day after is asked for and the result is cut to the period.
   *
   * Fineract may send fewer runs than asked for, so the size of the first page tells where the others start. The runs
   * are ordered by their ID, which follows the time they ran: runs of the same time have no fixed order, so pages
   * ordered by time could repeat some and miss others. The pages are joined in the same order, as it also tells which
   * run of a day was the last one. If a page fails, the whole load fails.
   */
  private fetchRuns(window: DayWindow): Observable<LoadedRuns> {
    // Read once, so a filter that changes while the pages load cannot mix the runs of two filters.
    const filters = this.requestForm.value;
    const request = (offset: number, limit: number): Observable<RunPage> =>
      this.organizationService.getStandingInstructions({
        ...filters,
        fromDate: this.dateUtils.formatDate(dateOfDay(window.from), SettingsService.businessDateFormat),
        toDate: this.dateUtils.formatDate(dateOfDay(window.to + 1), SettingsService.businessDateFormat),
        dateFormat: SettingsService.businessDateFormat,
        locale: this.settingsService.language.code,
        orderBy: 'atsih.id',
        sortOrder: 'DESC',
        offset,
        limit
      });
    return request(0, FIRST_RUNS).pipe(
      switchMap((first) => {
        const firstRuns = first.pageItems ?? [];
        const pageSize = firstRuns.length;
        const total = first.totalFilteredRecords ?? 0;
        const wanted = Math.min(total, MAX_RUNS);
        const offsets: number[] = [];
        for (let offset = pageSize; pageSize && offset < wanted; offset += pageSize) {
          offsets.push(offset);
        }
        return from(offsets).pipe(
          mergeMap(
            (offset, index) =>
              request(offset, Math.min(pageSize, wanted - offset)).pipe(
                map((page) => ({ index, runs: page.pageItems ?? [] }))
              ),
            PARALLEL_PAGES
          ),
          toArray(),
          // Pages can arrive in any order.
          map((pages) => [
            ...firstRuns,
            ...pages.sort((a, b) => a.index - b.index).flatMap((page) => page.runs)
          ]),
          map((sent) => ({
            window,
            records: sent.filter((record) => {
              const day = dayNumber(record.executionTime);
              return day !== null && day >= window.from && day <= window.to;
            }),
            missing: Math.max(0, total - sent.length)
          }))
        );
      })
    );
  }
}
