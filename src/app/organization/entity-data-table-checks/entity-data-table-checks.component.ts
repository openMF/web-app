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
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatPrefix } from '@angular/material/form-field';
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
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { EMPTY } from 'rxjs';
import { debounceTime, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../organization.service';

/** Custom Components */
import { DeleteDialogComponent } from '../../shared/delete-dialog/delete-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { EntityDataTableCheck, entityKey, originKey, statusKey } from './entity-data-table-check-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Value of a filter that shows every check. */
const ANY = 'ALL';

/** A check with what the table shows and filters by, in the language of the page. */
interface CheckRow {
  check: EntityDataTableCheck;
  entityLabel: string;
  statusLabel: string;
  originLabel: string;
  /** Tells the check apart from the others of the same data table. */
  description: string;
  searchText: string;
}

/** A choice of a filter. */
interface FilterOption {
  value: string;
  label: string;
}

/**
 * Entity Data Table Checks component.
 *
 * Shows the checks with a search, filters for their entity and status, and a panel with the details of the
 * selected check.
 */
@Component({
  selector: 'mifosx-entity-data-table-checks',
  templateUrl: './entity-data-table-checks.component.html',
  styleUrls: ['./entity-data-table-checks.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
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
export class EntityDataTableChecksComponent implements OnInit {
  private organizationService = inject(OrganizationService);
  private pendingApproval = inject(PendingApprovalService);
  private translateService = inject(TranslateService);
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);

  /** Columns to be displayed in entity data table checks table. */
  readonly displayedColumns: string[] = [
    'datatableName',
    'entity',
    'status',
    'systemDefined',
    'actions'
  ];
  readonly any = ANY;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly entityControl = new FormControl<string>(ANY, { nonNullable: true });
  readonly statusControl = new FormControl<string>(ANY, { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly entity = toSignal(this.entityControl.valueChanges.pipe(map((entity) => entity ?? ANY)), {
    initialValue: ANY
  });
  private readonly status = toSignal(this.statusControl.valueChanges, {
    initialValue: ANY
  });

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Entity data table checks data. */
  readonly checks = signal<EntityDataTableCheck[]>([]);

  private readonly rows = computed(() => {
    this.language();
    return this.checks().map((check) => this.toRow(check));
  });

  /** Entities and statuses to filter by, which are the ones that have a check. */
  readonly entities = computed(() => this.options((row) => ({ value: row.check.entity, label: row.entityLabel })));
  readonly statuses = computed(() =>
    this.options((row) => ({
      value: String(row.check.status.id),
      label: row.statusLabel
    }))
  );

  /** Checks that match the search and the status. */
  private readonly searched = computed(() => {
    const words = this.search().trim().toLowerCase().split(/\s+/);
    return this.rows().filter(
      (row) =>
        words.every((word) => row.searchText.includes(word)) &&
        (this.status() === ANY || String(row.check.status.id) === this.status())
    );
  });

  /** Checks of each entity, among those that match the other filters. */
  readonly entityCounts = computed(() => {
    const counts = new Map<string, number>([[
        ANY,
        this.searched().length
      ]]);
    this.searched().forEach(({ check }) => counts.set(check.entity, (counts.get(check.entity) ?? 0) + 1));
    return counts;
  });

  /** ID of the check shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  readonly selectedRow = computed(() => this.rows().find((row) => row.check.id === this.selectedId()) ?? null);

  /** Data source for entity data table checks table. */
  readonly dataSource = new MatTableDataSource<CheckRow>([]);

  /** Paginator for entity data table checks table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for entity data table checks table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the entity data table checks data from `resolve`.
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed())
      .subscribe((data: { entityDataTableChecks?: { pageItems?: EntityDataTableCheck[] } }) => {
        this.checks.set(data.entityDataTableChecks?.pageItems ?? []);
      });

    // Clicking the selected chip clears the filter, which then selects All again.
    this.entityControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((entity) => {
      if (entity == null) {
        this.entityControl.setValue(ANY);
      }
    });

    effect(() => {
      this.dataSource.data = this.searched().filter(
        (row) => this.entity() === ANY || row.check.entity === this.entity()
      );
    });
  }

  /**
   * Sets the paginator and sorter of the entity data table checks table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: CheckRow, column: string): string => {
      switch (column) {
        case 'entity':
          return `${row.entityLabel} ${row.check.productName ?? ''}`.toLowerCase();
        case 'status':
          return row.statusLabel.toLowerCase();
        case 'systemDefined':
          return row.originLabel.toLowerCase();
        default:
          return row.check.datatableName.toLowerCase();
      }
    };
  }

  /**
   * Shows the details of a check, or hides them when they are already shown.
   * @param id ID of the check.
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
    return !!this.searchControl.value.trim() || this.entityControl.value !== ANY || this.statusControl.value !== ANY;
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.entityControl.setValue(ANY);
    this.statusControl.setValue(ANY);
  }

  /**
   * Deletes the entity data table check, once the user confirms.
   * @param row Check to be deleted.
   */
  deleteCheck(row: CheckRow): void {
    this.dialog
      .open(DeleteDialogComponent, { data: { deleteContext: row.description } })
      .afterClosed()
      .pipe(
        switchMap((response?: { delete?: boolean }) =>
          response?.delete ? this.organizationService.deleteEntityDataTableCheck(String(row.check.id)) : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response: unknown) => {
        // A delete queued for a checker has not happened yet, so the check stays in the list.
        if (this.pendingApproval.handle(response)) {
          return;
        }
        this.checks.update((checks) => checks.filter(({ id }) => id !== row.check.id));
        this.clearUnusedFilters();
      });
  }

  /** Clears the filters whose choice went away with its last check, as they could not be changed back. */
  private clearUnusedFilters(): void {
    const isUnused = (control: FormControl<string>, options: FilterOption[]) =>
      control.value !== ANY && !options.some(({ value }) => value === control.value);
    if (isUnused(this.entityControl, this.entities())) {
      this.entityControl.setValue(ANY);
    }
    if (isUnused(this.statusControl, this.statuses())) {
      this.statusControl.setValue(ANY);
    }
  }

  /**
   * Choices of a filter, without repeats and by name.
   * @param option The choice that shows a check.
   */
  private options(option: (row: CheckRow) => FilterOption): FilterOption[] {
    const options = new Map(
      this.rows().map((row) => [
        option(row).value,
        option(row)
      ])
    );
    return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
  }

  private toRow(check: EntityDataTableCheck): CheckRow {
    const entityLabel = this.translateService.instant(entityKey(check));
    const statusLabel = this.translateService.instant(statusKey(check));
    const originLabel = this.translateService.instant(originKey(check));
    const parts = [
      entityLabel,
      check.productName,
      statusLabel
    ].filter(Boolean);
    return {
      check,
      entityLabel,
      statusLabel,
      originLabel,
      description: `${check.datatableName} (${parts.join(', ')})`,
      searchText: [
        check.datatableName,
        ...parts,
        originLabel
      ]
        .join(' ')
        .toLowerCase()
    };
  }
}
