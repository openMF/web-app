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
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { debounceTime, map } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CurrencyEditor, CurrenciesData } from './currency-editor';
import { CurrencyUsageBarComponent } from './currency-usage-bar/currency-usage-bar.component';
import {
  CURRENCY_SORTS,
  CURRENCY_SORT_LABELS,
  CurrencySort,
  CurrencyUsage,
  FormattedAmount,
  OrganizationCurrency,
  SAMPLE_AMOUNTS,
  USAGE_FILTERS,
  USAGE_FILTER_LABELS,
  USAGE_KIND_ICONS,
  USAGE_KIND_LABELS,
  UsageFilter,
  UsageItem,
  UsageKind,
  inactiveCount,
  matchesCurrencySearch,
  matchesUsageFilter,
  sortCurrencies,
  usedKinds
} from './currency-presentation';

/** How long to wait after typing before filtering the cards. */
export const SEARCH_DEBOUNCE_MS = 200;

/** How many products of a kind the details panel lists before "Show more". */
export const ITEMS_SHOWN_PER_KIND = 5;

/** A currency card: the currency with its name, symbol, a sample amount and what uses it. */
export interface CurrencyCard {
  currency: OrganizationCurrency;
  name: string;
  symbol: string;
  sample: FormattedAmount;
  usage: CurrencyUsage;
}

/**
 * Currencies component.
 *
 * Shows the organization's currencies as cards, each with how it writes amounts and which products and
 * charges are set up in it. A panel beside the cards lists those products and charges, and removes a
 * currency after showing what still uses it.
 */
