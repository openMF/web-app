/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  Observable,
  Subscription,
  catchError,
  debounceTime,
  forkJoin,
  map,
  of,
  switchMap,
  tap,
  throwError
} from 'rxjs';
import {
  CatalogFailure,
  CatalogMetadata,
  CatalogSearchResult,
  IndustryClass,
  IndustryNode,
  IndustrySector,
  SubramaClasses
} from '../economic-classification.models';
import {
  SCIAN_CLASS_DIGITS,
  SEARCH_QUERY_LENGTH,
  SearchQueryProblem,
  SectorGroup,
  catalogFailure,
  economicGroupNumber,
  groupSectors,
  highlightSegments,
  isSelectable,
  nodeCode,
  pathNode,
  searchQueryProblem
} from '../economic-classification.utils';
import { INDUSTRY_SEARCH_LIMIT, IndustryCatalogService } from '../industry-catalog.service';
import { RiskBadgeComponent } from '../risk-badge/risk-badge.component';

export interface IndustryClassPickerData {
  /** The class already chosen. Explorar opens at its place in the tree when it is still selectable. */
  selected?: IndustryClass | null;
}

type Mode = 'search' | 'browse';
type LoadState = 'idle' | 'loading' | 'ready' | 'failed';

interface Column<T> {
  state: LoadState;
  items: T[];
  failure?: CatalogFailure;
}

interface SearchState {
  state: LoadState | 'problem';
  query: string;
  result?: CatalogSearchResult<IndustryClass>;
  failure?: CatalogFailure;
  problem?: SearchQueryProblem;
}

/** Request slots, cancelled from a level downwards when a parent changes. */
const SUBSECTORS = 0;
const RAMAS = 1;
const CLASSES = 2;
const DETAILS = 3;
const SEARCH_DEBOUNCE_MS = 250;
/** Fixed row height of the virtual search list, in px; rows clamp their text to fit. */
export const SEARCH_ROW_HEIGHT = 88;

const idle = <T>(): Column<T> => ({ state: 'idle', items: [] });
const loading = <T>(): Column<T> => ({ state: 'loading', items: [] });

/**
 * "Choose economic activity" dialog: search or browse the active SCIAN version and return the
 * chosen six-digit class with its full details. Only active classes of the active version can be
 * returned. The dialog never preloads the catalog: each column is read when its parent is chosen.
 */
@Component({
  selector: 'mifosx-industry-class-picker-dialog',
  templateUrl: './industry-class-picker-dialog.component.html',
  styleUrl: './industry-class-picker-dialog.component.scss',
  imports: [
    ReactiveFormsModule,
    CdkVirtualScrollViewport,
    CdkFixedSizeVirtualScroll,
    CdkVirtualForOf,
    MatButton,
    MatIconButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatProgressSpinner,
    FaIconComponent,
    TranslatePipe,
    RiskBadgeComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown)': 'onHostKeydown($event)'
  }
})
export class IndustryClassPickerDialogComponent {
  private readonly data = inject<IndustryClassPickerData | null>(MAT_DIALOG_DATA, { optional: true }) ?? {};
  private readonly ref = inject<MatDialogRef<IndustryClassPickerDialogComponent, IndustryClass>>(MatDialogRef);
  private readonly catalog = inject(IndustryCatalogService);
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests: (Subscription | undefined)[] = [];

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly viewport = viewChild(CdkVirtualScrollViewport);

  readonly queryLength = SEARCH_QUERY_LENGTH;
  readonly rowHeight = SEARCH_ROW_HEIGHT;
  readonly nodeCode = nodeCode;
  readonly groupNumber = economicGroupNumber;
  readonly query = new FormControl('', { nonNullable: true });

