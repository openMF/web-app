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
  DestroyRef,
  OnInit,
  Signal,
  ViewChild,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatNoDataRow,
  MatRow,
  MatRowDef,
  MatTable,
  MatTableDataSource
} from '@angular/material/table';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { debounceTime, filter, finalize, map } from 'rxjs/operators';

/** Custom Services */
import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { SystemService } from '../system.service';

/** Custom Models and Helpers */
import {
  ALL,
  EXTERNAL_EVENT_CATEGORIES,
  EXTERNAL_EVENT_CATEGORY_ICONS,
  EXTERNAL_EVENT_CATEGORY_LABELS,
  EXTERNAL_EVENT_STATUS_LABELS,
  ExternalEvent,
  ExternalEventCategory,
  ExternalEventConfiguration,
  ExternalEventStatusFilter,
  externalEventCategory,
  externalEventName,
  matchesSearch
} from './external-event-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** An event as the table shows it. */
export interface ExternalEventRow {
  type: string;
  name: string;
  category: ExternalEventCategory;
  /** Status on the server. */
  saved: boolean;
  /** Status including an unsaved change. */
  enabled: boolean;
  /** Whether the event has an unsaved change. */
  changed: boolean;
  /** Names the search looks in. */
  searchText: string;
}

/**
 * Manage External Events Component.
 *
 * Chooses which events Fineract publishes. Events are grouped by category, with a search and a
 * status filter. Changes to one or many events are kept until they are applied together.
 */
