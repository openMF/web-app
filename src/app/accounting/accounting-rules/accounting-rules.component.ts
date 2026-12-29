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
  Injector,
  OnInit,
  ViewChild,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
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
import { NgTemplateOutlet } from '@angular/common';

/** rxjs Imports */
import { debounceTime, map } from 'rxjs/operators';

/** Custom Imports */
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  AccountingRule,
  RULE_TYPE_LABELS,
  RuleSide,
  RuleTypeFilter,
  creditSide,
  debitSide,
  matchesSearch,
  ruleTypeOf,
  sideText
} from './accounting-rule-presentation';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Where the details panel moves below the table, as in the stylesheet. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1100px)';

/** An accounting rule with what the table shows and filters by. */
interface RuleRow {
  rule: AccountingRule;
  debit: RuleSide;
  credit: RuleSide;
  type: RuleTypeFilter;
  searchText: string;
}

/**
 * Accounting rules component.
 *
 * Shows the accounting rules with a search, filters for the office and for how the accounts are chosen,
 * and a panel with the details of the selected rule.
 */
@Component({
  selector: 'mifosx-accounting-rules',
  templateUrl: './accounting-rules.component.html',
  styleUrls: ['./accounting-rules.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    NgTemplateOutlet,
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
export class AccountingRulesComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private breakpointObserver = inject(BreakpointObserver);
  private injector = inject(Injector);

  private readonly rulesTable = viewChild.required<string, ElementRef<HTMLElement>>('rulesTable', { read: ElementRef });
  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

  /** Columns to be displayed in accounting rules table. */
  readonly displayedColumns: string[] = [
    'name',
    'officeName',
    'debit',
    'credit',
    'actions'
  ];

  readonly types: RuleTypeFilter[] = [
    'ALL',
    'FIXED',
    'LIST'
  ];
  readonly typeLabels = RULE_TYPE_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly officeControl = new FormControl<number | 'ALL'>('ALL', { nonNullable: true });
  readonly typeControl = new FormControl<RuleTypeFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly office = toSignal(this.officeControl.valueChanges, { initialValue: 'ALL' });
  private readonly type = toSignal(this.typeControl.valueChanges.pipe(map((type) => type ?? 'ALL')), {
    initialValue: 'ALL' as RuleTypeFilter
  });

  readonly rules = toSignal(
    this.route.data.pipe(map((data: { accountingRules?: AccountingRule[] }) => data.accountingRules ?? [])),
    { initialValue: [] as AccountingRule[] }
  );

  private readonly rows = computed(() => this.rules().map((rule) => this.toRow(rule)));

  /** Offices that have rules, by name. */
  readonly offices = computed(() => {
    const names = new Map<number, string>();
    this.rules().forEach(({ officeId, officeName }) => {
      if (officeId != null) {
        names.set(officeId, officeName ?? '');
      }
    });
    return Array.from(
      names,
      ([
        id,
        name
      ]) => ({ id, name })
    ).sort((a, b) => a.name.localeCompare(b.name));
  });

  /** Rules that match the search and the office. */
  private readonly searched = computed(() =>
    this.rows().filter(
      (row) =>
        matchesSearch(row.searchText, this.search()) && (this.office() === 'ALL' || row.rule.officeId === this.office())
    )
  );

  /** Rules of each type, among those that match the other filters. */
  readonly typeCounts = computed(() => {
    const rows = this.searched();
    const fixed = rows.filter((row) => row.type === 'FIXED').length;
    return { ALL: rows.length, FIXED: fixed, LIST: rows.length - fixed };
  });

  private readonly filtered = computed(() =>
    this.searched().filter((row) => this.type() === 'ALL' || row.type === this.type())
  );

  /** ID of the rule shown in the details panel, which closes when the filters hide the rule. */
  readonly selectedId = signal<number | null>(null);
  readonly selectedRow = computed(() => this.filtered().find((row) => row.rule.id === this.selectedId()) ?? null);

  /** Data source for accounting rules table. */
  readonly dataSource = new MatTableDataSource<RuleRow>([]);

  /** Paginator for accounting rules table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for accounting rules table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  constructor() {
    // Clicking the selected chip clears the filter, which then selects All again.
    this.typeControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      if (type == null) {
        this.typeControl.setValue('ALL');
      }
    });

    effect(() => {
      this.dataSource.data = this.filtered();
      this.dataSource.paginator?.firstPage();
      // Forgets a rule that the filters hide, so its details do not open again when the filters change.
      if (!untracked(this.selectedRow)) {
        this.selectedId.set(null);
      }
    });
  }

  /**
   * Sets the paginator and sorter of the accounting rules table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: RuleRow, column: string): string => {
      switch (column) {
        case 'officeName':
          return (row.rule.officeName ?? '').toLowerCase();
        case 'debit':
          return sideText(row.debit).toLowerCase();
        case 'credit':
          return sideText(row.credit).toLowerCase();
        default:
          return (row.rule.name ?? '').toLowerCase();
      }
    };
  }

  /**
   * Shows the details of a rule, or hides them when they are already shown.
   * @param id ID of the rule.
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
   * Hides the details panel, and moves the keyboard focus from its Close button back to the row of the rule,
   * or to the table when the row is on another page.
   */
  closeDetails(): void {
    const table = this.rulesTable().nativeElement;
    (table.querySelector<HTMLElement>('.rules-row-selected') ?? table).focus();
    this.selectedId.set(null);
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || this.officeControl.value !== 'ALL' || this.typeControl.value !== 'ALL';
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.officeControl.setValue('ALL');
    this.typeControl.setValue('ALL');
  }

  private toRow(rule: AccountingRule): RuleRow {
    const debit = debitSide(rule);
    const credit = creditSide(rule);
    return {
      rule,
      debit,
      credit,
      type: ruleTypeOf(debit, credit),
      searchText: [
        rule.name,
        rule.description,
        rule.officeName,
        sideText(debit),
        sideText(credit)
      ].join(' ')
    };
  }
}
