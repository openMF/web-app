/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChild
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  AccessChange,
  AccessColumn,
  AccessMap,
  AccessRow,
  AccessSelection,
  AccessState,
  cellKey,
  PendingChanges
} from '../entity-access';

interface MatrixCell {
  column: AccessColumn;
  state: AccessState;
  change?: AccessChange;
  /** Set when the mapping has not started yet or has ended. */
  period?: 'upcoming' | 'expired';
}

/** Rows shown at first, and added by each Show more. */
const ROW_STEP = 50;
/** Width of the column with the names and of the other ones, as in the styles. */
const NAME_WIDTH = 240;
const COLUMN_WIDTH = 104;

/** What stands for each state. */
export const STATE_ICONS: Record<AccessState, string> = {
  linked: 'check',
  inherited: 'sitemap',
  open: 'globe',
  none: 'minus'
};

/**
 * Offices or roles against products or charges, with one cell for each pair.
 *
 * It shows as many columns as fit, and pages through the rest. The arrow keys move between the cells.
 */
@Component({
  selector: 'mifosx-access-matrix',
  templateUrl: './access-matrix.component.html',
  styleUrls: ['./access-matrix.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatIconButton
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccessMatrixComponent {
  private injector = inject(Injector);

  readonly rows = input.required<AccessRow[]>();
  readonly columns = input.required<AccessColumn[]>();
  readonly access = input.required<AccessMap>();
  readonly changes = input<PendingChanges>(new Map());
  /** The mappings that have not started yet or have ended, by the key of their cell. */
  readonly periods = input<ReadonlyMap<string, 'upcoming' | 'expired'>>(new Map());
  readonly selection = input<AccessSelection>({});
  readonly editing = input(false);
  /** Translation key of the title of the names. */
  readonly rowsLabel = input.required<string>();
  /** Translation key for each state. */
  readonly stateLabels = input.required<Record<AccessState, string>>();
  /** Shows all the rows, as the search already leaves out most of them. */
  readonly searching = input(false);

  readonly cellClick = output<Required<AccessSelection>>();
  readonly rowClick = output<AccessRow>();
  readonly columnClick = output<AccessColumn>();

  readonly icons = STATE_ICONS;

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly width = signal(NAME_WIDTH + 8 * COLUMN_WIDTH);
  private readonly collapsed = signal<ReadonlySet<number>>(new Set());
  private readonly rowLimit = linkedSignal({ source: this.rows, computation: () => ROW_STEP });

  readonly columnsPerPage = computed(() => Math.max(2, Math.floor((this.width() - NAME_WIDTH) / COLUMN_WIDTH)));
  /** Position of the first column on the page. It goes back to the start when other columns are shown. */
  private readonly start = linkedSignal({ source: this.columns, computation: () => 0 });
  readonly shownColumns = computed(() => this.columns().slice(this.start(), this.start() + this.columnsPerPage()));
  readonly firstColumn = computed(() => (this.columns().length ? this.start() + 1 : 0));
  readonly lastColumn = computed(() => this.start() + this.shownColumns().length);

  private readonly openRows = computed(() => {
    const collapsed = this.collapsed();
    return this.searching() ? this.rows() : this.rows().filter((row) => !row.ancestors.some((id) => collapsed.has(id)));
  });
  readonly hasMoreRows = computed(() => this.openRows().length > this.rowLimit());
  readonly lines = computed(() => {
    const access = this.access();
    const changes = this.changes();
    const periods = this.periods();
    const columns = this.shownColumns();
    return this.openRows()
      .slice(0, this.rowLimit())
      .map((row) => ({
        row,
        collapsed: !this.searching() && this.collapsed().has(row.id),
        cells: columns.map((column): MatrixCell => {
          const key = cellKey(row.id, column.id);
          return {
            column,
            state: access.stateOf(row, column.id),
            change: changes.get(key)?.type,
            period: periods.get(key)
          };
        })
      }));
  });
  readonly heads = computed(() =>
    this.shownColumns().map((column) => ({
      column,
      open: this.access().isOpen(column.id),
      holders: this.access().holdersOf(column.id).length
    }))
  );

  /** The one cell that Tab moves to. The arrow keys move on from it. */
  private readonly focusCell = signal({ row: 0, column: 0 });
  readonly tabStop = computed(() => ({
    row: Math.min(this.focusCell().row, this.lines().length - 1),
    column: Math.min(this.focusCell().column, this.shownColumns().length - 1)
  }));

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver(([entry]) => this.width.set(entry.contentRect.width));
      observer.observe(this.scroller().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  showPreviousColumns() {
    this.start.update((start) => Math.max(0, start - this.columnsPerPage()));
  }

  showNextColumns() {
    if (this.lastColumn() < this.columns().length) {
      this.start.set(this.lastColumn());
    }
  }

  showMoreRows() {
    this.rowLimit.update((limit) => limit + ROW_STEP);
  }

  toggleRow(row: AccessRow) {
    this.collapsed.update((collapsed) => {
      const next = new Set(collapsed);
      if (!next.delete(row.id)) {
        next.add(row.id);
      }
      return next;
    });
  }

  isSelected(row: AccessRow, column: AccessColumn): boolean {
    return this.selection().row?.id === row.id && this.selection().column?.id === column.id;
  }

  /** Whether only the row, and not one of its cells, is selected. */
  isRowSelected(row: AccessRow): boolean {
    return this.selection().row?.id === row.id && !this.selection().column;
  }

  isColumnSelected(column: AccessColumn): boolean {
    return this.selection().column?.id === column.id && !this.selection().row;
  }

  focusOn(row: number, column: number) {
    this.focusCell.set({ row, column });
  }

  /** Moves between the cells, and to the next columns at the edge of the page. */
  move(event: KeyboardEvent, row: number, column: number) {
    const rightToLeft = getComputedStyle(this.scroller().nativeElement).direction === 'rtl';
    const forward = rightToLeft ? 'ArrowLeft' : 'ArrowRight';
    const back = rightToLeft ? 'ArrowRight' : 'ArrowLeft';
    let next = { row, column };
    switch (event.key) {
      case 'ArrowUp':
        next.row--;
        break;
      case 'ArrowDown':
        next.row++;
        break;
      case 'Home':
        next.column = 0;
        break;
      case 'End':
        next.column = this.shownColumns().length - 1;
        break;
      case back:
        next.column--;
        if (next.column < 0 && this.start() > 0) {
          // After a resize the previous page can also hold columns of this one, so its last column may not be the next.
          const previous = this.start() - 1;
          this.showPreviousColumns();
          next.column = previous - this.start();
        }
        break;
      case forward:
        next.column++;
        if (next.column >= this.shownColumns().length && this.lastColumn() < this.columns().length) {
          this.showNextColumns();
          next.column = 0;
        }
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next.row < 0 || next.row >= this.lines().length) {
      next = { row, column };
    }
    if (next.column < 0 || next.column >= this.shownColumns().length) {
      next.column = column;
    }
    this.focusCell.set(next);
    afterNextRender(
      () =>
        this.scroller().nativeElement.querySelector<HTMLElement>(`[data-cell="${next.row}-${next.column}"]`)?.focus(),
      { injector: this.injector }
    );
  }
}