  readonly mode = signal<Mode>('browse');
  readonly metadata = signal<CatalogMetadata | null>(null);
  readonly catalogState = signal<LoadState>('loading');
  readonly catalogError = signal<CatalogFailure | null>(null);
  readonly sectorGroups = signal<SectorGroup[]>([]);
  readonly subsectors = signal<Column<IndustryNode>>(idle());
  readonly ramas = signal<Column<IndustryNode>>(idle());
  readonly classGroups = signal<Column<SubramaClasses>>(idle());
  readonly sector = signal<IndustrySector | null>(null);
  readonly subsector = signal<IndustryNode | null>(null);
  readonly rama = signal<IndustryNode | null>(null);
  /** Code of the class marked in the list; its details are read before it can be used. */
  readonly chosenCode = signal<string | null>(null);
  readonly chosen = signal<IndustryClass | null>(null);
  readonly chosenState = signal<LoadState>('idle');
  readonly chosenError = signal<CatalogFailure | null>(null);
  readonly popular = signal<IndustryClass[]>([]);
  /** A saved class that can no longer be chosen; it is shown, never replaced silently. */
  readonly unavailableSelection = signal<IndustryClass | null>(null);
  readonly search = signal<SearchState>({ state: 'idle', query: '' });
  readonly activeResult = signal(-1);

  readonly subtitleCount = computed(() => {
    const metadata = this.metadata();
    return metadata ? new Intl.NumberFormat(this.locale()).format(metadata.activeEntries) : '';
  });
  readonly results = computed(() => this.search().result?.items ?? []);
  readonly canConfirm = computed(() => this.chosenState() === 'ready' && isSelectable(this.chosen(), this.metadata()));
  readonly footerPath = computed(() => {
    const selected = this.chosen();
    if (!selected) return [];
    const sector = pathNode(selected, 'SECTOR');
    const subsector = pathNode(selected, 'SUBSECTOR');
    return [
      this.translate.instant('labels.economicActivity.groups.' + selected.economicGroup),
      sector ? `${nodeCode(sector)} ${sector.name}` : null,
      subsector ? `${subsector.code} ${subsector.name}` : null
    ].filter((part): part is string => !!part);
  });
  readonly activeDescendant = computed(() => {
    const index = this.activeResult();
    return this.mode() === 'search' && index >= 0 && index < this.results().length ? this.resultId(index) : null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.cancelFrom(SUBSECTORS));
    this.loadCatalog();
    this.query.valueChanges
      .pipe(
        tap((text) => {
          if (text.trim()) this.mode.set('search');
        }),
        debounceTime(SEARCH_DEBOUNCE_MS),
        switchMap((text) => this.runSearch(text)),
        takeUntilDestroyed()
      )
      .subscribe((state) => {
        this.search.set(state);
        this.activeResult.set(state.result?.items.length ? 0 : -1);
      });
  }

  /** Opens the picker: about 1200 × 760 px on desktop, full screen on small screens. */
  static open(dialog: MatDialog, breakpoints: BreakpointObserver, data: IndustryClassPickerData = {}) {
    const fullScreen = breakpoints.isMatched('(width < 960px)');
    const config: MatDialogConfig<IndustryClassPickerData> = {
      data,
      width: fullScreen ? '100vw' : 'min(1200px, calc(100vw - 32px))',
      height: fullScreen ? '100dvh' : 'min(760px, calc(100dvh - 32px))',
      maxWidth: '100vw',
      maxHeight: '100dvh',
      panelClass: fullScreen ? [
            'industry-class-picker-panel',
            'industry-class-picker-fullscreen'
          ] : 'industry-class-picker-panel',
      backdropClass: 'industry-class-picker-backdrop',
      ariaLabelledBy: 'industry-class-picker-title',
      autoFocus: '#industry-class-search',
      restoreFocus: true
    };
    return dialog.open<IndustryClassPickerDialogComponent, IndustryClassPickerData, IndustryClass>(
      IndustryClassPickerDialogComponent,
      config
    );
  }

  retryCatalog(): void {
    this.loadCatalog();
  }

  setMode(mode: Mode): void {
    this.mode.set(mode);
    const selected = this.chosen();
    if (mode === 'browse' && selected && !this.treeShows(selected.code)) {
      this.reveal(selected);
    }
  }

  selectSector(sector: IndustrySector): void {
    const metadata = this.metadata();
    if (!metadata) return;
    this.sector.set(sector);
    this.subsector.set(null);
    this.rama.set(null);
    this.clearChoice();
    this.subsectors.set(loading());
    this.ramas.set(idle());
    this.classGroups.set(idle());
    this.request(
      SUBSECTORS,
      this.catalog.getChildren(sector.code, metadata),
      (children) => {
        this.subsectors.set({ state: 'ready', items: children.nodes });
        this.showColumn(1);
      },
      (failure) => this.subsectors.set({ state: 'failed', items: [], failure })
    );
  }