@Component({
  selector: 'mifosx-currencies',
  templateUrl: './currencies.component.html',
  styleUrls: ['./currencies.component.scss'],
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
export class CurrenciesComponent implements AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  readonly editor = inject(CurrencyEditor);

  readonly filters = USAGE_FILTERS;
  readonly filterLabels = USAGE_FILTER_LABELS;
  readonly sorts = CURRENCY_SORTS;
  readonly sortLabels = CURRENCY_SORT_LABELS;
  readonly kindLabels = USAGE_KIND_LABELS;
  readonly kindIcons = USAGE_KIND_ICONS;
  readonly sampleAmounts = SAMPLE_AMOUNTS;
  readonly itemsShown = ITEMS_SHOWN_PER_KIND;

  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly filterControl = new FormControl<UsageFilter>('ALL', { nonNullable: true });
  readonly sortControl = new FormControl<CurrencySort>('USAGE', { nonNullable: true });

  private readonly searchTerm = toSignal(
    this.searchControl.valueChanges.pipe(
      debounceTime(SEARCH_DEBOUNCE_MS),
      map((value) => value.trim())
    ),
    { initialValue: '' }
  );
  private readonly filter = toSignal(this.filterControl.valueChanges.pipe(map((filter) => filter ?? 'ALL')), {
    initialValue: this.filterControl.value
  });
  private readonly sort = toSignal(this.sortControl.valueChanges, { initialValue: this.sortControl.value });

  /** The code of the currency whose details are open. */
  readonly selectedCode = signal<string | null>(null);
  /** The kinds whose full list is shown in the details panel. */
  readonly expandedKinds = signal<ReadonlySet<UsageKind>>(new Set());

  /** Every card, before the search and filter. */
  private readonly allCards = computed<CurrencyCard[]>(() => {
    // Read the usage so the cards follow it once it arrives.
    this.editor.usage();
    return this.editor.selected().map((currency) => ({
      currency,
      name: this.editor.nameOf(currency),
      symbol: this.editor.symbolOf(currency),
      sample: this.editor.format(SAMPLE_AMOUNTS[1], currency),
      usage: this.editor.usageOf(currency.code)
    }));
  });

  /** Cards that match the search, before the usage filter, so the chips can count them. */
  private readonly searchedCards = computed(() => {
    const term = this.searchTerm();
    return this.allCards().filter((card) => matchesCurrencySearch(card.currency, card.name, card.symbol, term));
  });

  /** Whether the usage has been read, at least in part, so the "In use" filter means something. */
  readonly usageKnown = computed(() => !!this.editor.usage());

  /** The usage filter once it can be answered: unused currencies are only known once every list was read. */
  private readonly activeFilter = computed<UsageFilter>(() => {
    const filter = this.filter();
    return this.canFilterBy(filter) ? filter : 'ALL';
  });

  /** The cards shown, filtered and sorted. */
  readonly cards = computed<CurrencyCard[]>(() => {
    const filter = this.activeFilter();
    const shown = this.searchedCards().filter((card) => matchesUsageFilter(filter, card.usage));
    const byCode = new Map(
      shown.map((card) => [
        card.currency.code,
        card
      ])
    );
    return sortCurrencies(
      shown.map((card) => card.currency),
      this.sort(),
      (currency) => byCode.get(currency.code)?.name ?? currency.name,
      (code) => byCode.get(code)?.usage.total ?? 0
    ).map((currency) => byCode.get(currency.code) as CurrencyCard);
  });

  readonly filterCounts = computed<Record<UsageFilter, number>>(() => {
    const cards = this.searchedCards();
    return {
      ALL: cards.length,
      IN_USE: cards.filter((card) => card.usage.total > 0).length,
      NOT_USED: cards.filter((card) => card.usage.total === 0).length
    };
  });

  /** The figures at the top: currencies, how many are used, and how many products and charges use them. */
  readonly totals = computed(() => {
    const cards = this.allCards();
    const inUse = cards.filter((card) => card.usage.total > 0).length;
    return {
      currencies: cards.length,
      inUse,
      notUsed: cards.length - inUse,
      products: cards.reduce((sum, card) => sum + card.usage.total, 0)
    };
  });

  /** The card whose details are open; none once its currency has been removed. */
  readonly selectedCard = computed(() => {
    const code = this.selectedCode();
    return code ? (this.allCards().find((card) => card.currency.code === code) ?? null) : null;
  });

  /** The kinds that use the selected currency. */
  readonly selectedKinds = computed(() => {
    const card = this.selectedCard();
    return card ? usedKinds(card.usage) : [];
  });

  readonly selectedInactive = computed(() => {
    const card = this.selectedCard();
    return card ? inactiveCount(card.usage) : 0;
  });

  readonly hasFilters = computed(() => !!this.searchTerm() || this.activeFilter() !== 'ALL');

  /* Reference of add/edit button */
  @ViewChild('buttonAddEdit') buttonAddEdit: ElementRef<any>;
  /* Template for popover on add/edit button */
  @ViewChild('templateButtonAddEdit') templateButtonAddEdit: TemplateRef<any>;
  /* Reference of the currency cards */
  @ViewChild('tableCurrencies') tableCurrencies: ElementRef<any>;
  /* Template for popover on the currency cards */
  @ViewChild('templateTableCurrencies') templateTableCurrencies: TemplateRef<any>;

  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { currencies: CurrenciesData }) => {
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

  /** Whether enough of the usage has been read to answer a usage filter. */
  canFilterBy(filter: UsageFilter): boolean {
    return filter === 'ALL' || (filter === 'NOT_USED' ? this.editor.usageComplete() : this.usageKnown());
  }

  /** Opens the details of a currency, or closes them when they are already open. */
  toggleDetails(code: string): void {
    if (this.selectedCode() === code) {
      this.closeDetails();
      return;
    }
    this.selectedCode.set(code);
    this.expandedKinds.set(new Set());
  }

  closeDetails(): void {
    this.selectedCode.set(null);
  }

  clearFilters(): void {
    this.searchControl.setValue('');
    this.filterControl.setValue('ALL');
  }

  /** The products of a kind to list: the first few, or all of them once expanded. */
  itemsOf(card: CurrencyCard, kind: UsageKind): UsageItem[] {
    const items = card.usage.byKind[kind];
    return this.expandedKinds().has(kind) ? items : items.slice(0, ITEMS_SHOWN_PER_KIND);
  }

  isExpanded(kind: UsageKind): boolean {
    return this.expandedKinds().has(kind);
  }

  toggleKind(kind: UsageKind): void {
    const next = new Set(this.expandedKinds());
    if (next.has(kind)) {
      next.delete(kind);
    } else {
      next.add(kind);
    }
    this.expandedKinds.set(next);
  }

  formatSample(amount: number, currency: OrganizationCurrency): FormattedAmount {
    return this.editor.format(amount, currency);
  }

  /** Removes a currency, after the dialog shows what still uses it. */
  remove(card: CurrencyCard): void {
    this.editor.remove(card.currency);
  }

  /**
   * Popover function
   * @param template TemplateRef<any>.
   * @param target HTMLElement | ElementRef<any>.
   * @param position String.
   * @param backdrop Boolean.
   */
  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showCurrencyPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonAddEdit, this.buttonAddEdit.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showCurrencyList) {
      setTimeout(() => {
        this.showPopover(this.templateTableCurrencies, this.tableCurrencies.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Add currency page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showCurrencyPage = false;
    this.configurationWizardService.showCurrencyList = false;
    this.configurationWizardService.showCurrencyForm = true;
    this.router.navigate(['/organization/currencies/manage']);
  }

  /**
   * Previous Step (Add/edit Currency) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showCurrencyPage = false;
    this.configurationWizardService.showCurrencyList = false;
    this.configurationWizardService.showAddEditCurrency = true;
    this.router.navigate(['/organization']);
  }
}
