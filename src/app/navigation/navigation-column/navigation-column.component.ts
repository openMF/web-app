/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Directionality } from '@angular/cdk/bidi';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatPrefix } from '@angular/material/form-field';
import { MatProgressBar } from '@angular/material/progress-bar';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { debounce, distinctUntilChanged, map } from 'rxjs/operators';
import { of, timer } from 'rxjs';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { filterSections, NAVIGATION_KINDS, NavigationColumn, NavigationNode, segmentOf } from '../navigation-tree';

/** Rows shown at first, and added by each "Show more". Also the size of a page of clients. */
export const ROWS_STEP = 100;
/** Shorter lists are quicker to read than to search. */
const MIN_ROWS_TO_SEARCH = 8;
const SEARCH_DELAY = 300;

/**
 * One list of the Navigation page. The arrow keys move between its rows, and to the lists beside it.
 */
@Component({
  selector: 'mifosx-navigation-column',
  templateUrl: './navigation-column.component.html',
  styleUrls: ['./navigation-column.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatPrefix,
    MatProgressBar
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NavigationColumnComponent {
  private directionality = inject(Directionality);
  private element = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly column = input.required<NavigationColumn>();
  /** The row whose list or details are open. */
  readonly selected = input<string>();

  readonly opened = output<NavigationNode>();
  readonly searched = output<string>();
  readonly loadMore = output<void>();
  /** The user wants to move on from a row, to the next list or back to the previous one. */
  readonly moved = output<{ to: 'next' | 'previous'; node: NavigationNode }>();

  readonly kinds = NAVIGATION_KINDS;
  readonly segmentOf = segmentOf;

  readonly search = new FormControl('', { nonNullable: true });
  private readonly searchText = signal('');

  readonly total = computed(
    () =>
      this.column().clients?.total ??
      this.column()
        .sections.flatMap((section) => section.nodes)
        .filter((node) => node.name).length
  );
  readonly searchable = computed(() => !!this.column().clients || this.total() >= MIN_ROWS_TO_SEARCH);
  readonly searching = computed(() => !!this.searchText());

  private readonly matching = computed(() =>
    // Fineract searches the clients that come in pages.
    this.column().clients ? this.column().sections : filterSections(this.column().sections, this.searchText())
  );
  private readonly limit = linkedSignal({ source: this.searchText, computation: () => ROWS_STEP });
  readonly sections = computed(() => {
    let left = this.limit();
    return this.matching().map((section) => {
      const nodes = section.nodes.slice(0, left);
      left -= nodes.length;
      return { ...section, nodes, total: section.nodes.length };
    });
  });
  readonly empty = computed(() => this.matching().every((section) => !section.nodes.length));
  readonly hasMore = computed(() => {
    const loaded = this.matching().reduce((count, section) => count + section.nodes.length, 0);
    return loaded > this.limit() || loaded < (this.column().clients?.total ?? 0);
  });

  constructor() {
    this.search.valueChanges
      .pipe(
        map((text) => text.trim()),
        debounce(() => (this.column().clients ? timer(SEARCH_DELAY) : of(null))),
        distinctUntilChanged(),
        takeUntilDestroyed()
      )
      .subscribe((text) => {
        this.searchText.set(text);
        if (this.column().clients) {
          this.searched.emit(text);
        }
      });
  }

  showMore() {
    const loaded = this.matching().reduce((count, section) => count + section.nodes.length, 0);
    this.limit.update((limit) => limit + ROWS_STEP);
    if (loaded < this.limit() && this.column().clients) {
      this.loadMore.emit();
    }
  }

  /** Focuses the open row, or else the first one. */
  focus() {
    const rows = this.rows();
    (rows.find((row) => row.hasAttribute('aria-current')) ?? rows[0])?.focus();
  }

  onKeydown(event: KeyboardEvent, node: NavigationNode) {
    const rows = this.rows();
    const index = rows.indexOf(event.currentTarget as HTMLElement);
    const isRtl = this.directionality.value === 'rtl';
    switch (event.key) {
      case 'ArrowDown':
        rows[index + 1]?.focus();
        break;
      case 'ArrowUp':
        rows[index - 1]?.focus();
        break;
      case 'Home':
        rows[0].focus();
        break;
      case 'End':
        rows[rows.length - 1].focus();
        break;
      case 'ArrowRight':
        this.moved.emit({ to: isRtl ? 'previous' : 'next', node });
        break;
      case 'ArrowLeft':
        this.moved.emit({ to: isRtl ? 'next' : 'previous', node });
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  private rows(): HTMLElement[] {
    return Array.from(this.element.nativeElement.querySelectorAll<HTMLElement>('.column-row'));
  }
}