@Component({
  selector: 'mifosx-manage-external-events',
  templateUrl: './manage-external-events.component.html',
  styleUrls: ['./manage-external-events.component.scss'],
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
    MatSlideToggle,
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
export class ManageExternalEventsComponent implements OnInit, HasUnsavedChanges {
  private route = inject(ActivatedRoute);
  private systemService = inject(SystemService);
  private translateService = inject(TranslateService);
  private alertService = inject(AlertService);
  private pendingApproval = inject(PendingApprovalService);
  private destroyRef = inject(DestroyRef);

  /** Columns to be displayed in events table. */
  readonly displayedColumns: string[] = [
    'select',
    'eventType',
    'category',
    'status'
  ];

  readonly ALL = ALL;
  readonly categoryLabels = EXTERNAL_EVENT_CATEGORY_LABELS;
  readonly categoryIcons = EXTERNAL_EVENT_CATEGORY_ICONS;
  readonly statusLabels = EXTERNAL_EVENT_STATUS_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly categoryControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly statusControl = new FormControl<ExternalEventStatusFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly category = this.chipSelection(this.categoryControl);
  private readonly status = this.chipSelection(this.statusControl);

  /** Goes up on every language switch, so names, search and sort follow it. */
  private readonly languageChanges = toSignal(this.translateService.onLangChange.pipe(map((_, index) => index + 1)), {
    initialValue: 0
  });

  /** Events as saved on the server, or null before they are loaded. */
  readonly events = signal<ExternalEvent[] | null>(null);
  /** Status chosen for the events that were switched, by event type. */
  private readonly chosen = signal<ReadonlyMap<string, boolean>>(new Map());
  /** Types of the events ticked for a bulk change. */
  private readonly ticked = signal<ReadonlySet<string>>(new Set());

  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);

  /** The refresh in progress, if any. */
  private refreshing?: Subscription;

  /** Names and categories of the events, in the same order. */
  private readonly descriptions = computed(() => {
    this.languageChanges();
    return (this.events() ?? []).map((event) => {
      const category = externalEventCategory(event.type);
      const translation = this.translation(event.type);
      const name = externalEventName(event.type, translation);
      const categoryLabel = this.translateService.instant(EXTERNAL_EVENT_CATEGORY_LABELS[category]);
      return { category, name, searchText: `${name} ${translation ?? ''} ${event.type} ${categoryLabel}` };
    });
  });

  /** Every event, with its unsaved change. */
  readonly rows = computed<ExternalEventRow[]>(() => {
    const chosen = this.chosen();
    const descriptions = this.descriptions();
    return (this.events() ?? []).map((event, index) => {
      const enabled = chosen.get(event.type) ?? event.enabled;
      return {
        ...descriptions[index],
        type: event.type,
        saved: event.enabled,
        enabled,
        changed: enabled !== event.enabled
      };
    });
  });

  /** Counts for the summary. */
  readonly totalCount = computed(() => this.rows().length);
  readonly enabledCount = computed(() => this.rows().filter((row) => row.saved).length);
  readonly changedCount = computed(() => this.rows().filter((row) => row.changed).length);

  /** Categories that have events. */
  readonly categories = computed(() => {
    const used = new Set(this.rows().map((row) => row.category));
    return EXTERNAL_EVENT_CATEGORIES.filter((category) => used.has(category));
  });

  /** Status filters. "Changed" is only offered while there are unsaved changes. */
  readonly statusFilters = computed<ExternalEventStatusFilter[]>(() => {
    const filters: ExternalEventStatusFilter[] = [
      'ALL',
      'ENABLED',
      'DISABLED'
    ];
    return this.changedCount() || this.status() === 'CHANGED' ? [
          ...filters,
          'CHANGED'
        ] : filters;
  });

  private readonly searched = computed(() => this.rows().filter((row) => matchesSearch(row.searchText, this.search())));

  /** Events in each category, among those that match the search and status. */
  readonly categoryCounts = computed(() => {
    const matching = this.searched().filter((row) => this.matchesStatus(row, this.status()));
    const counts: Record<string, number> = { [ALL]: matching.length };
    this.categories().forEach((category) => (counts[category] = 0));
    matching.forEach((row) => counts[row.category]++);
    return counts;
  });

  /** Events with each status, among those that match the search and category. */
  readonly statusCounts = computed<Record<ExternalEventStatusFilter, number>>(() => {
    const matching = this.searched().filter((row) => this.matchesCategory(row));
    const count = (status: ExternalEventStatusFilter) =>
      matching.filter((row) => this.matchesStatus(row, status)).length;
    return {
      ALL: matching.length,
      ENABLED: count('ENABLED'),
      DISABLED: count('DISABLED'),
      CHANGED: count('CHANGED')
    };
  });

  /** Events that match the search and filters, on every page of the table. */
  readonly filtered = computed(() =>
    this.searched().filter((row) => this.matchesCategory(row) && this.matchesStatus(row, this.status()))
  );

  /** Whether any filter is applied. */
  readonly hasFilters = computed(() => !!this.search().trim() || this.category() !== ALL || this.status() !== 'ALL');

  /** Ticked events that match the filters. Those a filter hides are left out, so a bulk change never touches them. */
  readonly selected = computed(() => this.filtered().filter((row) => this.isSelected(row)));
  readonly allSelected = computed(() => !!this.selected().length && this.selected().length === this.filtered().length);

  /** Data source for events table. */
  readonly dataSource = new MatTableDataSource<ExternalEventRow>([]);

  /** Paginator for events table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for events table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  constructor() {
    warnBeforeUnload(this);
    effect(() => {
      this.dataSource.data = this.filtered();
    });
    // Switching an event keeps the page; another search or filter starts from the first one.
    effect(() => {
      this.search();
      this.category();
      this.status();
      this.paginator?.firstPage();
    });
  }

  /**
   * Shows the events from `resolve`.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: ExternalEventRow, column: string) => {
      switch (column) {
        case 'category':
          return this.translateService.instant(EXTERNAL_EVENT_CATEGORY_LABELS[row.category]).toLowerCase();
        case 'status':
          // By the saved status, so a row doesn't move away while it is switched.
          return Number(row.saved);
        default:
          return row.name.toLowerCase();
      }
    };
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { events: ExternalEventConfiguration }) => this.showEvents(data.events));
  }

  /**
   * Whether leaving the page would lose changes. That includes changes still being saved, because
   * they would be lost if the save fails.
   */
  hasUnsavedChanges(): boolean {
    return this.changedCount() > 0;
  }

  /** Loads the events again, keeping the unsaved changes. */
  refresh(): void {
    // The response could hold the statuses from before the save.
    if (this.saving()) {
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    this.refreshing = this.systemService
      .getExternalEventConfiguration()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (configuration: ExternalEventConfiguration) => this.showEvents(configuration),
        error: () => this.loadFailed.set(true)
      });
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.categoryControl.setValue(ALL);
    this.statusControl.setValue('ALL');
  }

  /**
   * Enables or disables events, without saving yet.
   * @param rows The events.
   * @param enabled Whether to enable them.
   */
  setEnabled(rows: ExternalEventRow[], enabled: boolean): void {
    // A change made while saving would not be sent.
    if (this.saving()) {
      return;
    }
    const chosen = new Map(this.chosen());
    rows.forEach((row) => {
      // Going back to the saved status is no longer a change.
      if (enabled === row.saved) {
        chosen.delete(row.type);
      } else {
        chosen.set(row.type, enabled);
      }
    });
    this.chosen.set(chosen);
    if (!this.changedCount()) {
      this.leaveChangedFilter();
    }
  }

  /**
   * Enables or disables the ticked events, without saving yet.
   * @param enabled Whether to enable them.
   */
  setSelectedEnabled(enabled: boolean): void {
    this.setEnabled(this.selected(), enabled);
    this.clearSelection();
  }

  /**
   * Ticks an event, or unticks it.
   * @param row The event.
   */
  toggleSelected(row: ExternalEventRow): void {
    const ticked = new Set(this.selected().map((selected) => selected.type));
    if (!ticked.delete(row.type)) {
      ticked.add(row.type);
    }
    this.ticked.set(ticked);
  }

  /**
   * Whether an event is ticked.
   * @param row The event.
   */
  isSelected(row: ExternalEventRow): boolean {
    return this.ticked().has(row.type);
  }

  /** Ticks every event that matches the filters, on every page, or unticks them when they all are. */
  toggleAllSelected(): void {
    this.ticked.set(this.allSelected() ? new Set() : new Set(this.filtered().map((row) => row.type)));
  }

  /** Unticks every event. */
  clearSelection(): void {
    this.ticked.set(new Set());
  }

  /** Puts the switched events back to their saved status. */
  discardChanges(): void {
    this.chosen.set(new Map());
    this.leaveChangedFilter();
  }

  /** Saves the switched events. */
  applyChanges(): void {
    const changes: Record<string, boolean> = {};
    this.rows()
      .filter((row) => row.changed)
      .forEach((row) => (changes[row.type] = row.enabled));
    if (this.saving() || !Object.keys(changes).length) {
      return;
    }

    // A refresh that ends after the save would show the old statuses again.
    this.refreshing?.unsubscribe();
    this.saving.set(true);
    this.systemService
      .putExternalEventConfiguration({ externalEventConfigurations: changes })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (response: unknown) => {
          // When a checker has to approve the change first, the saved statuses stay as they are.
          if (!this.pendingApproval.handle(response)) {
            this.events.update((events) =>
              events.map((event) => ({ ...event, enabled: changes[event.type] ?? event.enabled }))
            );
            this.alertService.alert({
              type: 'success',
              message: this.translateService.instant('labels.text.Settings saved successfully')
            });
          }
          this.discardChanges();
        },
        // The error is shown by the error handler; the changes stay on the page, to apply them again.
        error: () => {}
      });
  }

  trackEvent(_index: number, row: ExternalEventRow): string {
    return row.type;
  }

  private showEvents(configuration: ExternalEventConfiguration | null): void {
    const events = configuration?.externalEventConfiguration ?? [];
    const chosen = new Map(this.chosen());
    events.forEach((event) => {
      // A change that is already saved, for example by another user, is no longer a change.
      if (chosen.get(event.type) === event.enabled) {
        chosen.delete(event.type);
      }
    });
    this.chosen.set(chosen);
    this.events.set(events);
  }

  private matchesCategory(row: ExternalEventRow): boolean {
    return this.category() === ALL || row.category === this.category();
  }

  /** Enabled and Disabled go by the saved status, so rows don't disappear while they are switched. */
  private matchesStatus(row: ExternalEventRow, status: ExternalEventStatusFilter): boolean {
    switch (status) {
      case 'ENABLED':
        return row.saved;
      case 'DISABLED':
        return !row.saved;
      case 'CHANGED':
        return row.changed;
      default:
        return true;
    }
  }

  /** The Changed filter has nothing to show once there are no changes. */
  private leaveChangedFilter(): void {
    if (this.statusControl.value === 'CHANGED') {
      this.statusControl.setValue('ALL');
    }
  }

  /** Translated name of an event type, or null when it has none. */
  private translation(type: string): string | null {
    const key = `labels.text.${type}`;
    const translated = this.translateService.instant(key);
    return translated && translated !== key ? translated : null;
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
}