  selectSubsector(node: IndustryNode): void {
    const metadata = this.metadata();
    if (!metadata) return;
    this.subsector.set(node);
    this.rama.set(null);
    this.clearChoice();
    this.ramas.set(loading());
    this.classGroups.set(idle());
    this.request(
      RAMAS,
      this.catalog.getChildren(node.code, metadata),
      (children) => {
        this.ramas.set({ state: 'ready', items: children.nodes });
        this.showColumn(2);
      },
      (failure) => this.ramas.set({ state: 'failed', items: [], failure })
    );
  }

  selectRama(node: IndustryNode): void {
    const metadata = this.metadata();
    if (!metadata) return;
    this.rama.set(node);
    this.clearChoice();
    this.classGroups.set(loading());
    this.request(
      CLASSES,
      this.catalog.getChildren(node.code, metadata),
      (children) => {
        this.classGroups.set({ state: 'ready', items: children.subramas });
        this.showColumn(3);
      },
      (failure) => this.classGroups.set({ state: 'failed', items: [], failure })
    );
  }

  /** Marks a class of the Clase column and reads its full details and hierarchy. */
  chooseNode(node: IndustryNode): void {
    if (node.level !== 'CLASE' || node.code.length !== SCIAN_CLASS_DIGITS) return;
    if (this.chosenCode() === node.code && this.chosenState() !== 'failed') return;
    this.chosenCode.set(node.code);
    this.chosen.set(null);
    this.chosenError.set(null);
    this.chosenState.set('loading');
    this.request(
      DETAILS,
      this.catalog.getClassByCode(node.code),
      (details) => {
        // The catalog may have changed since the column was read; never accept another class.
        if (details.id !== node.id || !isSelectable(details, this.metadata())) {
          this.chosenError.set('notFound');
          this.chosenState.set('failed');
          return;
        }
        this.chosen.set(details);
        this.chosenState.set('ready');
      },
      (failure) => {
        this.chosenError.set(failure);
        this.chosenState.set('failed');
      }
    );
  }

  /** Uses a class that already carries its details: a search result or a popular shortcut. */
  chooseClass(selected: IndustryClass): void {
    if (!isSelectable(selected, this.metadata())) return;
    this.cancelFrom(DETAILS);
    this.chosenCode.set(selected.code);
    this.chosen.set(selected);
    this.chosenError.set(null);
    this.chosenState.set('ready');
  }

  choosePopular(selected: IndustryClass): void {
    this.chooseClass(selected);
    if (this.mode() === 'browse' && !this.treeShows(selected.code)) this.reveal(selected);
  }

  retryColumn(level: number): void {
    const parent = [
      this.sector(),
      this.subsector(),
      this.rama()
    ][level];
    if (!parent) return;
    if (level === SUBSECTORS) this.selectSector(parent as IndustrySector);
    if (level === RAMAS) this.selectSubsector(parent as IndustryNode);
    if (level === CLASSES) this.selectRama(parent as IndustryNode);
  }

  confirm(): void {
    if (this.canConfirm()) this.ref.close(this.chosen()!);
  }

  cancel(): void {
    this.ref.close();
  }

  highlight(text: string, code = false) {
    return highlightSegments(text, this.search().query, code);
  }

  readonly trackResult = (_: number, result: IndustryClass) => result.id;

  resultId(index: number): string {
    return `industry-class-result-${index}`;
  }

  resultPath(result: IndustryClass): string {
    return [
      'SECTOR',
      'SUBSECTOR',
      'RAMA'
    ]
      .map((level) => pathNode(result, level as 'SECTOR'))
      .filter((node) => !!node)
      .map((node) => `${nodeCode(node)} ${node!.name}`)
      .join(' › ');
  }

  /** Roving tab stop of a column: the selected entry, or the first one. */
  isTabStop(column: number, code: string): boolean {
    const selected = [
      this.sector()?.code,
      this.subsector()?.code,
      this.rama()?.code,
      this.chosenCode()
    ][column];
    const codes = this.columnCodes(column);
    return selected && codes.includes(selected) ? selected === code : codes[0] === code;
  }

