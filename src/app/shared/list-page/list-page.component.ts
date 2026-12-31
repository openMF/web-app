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
  ElementRef,
  Injector,
  OnInit,
  ViewChild,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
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
import { Params } from '@angular/router';

/** rxjs Imports */
import { debounceTime, filter, switchMap } from 'rxjs/operators';

/** Custom Imports */
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { ExternalIdentifierComponent } from 'app/shared/external-identifier/external-identifier.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { matchesSearch } from './list-page-format';
import { ListBadge, ListDetailSection, ListItem, ListLink, ListPageConfig } from './list-page.model';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Where the details panel moves below the table, as in the stylesheet. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1100px)';

/** Value of a filter that shows every item. */
const ANY = '';

interface ListCell {
  value: string;
  secondary: string;
  badge: ListBadge | null;
}

/** A page of an item that the user can open from the list. */
interface ListRowLink extends Omit<ListLink, 'path'> {
  path: (string | number)[];
}

/** An item with what the page shows and searches, in the language of the page. */
interface ListRow<T> {
  item: T;
  name: string;
  /** Where its View page is. */
  path: (string | number)[];
  queryParams?: Params;
  /** Its other pages, which are below its View page. */
  links: ListRowLink[];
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
    ExternalIdentifierComponent,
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
  private breakpointObserver = inject(BreakpointObserver);
  private destroyRef = inject(DestroyRef);
  private dialog = inject(MatDialog);
  private injector = inject(Injector);
  private pendingApproval = inject(PendingApprovalService);
  private translateService = inject(TranslateService);

  readonly config = input.required<ListPageConfig<T>>();

  /** Parts of the page, for the tours that point at them. */
  readonly createButton = viewChild.required<ElementRef<HTMLElement>>('createButton');
  readonly toolbar = viewChild.required<ElementRef<HTMLElement>>('toolbar');
  readonly table = viewChild.required<ElementRef<HTMLElement>>('table');
  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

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
    ...this.config().columns.map((column) => column.id),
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
      // Forgets an item that is hidden, so its details do not open again when the search or filters change.
      if (!untracked(this.selectedRow)) {
        this.selectedId.set(null);
      }
    });
    effect(() => {
      // Loading the items again, after one is deleted, stays on the same page.
      this.search();
      this.filterValues();
      this.paginator.firstPage();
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
          this.items.set([]);
          this.loading.set(false);
          this.failed.set(true);
        }
      });
  }

  /**
   * Asks for confirmation, deletes an item and loads the list again.
   * @param row Row of the item.
   */
  deleteItem(row: ListRow<T>): void {
    const { label, run } = this.config().delete!;
    this.dialog
      .open(DeleteDialogComponent, {
        data: { deleteContext: `${this.translateService.instant(label)} ${row.name}` }
      })
      .afterClosed()
      .pipe(
        // There is no response when the dialog is closed with Escape or by clicking outside it.
        filter((response) => !!response?.delete),
        switchMap(() => run(row.item)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        // An item that a checker still has to approve is not deleted yet.
        if (!this.pendingApproval.handle(response)) {
          this.fetchItems();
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
    if (this.selectedId() === id) {
      this.selectedId.set(null);
      return;
    }
    this.selectedId.set(id);
    this.revealDetails();
  }

  /** Brings the details panel into view where it is below the table, out of sight of the row that opened it. */
  private revealDetails(): void {
    if (!this.breakpointObserver.isMatched(STACKED_LAYOUT_QUERY)) {
      return;
    }
    afterNextRender(() => this.detailPanel()?.nativeElement.scrollIntoView({ block: 'nearest' }), {
      injector: this.injector
    });
  }

  /**
   * Hides the details panel, and moves the keyboard focus from its Close button back to the row of the item,
   * or to the table when the row is on another page.
   */
  closeDetails(): void {
    const wrapper = this.table().nativeElement;
    (
      wrapper.querySelector<HTMLElement>('.list-page-row-selected') ?? wrapper.querySelector<HTMLElement>('table')
    )?.focus();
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
    const { columns, details, links, editPermission, canEdit, viewLink } = this.config();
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
    const { path, queryParams } = viewLink?.(item) ?? { path: [item.id] };
    const itemLinks = [...(links ?? [])];
    if (editPermission && (canEdit?.(item) ?? true)) {
      itemLinks.push({ label: 'labels.buttons.Edit', icon: 'edit', path: 'edit', permission: editPermission });
    }
    return {
      item,
      name: cells[columns[0].id].value,
      path,
      queryParams,
      links: itemLinks.map((link) => ({
        ...link,
        path: [
          ...path,
          link.path
        ]
      })),
      cells,
      details: sections,
      searchText: [
        ...Object.values(cells).flatMap((cell) => [
          cell.value,
          cell.secondary
        ]),
        ...columns.map((column) => column.searchBy?.(item)),
        ...sections.flatMap((section) => section.items.map((fact) => fact.value))
      ].join(' ')
    };
  }
}
