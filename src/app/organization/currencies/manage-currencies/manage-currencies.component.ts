/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  TemplateRef,
  ViewChild,
  computed,
  inject
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { debounceTime, map } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../../configuration-wizard/configuration-wizard.service';
import { ContinueSetupDialogComponent } from '../../../configuration-wizard/continue-setup-dialog/continue-setup-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CurrencyEditor, CurrenciesData } from '../currency-editor';
import { CurrencyUsageBarComponent } from '../currency-usage-bar/currency-usage-bar.component';
import {
  LetterGroup,
  OrganizationCurrency,
  groupByLetter,
  matchesCurrencySearch,
  sortCurrencies,
  USAGE_KIND_LABELS
} from '../currency-presentation';

/** How long to wait after typing before filtering the catalog. */
export const CATALOG_SEARCH_DEBOUNCE_MS = 200;

/** Which currencies of the catalog to show. */
export type CatalogFilter = 'ALL' | 'SELECTED' | 'AVAILABLE';

export const CATALOG_FILTERS: CatalogFilter[] = [
  'ALL',
  'SELECTED',
  'AVAILABLE'
];

export const CATALOG_FILTER_LABELS: Record<CatalogFilter, string> = {
  ALL: 'labels.inputs.All',
  SELECTED: 'labels.inputs.Selected',
  AVAILABLE: 'cashExchange.available'
};

/** What the catalog is grouped and ordered by. */
export type CatalogGrouping = 'NAME' | 'CODE';

/** Every decimal places setting found in the catalog, as a filter; null shows them all. */
export type PlacesFilter = number | null;

/** A tile of the catalog. */
export interface CatalogTile {
  currency: OrganizationCurrency;
  name: string;
  symbol: string;
  selected: boolean;
  usageTotal: number;
}

/** A letter of the catalog with its tiles. */
export interface CatalogGroup {
  letter: string;
  tiles: CatalogTile[];
}

/**
 * Manage Currencies component.
 *
 * Every currency the organization may use, as a catalog grouped by letter with a letter index. A tile
 * adds its currency, or removes it after showing what still uses it. The organization's currencies stay
 * listed beside the catalog, and the last change can be undone.
 */