  /** Arrow keys move inside and between the columns; Enter and Space open or pick an entry. */
  onColumnKeydown(event: KeyboardEvent): void {
    const option = (event.target as HTMLElement).closest<HTMLElement>('[data-option]');
    const column = Number(option?.closest<HTMLElement>('[data-column]')?.dataset['column']);
    if (!option || Number.isNaN(column)) return;
    const options = this.columnOptions(column);
    const index = options.indexOf(option);
    const move = (target: HTMLElement | undefined) => {
      event.preventDefault();
      target?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        return move(options[Math.min(index + 1, options.length - 1)]);
      case 'ArrowUp':
        return move(options[Math.max(index - 1, 0)]);
      case 'Home':
        return move(options[0]);
      case 'End':
        return move(options[options.length - 1]);
      case 'ArrowLeft':
        return column > 0 ? move(this.preferredOption(column - 1)) : undefined;
      case 'ArrowRight': {
        const next = column < 3 && this.isCurrent(option) ? this.preferredOption(column + 1) : undefined;
        if (next) return move(next);
        if (column < 3) {
          event.preventDefault();
          option.click();
        }
        return;
      }
      case 'Enter':
      case ' ':
        event.preventDefault();
        option.click();
        return;
    }
  }

  /** Up and Down move through the search results from the search box; Enter picks one. */
  onSearchKeydown(event: KeyboardEvent): void {
    const results = this.results();
    if (this.mode() !== 'search' || !results.length) return;
    const index = this.activeResult();
    let next = index;
    if (event.key === 'ArrowDown') next = Math.min(index + 1, results.length - 1);
    else if (event.key === 'ArrowUp') next = Math.max(index - 1, 0);
    else if (event.key === 'Enter' && index >= 0) {
      event.preventDefault();
      this.chooseClass(results[index]);
      return;
    } else return;
    event.preventDefault();
    this.activeResult.set(next);
    this.viewport()?.scrollToIndex(next);
  }

