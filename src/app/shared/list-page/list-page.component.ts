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
  ViewChild,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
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

/** rxjs Imports */
import { debounceTime } from 'rxjs/operators';

/** Custom Imports */
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { matchesSearch } from './list-page-format';
import { ListDetailSection, ListItem, ListPageConfig } from './list-page.model';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Value of a filter that shows every item. */
const ANY = '';

interface ListCell {
  value: string;
  secondary: string;
  badge: 'active' | 'inactive' | null;
}

/** An item with what the page shows and searches, in the language of the page. */
interface ListRow<T> {
  item: T;
  name: string;
  cells: Record<string, ListCell>;
  details: ListDetailSection[];
  searchText: string;
}

/**
 * List page component.
 *
 * Shows a list with a summary, a search, filters, and a panel with the details of the selected item.
 * The page that uses it describes its columns, filters and details in a `ListPageConfig`.
 */
@Component({
  selector: 'mifosx-list-page',
  templateUrl: './list-page.component.html',
  styleUrls: ['./list-page.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatCell,
    MatCellDef,
    MatChipListbox,
    MatChipOption,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIconButton,
    MatNoDataRow,
    MatPaginator,
    MatPrefix,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatSort,
    MatSortHeader,
    MatTable,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ListPageComponent<T extends ListItem> implements OnInit {
  private destroyRef = inject(DestroyRef);
  private translateService = inject(TranslateService);

  readonly config = input.required<ListPageConfig<T>>();

  readonly any = ANY;
  readonly searchControl = new FormControl('', { nonNullable: true });
  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });

  /** Control and chosen value of each filter, by its ID. */
  private readonly filterControls = new Map<string, FormControl<string | null>>();
  private readonly filterValues = signal<Record<string, string>>({});

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  readonly items = signal<T[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  /** ID of the item shown in the details panel, which closes when the search or filters hide the item. */
  readonly selectedId = signal<number | null>(null);

  private readonly rows = computed(() => {
    this.language();
    return this.items().map((item) => this.toRow(item));
  });

  readonly selectedRow = computed(() => this.filtered().find((row) => row.item.id === this.selectedId()) ?? null);

  readonly displayedColumns = computed(() => [
    ...this.config()
      .columns.filter((column) => !column.hideWithDetails || !this.selectedRow())
      .map((column) => column.id),
    'actions'
  ]);

  /** Filters with more than one option. The counts are of the items that match the search and the other filters. */
  readonly filters = computed(() => {
    this.language();
    return (this.config().filters ?? [])
      .map((filter) => {
        const matching = this.rows()
          .filter((row) => this.matches(row, filter.id))
          .map((row) => filter.value(row.item));
        const options = filter.options ?? [...new Set(this.items().map(filter.value))].filter(Boolean).sort();
        return {
          id: filter.id,
          label: filter.label,
          kind: filter.kind,
          control: this.filterControls.get(filter.id)!,
          total: matching.length,
          options: options.map((value) => ({
            value,
            label: filter.optionLabel?.(value) ?? value,
            count: matching.filter((match) => match === value).length
          }))
        };
      })
      .filter((filter) => filter.options.length > 1);
  });

  /** Rows shown in the table. */
  readonly filtered = computed(() => this.rows().filter((row) => this.matches(row)));

  readonly dataSource = new MatTableDataSource<ListRow<T>>([]);

  @ViewChild(MatPaginator, { static: true }) paginator!: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort!: MatSort;

  constructor() {
    effect(() => {
      this.dataSource.data = this.filtered();
      this.paginator.firstPage();
      // Forgets an item that is hidden, so its details do not open again when the search or filters change.
      if (!untracked(this.selectedRow)) {
        this.selectedId.set(null);
      }
    });
  }

  ngOnInit(): void {
    for (const { id } of this.config().filters ?? []) {
      const control = new FormControl<string | null>(ANY);
      control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
        if (value == null) {
          // Clicking the selected chip clears it, so select All again.
          control.setValue(ANY);
        } else {
          this.filterValues.update((values) => ({ ...values, [id]: value }));
        }
      });
      this.filterControls.set(id, control);
    }
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row, columnId) =>
      this.config()
        .columns.find((column) => column.id === columnId)
        ?.sortBy?.(row.item) ?? row.cells[columnId].value.toLowerCase();
    this.fetchItems();
  }

  /** Loads the items. */
  fetchItems(): void {
    this.failed.set(false);
    this.loading.set(true);
    this.config()
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.items.set(items ?? []);
          this.loading.set(false);
        },
        error: () => {
          // The error handler shows the error. The table offers to try again.
          this.loading.set(false);
          this.failed.set(true);
        }
      });
  }

  /** Whether a search or filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || Object.values(this.filterValues()).some((value) => value !== ANY);
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.filterControls.forEach((control) => control.setValue(ANY));
  }

  /**
   * Shows the details of an item, or hides them when they are already shown.
   * @param id ID of the item.
   */
  toggleDetails(id: number): void {
    this.selectedId.set(this.selectedId() === id ? null : id);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
  }

  /**
   * Whether a row matches the search and filters.
   * @param row The row.
   * @param exceptFilter ID of a filter to ignore.
   */
  private matches(row: ListRow<T>, exceptFilter?: string): boolean {
    return (
      matchesSearch(row.searchText, this.search()) &&
      (this.config().filters ?? []).every((filter) => {
        const value = this.filterValues()[filter.id] ?? ANY;
        return filter.id === exceptFilter || value === ANY || filter.value(row.item) === value;
      })
    );
  }

  private toRow(item: T): ListRow<T> {
    const { columns, details } = this.config();
    const cells: Record<string, ListCell> = {};
    for (const column of columns) {
      cells[column.id] = {
        value: column.value(item),
        secondary: column.secondary?.(item) ?? '',
        badge: column.badge?.(item) ?? null
      };
    }
    const sections = details(item)
      .map((section) => ({ ...section, items: section.items.filter((fact) => !!fact.value) }))
      .filter((section) => section.items.length > 0);
    return {
      item,
      name: cells[columns[0].id].value,
      cells,
      details: sections,
      searchText: [
        ...Object.values(cells).flatMap((cell) => [
          cell.value,
          cell.secondary
        ]),
        ...sections.flatMap((section) => section.items.map((fact) => fact.value))
      ].join(' ')
    };
  }
}