@Component({
  selector: 'mifosx-manage-currencies',
  templateUrl: './manage-currencies.component.html',
  styleUrls: ['./manage-currencies.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyUsageBarComponent,
    FaIconComponent,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatPrefix,
    MatTooltip
  ],
  providers: [CurrencyEditor],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageCurrenciesComponent implements AfterViewInit {
  private route = inject(ActivatedRoute);
  readonly dialog = inject(MatDialog);
  private router = inject(Router);
  protected configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly editor = inject(CurrencyEditor);

  readonly filters = CATALOG_FILTERS;
  readonly filterLabels = CATALOG_FILTER_LABELS;
  readonly kindLabels = USAGE_KIND_LABELS;

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly filterControl = new FormControl<CatalogFilter>('ALL', { nonNullable: true });
  readonly groupingControl = new FormControl<CatalogGrouping>('NAME', { nonNullable: true });
  readonly placesControl = new FormControl<PlacesFilter>(null);

  private readonly searchTerm = toSignal(
    this.searchControl.valueChanges.pipe(
      debounceTime(CATALOG_SEARCH_DEBOUNCE_MS),
      map((value) => value.trim())
    ),
    { initialValue: '' }
  );
  private readonly filter = toSignal(this.filterControl.valueChanges.pipe(map((filter) => filter ?? 'ALL')), {
    initialValue: this.filterControl.value
  });
  private readonly grouping = toSignal(this.groupingControl.valueChanges, {
    initialValue: this.groupingControl.value
  });
  private readonly places = toSignal(this.placesControl.valueChanges, { initialValue: this.placesControl.value });

  /** Every tile, before the search and filters. */
  private readonly allTiles = computed<CatalogTile[]>(() => {
    // Read the usage so the tiles follow it once it arrives.
    this.editor.usage();
    const selected = this.editor.selectedCodes();
    return this.editor.catalog().map((currency) => ({
      currency,
      name: this.editor.nameOf(currency),
      symbol: this.editor.symbolOf(currency),
      selected: selected.has(currency.code),
      usageTotal: this.editor.usageOf(currency.code).total
    }));
  });

  /** The decimal places settings found in the catalog, smallest first. */
  readonly placesOptions = computed(() =>
    [...new Set(this.editor.catalog().map((currency) => Number(currency.decimalPlaces)))]
      .filter((places) => Number.isFinite(places))
      .sort((a, b) => a - b)
  );

  /** Tiles that match the search and the decimal places, before the selection filter, so its chips can count. */
  private readonly searchedTiles = computed(() => {
    const term = this.searchTerm();
    const places = this.places();
    return this.allTiles().filter(
      (tile) =>
        matchesCurrencySearch(tile.currency, tile.name, tile.symbol, term) &&
        (places == null || Number(tile.currency.decimalPlaces) === places)
    );
  });

  readonly filterCounts = computed<Record<CatalogFilter, number>>(() => {
    const tiles = this.searchedTiles();
    const selected = tiles.filter((tile) => tile.selected).length;
    return { ALL: tiles.length, SELECTED: selected, AVAILABLE: tiles.length - selected };
  });

  /** The catalog shown, grouped by the first letter of the name or the code. */
  readonly groups = computed<CatalogGroup[]>(() => {
    const filter = this.filter();
    const tiles = this.searchedTiles().filter(
      (tile) => filter === 'ALL' || (filter === 'SELECTED' ? tile.selected : !tile.selected)
    );
    const byCode = new Map(
      tiles.map((tile) => [
        tile.currency.code,
        tile
      ])
    );
    const grouping = this.grouping();
    const sorted = sortCurrencies(
      tiles.map((tile) => tile.currency),
      grouping,
      (currency) => byCode.get(currency.code)?.name ?? currency.name,
      () => 0
    );
    return groupByLetter(sorted, (currency) =>
      grouping === 'CODE' ? currency.code : (byCode.get(currency.code)?.name ?? currency.name)
    ).map((group: LetterGroup) => ({
      letter: group.letter,
      tiles: group.currencies.map((currency) => byCode.get(currency.code) as CatalogTile)
    }));
  });

  /**
   * The letters of the index, each with whether any currency of the catalog shown starts with it. Names in
   * other scripts are grouped under '#', which is listed only when there are any.
   */
  readonly letters = computed(() => {
    const present = new Set(this.groups().map((group) => group.letter));
    const index = present.has('#') ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return index.split('').map((letter) => ({ letter, present: present.has(letter) }));
  });

  readonly shownCount = computed(() => this.groups().reduce((sum, group) => sum + group.tiles.length, 0));

  /** The organization's currencies, by name, for the list beside the catalog. */
  readonly selectedTiles = computed(() => {
    const tiles = this.allTiles();
    const byCode = new Map(
      tiles.map((tile) => [
        tile.currency.code,
        tile
      ])
    );
    return this.editor.selected().map(
      (currency) =>
        byCode.get(currency.code) ?? {
          currency,
          name: this.editor.nameOf(currency),
          symbol: this.editor.symbolOf(currency),
          selected: true,
          usageTotal: this.editor.usageOf(currency.code).total
        }
    );
  });

  readonly hasFilters = computed(() => !!this.searchTerm() || this.filter() !== 'ALL' || this.places() != null);

  @ViewChild('currencyFormRef') currencyFormRef: ElementRef<any>;
  @ViewChild('templateCurrencyFormRef') templateCurrencyFormRef: TemplateRef<any>;

  constructor() {
    this.route.parent.data.pipe(takeUntilDestroyed()).subscribe((data: { currencies: CurrenciesData }) => {
      this.editor.attach(data.currencies);
    });
    this.editor.loadUsage();
    // Clicking the selected chip clears the filter, which then selects All again.
    this.filterControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((filter) => {
      if (filter == null) {
        this.filterControl.setValue('ALL');
      }
    });
  }

  /** Whether a change is being saved. The next page would start from the list as it was before it. */
  isCommandRunning(): boolean {
    return this.editor.submitting();
  }

  /** Adds the currency of a tile, or removes it when the organization has it. */
  toggle(tile: CatalogTile): void {
    if (tile.selected) {
      this.editor.remove(tile.currency);
    } else {
      this.add(tile.currency);
    }
  }

  /** Adds a currency, and continues the setup wizard when it is open. */
  add(currency: OrganizationCurrency): void {
    this.editor.add(currency, () => {
      if (this.configurationWizardService.showCurrencyForm) {
        this.configurationWizardService.showCurrencyForm = false;
        this.openDialog();
      }
    });
  }

  remove(currency: OrganizationCurrency): void {
    this.editor.remove(currency);
  }

  clearFilters(): void {
    this.searchControl.setValue('');
    this.filterControl.setValue('ALL');
    this.placesControl.setValue(null);
  }

  /** Scrolls the catalog to the currencies of a letter. */
  jumpTo(letter: string): void {
    const group = this.host.nativeElement.querySelector<HTMLElement>(`[id="catalog-letter-${letter}"]`);
    group?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    group?.focus({ preventScroll: true });
  }

  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  ngAfterViewInit() {
    if (this.configurationWizardService.showCurrencyForm) {
      setTimeout(() => {
        this.showPopover(this.templateCurrencyFormRef, this.currencyFormRef.nativeElement, 'bottom', true);
      });
    }
  }

  nextStep() {
    this.configurationWizardService.showCurrencyForm = false;
    this.configurationWizardService.showCreateHoliday = true;
    this.router.navigate(['/organization']);
  }

  previousStep() {
    this.configurationWizardService.showCurrencyForm = false;
    this.configurationWizardService.showCurrencyList = true;
    this.router.navigate(['/organization/currencies']);
  }

  openDialog() {
    const continueSetupDialogRef = this.dialog.open(ContinueSetupDialogComponent, {
      data: {
        stepName: 'currency'
      }
    });
    continueSetupDialogRef.afterClosed().subscribe((response?: { step?: number }) => {
      if (!response) {
        return;
      }
      if (response.step === 1) {
        this.configurationWizardService.showCurrencyForm = false;
        this.router.navigate(['../'], { relativeTo: this.route });
      } else if (response.step === 2) {
        this.configurationWizardService.showCurrencyForm = true;
        this.router.routeReuseStrategy.shouldReuseRoute = () => false;
        this.router.onSameUrlNavigation = 'reload';
        this.router.navigate(['/organization/currencies/manage']);
      } else if (response.step === 3) {
        this.configurationWizardService.showCurrencyForm = false;
        this.configurationWizardService.showCreateHoliday = true;
        this.router.navigate(['/organization']);
      }
    });
  }
}