  /** "/" focuses the search box from anywhere in the dialog except a text field. */
  onHostKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (event.key !== '/' || target.closest('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    this.searchInput()?.nativeElement.focus();
  }

  private loadCatalog(): void {
    this.catalogState.set('loading');
    this.catalogError.set(null);
    this.catalog
      .getMetadata()
      .pipe(
        switchMap((metadata) =>
          metadata.activeVersion
            ? this.catalog.getSectors(metadata).pipe(map((sectors) => ({ metadata, sectors })))
            : throwError(() => ({ status: 404, error: { userMessageGlobalisationCode: 'catalog.unavailable' } }))
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ metadata, sectors }) => {
          this.metadata.set(metadata);
          this.sectorGroups.set(groupSectors(sectors));
          this.catalogState.set('ready');
          this.restoreSelection(metadata);
          this.loadPopular(metadata);
        },
        error: (error) => {
          this.catalogError.set(catalogFailure(error));
          this.catalogState.set('failed');
        }
      });
  }

  /** Opens Explorar at the saved class, or explains why it can no longer be chosen. */
  private restoreSelection(metadata: CatalogMetadata): void {
    const selected = this.data.selected;
    if (!selected) return;
    if (!isSelectable(selected, metadata)) {
      this.unavailableSelection.set(selected);
      return;
    }
    this.chooseClass(selected);
    this.reveal(selected);
  }

  /** The optional BE-02 shortcuts; any failure hides them without affecting the catalog. */
  private loadPopular(metadata: CatalogMetadata): void {
    this.catalog
      .getPopularClasses(3)
      .pipe(
        map((popular) => (popular.items ?? []).filter((item) => isSelectable(item, metadata)).slice(0, 3)),
        catchError(() => of([] as IndustryClass[])),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((items) => this.popular.set(items));
  }

  /** Loads the three columns above a class in parallel and marks its path. */
  private reveal(selected: IndustryClass): void {
    const metadata = this.metadata();
    const [
      sector,
      subsector,
      rama
    ] = [
      'SECTOR',
      'SUBSECTOR',
      'RAMA'
    ].map((level) => pathNode(selected, level as 'SECTOR'));
    const sectorEntry = this.sectorGroups()
      .flatMap((group) => group.sectors)
      .find((entry) => entry.id === sector?.id || entry.code === sector?.code);
    if (!metadata || !sectorEntry || !subsector || !rama) return;
    this.sector.set(sectorEntry);
    this.subsector.set(null);
    this.rama.set(null);
    this.subsectors.set(loading());
    this.ramas.set(loading());
    this.classGroups.set(loading());
    this.request(
      SUBSECTORS,
      forkJoin([
        this.catalog.getChildren(sectorEntry.code, metadata),
        this.catalog.getChildren(subsector.code, metadata),
        this.catalog.getChildren(rama.code, metadata)
      ]),
      ([
        subsectors,
        ramas,
        classes
      ]) => {
        this.subsectors.set({ state: 'ready', items: subsectors.nodes });
        this.ramas.set({ state: 'ready', items: ramas.nodes });
        this.classGroups.set({ state: 'ready', items: classes.subramas });
        this.subsector.set(subsectors.nodes.find((node) => node.code === subsector.code) ?? null);
        this.rama.set(ramas.nodes.find((node) => node.code === rama.code) ?? null);
        this.chosenCode.set(selected.code);
        this.scrollChosenIntoView();
      },
      (failure) => {
        this.subsectors.set({ state: 'failed', items: [], failure });
        this.ramas.set(idle());
        this.classGroups.set(idle());
      }
    );
  }

  private runSearch(text: string): Observable<SearchState> {
    const query = text.trim();
    if (!query) return of({ state: 'idle', query });
    const problem = searchQueryProblem(query, SCIAN_CLASS_DIGITS);
    if (problem) return of({ state: 'problem', query, problem });
    this.search.set({ state: 'loading', query, result: this.search().result });
    return this.catalog.searchClasses(query, INDUSTRY_SEARCH_LIMIT).pipe(
      map((result): SearchState => ({ state: 'ready', query, result })),
      catchError((error) => of<SearchState>({ state: 'failed', query, failure: catalogFailure(error) }))
    );
  }

  private request<T>(
    level: number,
    source: Observable<T>,
    next: (value: T) => void,
    fail: (failure: CatalogFailure) => void
  ) {
    this.cancelFrom(level);
    this.requests[level] = source.subscribe({ next, error: (error) => fail(catalogFailure(error)) });
  }

  /** Cancels the outstanding request of a level and of every level below it. */
  private cancelFrom(level: number): void {
    for (let slot = level; slot <= DETAILS; slot++) {
      this.requests[slot]?.unsubscribe();
      this.requests[slot] = undefined;
    }
  }

  private clearChoice(): void {
    this.cancelFrom(DETAILS);
    this.chosenCode.set(null);
    this.chosen.set(null);
    this.chosenError.set(null);
    this.chosenState.set('idle');
  }

  private treeShows(code: string): boolean {
    return this.classGroups().items.some((group) => group.classes.some((node) => node.code === code));
  }

  private columnCodes(column: number): string[] {
    if (column === 0) return this.sectorGroups().flatMap((group) => group.sectors.map((sector) => sector.code));
    if (column === 1) return this.subsectors().items.map((node) => node.code);
    if (column === 2) return this.ramas().items.map((node) => node.code);
    return this.classGroups().items.flatMap((group) => group.classes.map((node) => node.code));
  }

  private columnOptions(column: number): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(`[data-column="${column}"] [data-option]`));
  }

  private preferredOption(column: number): HTMLElement | undefined {
    const options = this.columnOptions(column);
    return options.find((option) => option.tabIndex === 0) ?? options[0];
  }

  private isCurrent(option: HTMLElement): boolean {
    return option.getAttribute('aria-selected') === 'true' || option.getAttribute('aria-checked') === 'true';
  }

  /** On narrow screens the columns scroll sideways; bring the newly filled one into view. */
  private showColumn(column: number): void {
    setTimeout(() =>
      this.host.nativeElement
        .querySelector<HTMLElement>(`[data-column="${column}"]`)
        ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    );
  }

  private scrollChosenIntoView(): void {
    setTimeout(() =>
      this.host.nativeElement
        .querySelector<HTMLElement>('[data-column="3"] [aria-checked="true"]')
        ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    );
  }

  private locale(): string {
    const language = this.translate.currentLang || this.translate.defaultLang;
    try {
      return language && Intl.NumberFormat.supportedLocalesOf([language]).length ? language : 'en-US';
    } catch {
      return 'en-US';
    }
  }
}
