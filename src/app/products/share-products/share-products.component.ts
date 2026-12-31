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
  Injector,
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DecimalPipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatPaginator } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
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
import { ActivatedRoute, Router } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { ProductsService } from '../products.service';
import {
  ALL,
  EnumOption,
  SHARE_PRODUCT_FEATURE_LABELS,
  ShareMarketPrice,
  ShareProduct,
  ShareProductCharge,
  ShareProductFeatureFilter,
  accountingRuleLabel,
  hasFeature,
  isFlatCharge,
  matchesSearch,
  periodDays,
  singlePeriodLabel
} from './share-product-presentation';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Where the details panel moves below the table, as in the stylesheet. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1100px)';

/** A product with what the table shows and filters by, in the language of the page. */
interface ShareProductRow {
  product: ShareProduct;
  currency: string;
  unitPrice: string;
  totalShares: string;
  /** Shares to be issued, when they are not all of them. */
  sharesToIssue: string;
  capitalValue: string;
  sharesPerClient: string;
  /** Shares a client gets unless told otherwise, when the limits leave a choice. */
  defaultShares: string;
  lockIn: string;
  /** ID of the accounting rule, to filter by, as its label changes with the language. */
  accountingRuleId: string;
  accountingRule: string;
  searchText: string;
}

/** A titled group of facts in the details panel. */
interface DetailSection {
  title: string;
  items: { label: string; value: string }[];
}

/** What only the product itself returns, not the list. */
interface ShareProductExtras {
  marketPrice: ShareMarketPrice[];
  charges: ShareProductCharge[];
}

/** No currency or accounting rule filter. Not ALL, which is the code of the Albanian lek. */
const ANY = '';

/**
 * Share Products component.
 *
 * Shows the share products with a search, filters, and a panel with the terms, the market prices
 * and the charges of the selected product.
 */
@Component({
  selector: 'mifosx-share-products',
  templateUrl: './share-products.component.html',
  styleUrls: ['./share-products.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTooltip,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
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
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatPaginator
  ],
  providers: [
    DateFormatPipe,
    DecimalPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ShareProductsComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private popoverService = inject(PopoverService);
  private productsService = inject(ProductsService);
  private dateFormatPipe = inject(DateFormatPipe);
  private decimalPipe = inject(DecimalPipe);
  private formatNumberPipe = inject(FormatNumberPipe);
  private translateService = inject(TranslateService);
  private breakpointObserver = inject(BreakpointObserver);
  private injector = inject(Injector);
  configurationWizardService = inject(ConfigurationWizardService);

  readonly any = ANY;
  readonly features: ShareProductFeatureFilter[] = [
    'ALL',
    'LOCK_IN',
    'INACTIVE_DIVIDENDS'
  ];
  readonly featureLabels = SHARE_PRODUCT_FEATURE_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly featureControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly currencyControl = new FormControl<string>(ANY, { nonNullable: true });
  readonly accountingControl = new FormControl<string>(ANY, { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly feature = this.filterValue(this.featureControl, ALL);
  private readonly currency = this.filterValue(this.currencyControl, ANY);
  private readonly accounting = this.filterValue(this.accountingControl, ANY);

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Share products, from the route resolver. */
  readonly products = toSignal(
    this.route.data.pipe(map((data) => (data['shareProducts']?.pageItems ?? []) as ShareProduct[])),
    {
      initialValue: [] as ShareProduct[]
    }
  );

  /** Share products that Fineract counts, which can be more than were loaded. */
  readonly total = toSignal(
    this.route.data.pipe(
      map((data) =>
        Math.max(data['shareProducts']?.totalFilteredRecords ?? 0, data['shareProducts']?.pageItems?.length ?? 0)
      )
    ),
    { initialValue: 0 }
  );

  /** ID of the product shown in the details panel. */
  readonly selectedId = signal<number | null>(null);

  /** Market prices and charges of the selected product, which only the product itself returns. */
  readonly extras = signal<ShareProductExtras | null>(null);
  readonly extrasLoading = signal(false);
  readonly extrasFailed = signal(false);
  private readonly loadedExtras = new Map<number, ShareProductExtras>();
  private extrasRequest?: Subscription;

  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

  /** Columns to be displayed. The details panel takes the place of what it repeats, so the others fit. */
  readonly displayedColumns = computed(() => {
    const panelOpen = !!this.selectedRow();
    return [
      'name',
      'unitPrice',
      'totalShares',
      ...(panelOpen ? [] : ['capitalValue']),
      'sharesPerClient',
      'lockIn',
      ...(panelOpen ? [] : ['accountingRule']),
      'actions'
    ];
  });

  private readonly rows = computed(() => {
    this.language();
    return this.products().map((product) => this.toRow(product));
  });

  readonly selectedRow = computed(() => this.rows().find((row) => row.product.id === this.selectedId()) ?? null);

  /** What the details panel lists for the selected product. */
  readonly details = computed(() => {
    const row = this.selectedRow();
    return row ? this.toDetails(row) : [];
  });

  /** Market prices of the selected product, oldest first. */
  readonly marketPrices = computed(() => {
    this.language();
    const currency = this.selectedRow()?.currency ?? '';
    return [...(this.extras()?.marketPrice ?? [])]
      .sort((a, b) => this.dateOrder(a.fromDate) - this.dateOrder(b.fromDate))
      .map((price) => ({
        fromDate: this.dateFormatPipe.transform(price.fromDate),
        value: this.withCurrency(this.amount(price.shareValue), currency)
      }));
  });

  /** Charges of the selected product. */
  readonly charges = computed(() => {
    this.language();
    return (this.extras()?.charges ?? []).map((charge) => ({
      id: charge.id,
      name: charge.name,
      time: this.catalog(charge.chargeTimeType?.value),
      amount: isFlatCharge(charge)
        ? this.withCurrency(this.amount(charge.amount), charge.currency?.code ?? '')
        : this.percent(charge.amount)
    }));
  });

  /** Currencies and accounting rules to filter by. */
  readonly currencies = computed(() => this.distinct((row) => row.currency));
  readonly accountingRules = computed(() =>
    this.distinct((row) => row.accountingRuleId)
      .map((id) => ({ id, label: this.rows().find((row) => row.accountingRuleId === id).accountingRule }))
      .sort((a, b) => a.label.localeCompare(b.label))
  );

  /** Products that match every filter but the feature. */
  private readonly searched = computed(() =>
    this.rows().filter(
      (row) =>
        matchesSearch(row.searchText, this.search()) &&
        (this.currency() === ANY || row.currency === this.currency()) &&
        (this.accounting() === ANY || row.accountingRuleId === this.accounting())
    )
  );

  /** Products with each feature, among those that match the other filters. */
  readonly featureCounts = computed(
    () =>
      new Map(
        this.features.map((feature) => [
          feature,
          this.searched().filter((row) => hasFeature(row.product, feature)).length
        ])
      )
  );

  /** Products shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter((row) => hasFeature(row.product, this.feature() as ShareProductFeatureFilter))
  );

  readonly dataSource = new MatTableDataSource<ShareProductRow>([]);

  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create share product button */
  @ViewChild('buttonCreateShareProduct') buttonCreateShareProduct: ElementRef<any>;
  /* Template for popover on create share product button */
  @ViewChild('templateButtonCreateShareProduct') templateButtonCreateShareProduct: TemplateRef<any>;
  /* Reference of share products table */
  @ViewChild('shareProductsTable') shareProductsTable: ElementRef<any>;
  /* Template for popover on share products table */
  @ViewChild('templateShareProductsTable') templateShareProductsTable: TemplateRef<any>;

  constructor() {
    effect(() => {
      this.dataSource.data = this.filtered();
      this.dataSource.paginator?.firstPage();
    });
  }

  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: ShareProductRow, column: string): string | number => {
      const product = row.product;
      switch (column) {
        case 'unitPrice':
          return product.unitPrice ?? 0;
        case 'totalShares':
          return product.totalShares ?? 0;
        case 'capitalValue':
          return product.shareCapital ?? 0;
        case 'sharesPerClient':
          return product.minimumShares ?? product.nominalShares ?? 0;
        case 'lockIn':
          return periodDays(product.lockinPeriod, product.lockPeriodTypeEnum);
        case 'accountingRule':
          return row.accountingRule.toLowerCase();
        default:
          return (product.name ?? '').toLowerCase();
      }
    };
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() ||
      this.featureControl.value !== ALL ||
      this.currencyControl.value !== ANY ||
      this.accountingControl.value !== ANY
    );
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.featureControl.setValue(ALL);
    this.currencyControl.setValue(ANY);
    this.accountingControl.setValue(ANY);
  }

  /**
   * Shows the terms of a product, or hides them when they are already shown.
   * @param id ID of the product.
   */
  toggleDetails(id: number): void {
    if (this.selectedId() === id) {
      this.closeDetails();
      return;
    }
    this.selectedId.set(id);
    this.loadExtras(id);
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

  /** Hides the details panel. */
  closeDetails(): void {
    this.extrasRequest?.unsubscribe();
    this.selectedId.set(null);
    this.extras.set(null);
    this.extrasLoading.set(false);
    this.extrasFailed.set(false);
  }

  /**
   * Loads the market prices and charges of a product, once.
   * @param id ID of the product.
   */
  loadExtras(id: number): void {
    // A request still in flight for another product must not fill this panel.
    this.extrasRequest?.unsubscribe();
    this.extrasFailed.set(false);
    const loaded = this.loadedExtras.get(id);
    this.extras.set(loaded ?? null);
    this.extrasLoading.set(!loaded);
    if (loaded) {
      return;
    }
    this.extrasRequest = this.productsService
      .getShareProduct(String(id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product: ShareProduct) => {
          const extras = { marketPrice: product?.marketPrice ?? [], charges: product?.charges ?? [] };
          this.loadedExtras.set(id, extras);
          this.extras.set(extras);
          this.extrasLoading.set(false);
        },
        error: () => {
          // The error handler shows the error. The panel offers to try again.
          this.extrasLoading.set(false);
          this.extrasFailed.set(true);
        }
      });
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showShareProductsPage) {
      setTimeout(() => {
        this.showPopover(
          this.templateButtonCreateShareProduct,
          this.buttonCreateShareProduct.nativeElement,
          'bottom',
          true
        );
      });
    }

    if (this.configurationWizardService.showShareProductsList) {
      setTimeout(() => {
        this.showPopover(this.templateShareProductsTable, this.shareProductsTable.nativeElement, 'top', true);
      });
    }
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
   * Next Step (Fixed Deposit Products - Products Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showShareProductsPage = false;
    this.configurationWizardService.showShareProductsList = false;
    this.configurationWizardService.showFixedDepositProducts = true;
    this.router.navigate(['/products']);
  }

  /**
   * Previous Step (Share Products - Products Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showShareProductsPage = false;
    this.configurationWizardService.showShareProductsList = false;
    this.configurationWizardService.showShareProducts = true;
    this.router.navigate(['/products']);
  }

  private toRow(product: ShareProduct): ShareProductRow {
    const currency = product.currency?.code ?? '';
    const accountingRule = accountingRuleLabel(product);
    // Fineract applies no limit that a product leaves unset.
    const limits = this.range(this.count(product.minimumShares), this.count(product.maximumShares));
    const defaultShares = this.count(product.nominalShares);
    return {
      product,
      currency,
      unitPrice: this.withCurrency(this.amount(product.unitPrice), currency),
      totalShares: this.count(product.totalShares),
      sharesToIssue: product.totalSharesIssued === product.totalShares ? '' : this.count(product.totalSharesIssued),
      capitalValue: this.withCurrency(this.amount(product.shareCapital), currency),
      sharesPerClient: limits,
      // One limit for both leaves no other number.
      defaultShares: product.minimumShares && product.minimumShares === product.maximumShares ? '' : defaultShares,
      lockIn: this.term(product.lockinPeriod, product.lockPeriodTypeEnum),
      accountingRuleId: String(product.accountingRule?.id ?? ''),
      accountingRule: accountingRule
        ? this.translateService.instant(accountingRule)
        : this.catalog(product.accountingRule?.value),
      searchText: [
        product.name,
        product.shortName,
        product.description,
        currency,
        product.currency?.name
      ].join(' ')
    };
  }

  private toDetails(row: ShareProductRow): DetailSection[] {
    const product = row.product;
    const sections: DetailSection[] = [
      {
        title: 'labels.heading.Terms',
        items: [
          { label: 'labels.inputs.Nominal/Unit Price', value: row.unitPrice },
          { label: 'labels.inputs.Total Number of Shares', value: row.totalShares },
          { label: 'labels.inputs.Shares to be Issued', value: this.count(product.totalSharesIssued) },
          { label: 'labels.inputs.Capital Value', value: row.capitalValue }
        ]
      },
      {
        title: 'labels.heading.Shares per Client',
        items: [
          { label: 'labels.inputs.Minimum Shares per Client', value: this.count(product.minimumShares) },
          { label: 'labels.inputs.Default Shares per Client', value: this.count(product.nominalShares) },
          { label: 'labels.inputs.Maximum Shares per Client', value: this.count(product.maximumShares) }
        ]
      },
      {
        title: 'labels.heading.Settings',
        items: [
          { label: 'labels.inputs.Currency', value: this.currencyName(product) },
          { label: 'labels.inputs.Lock-in Period', value: row.lockIn },
          {
            label: 'labels.inputs.Minimum Active Period',
            value: this.term(product.minimumActivePeriod, product.minimumActivePeriodForDividendsTypeEnum)
          },
          {
            label: 'labels.inputs.Allow dividends for inactive clients',
            value: this.yesNo(product.allowDividendCalculationForInactiveClients)
          },
          { label: 'labels.inputs.Accounting Rule', value: row.accountingRule }
        ]
      }
    ];
    // A product only has some of these, depending on its settings.
    return sections
      .map((section) => ({ ...section, items: section.items.filter((item) => !!item.value) }))
      .filter((section) => section.items.length > 0);
  }

  /** Number to sort a date by. Fineract returns dates as [year, month, day]. */
  private dateOrder(date: string | number[] | undefined): number {
    if (!Array.isArray(date)) {
      return date ? Date.parse(date) : 0;
    }
    const [
      year,
      month,
      day
    ] = date;
    return Date.UTC(year, month - 1, day);
  }

  /** A period, such as "1 Week" or "12 Months". */
  private term(count: number | null | undefined, type: EnumOption | null | undefined): string {
    if (!count) {
      return '';
    }
    const period = type?.value ?? '';
    const single = singlePeriodLabel(period);
    return count === 1 && single
      ? `1 ${this.translateService.instant(single)}`
      : `${count} ${this.catalog(period)}`.trim();
  }

  private currencyName(product: ShareProduct): string {
    const { code, name } = product.currency ?? {};
    return code && name ? `${name} (${code})` : (code ?? name ?? '');
  }

  private yesNo(value: boolean | null | undefined): string {
    return value == null ? '' : this.translateService.instant(value ? 'labels.buttons.Yes' : 'labels.buttons.No');
  }

  /**
   * Translates a value that Fineract returns in English. A value without a translation stays as it is.
   * @param value The value.
   */
  private catalog(value: string | null | undefined): string {
    if (!value) {
      return '';
    }
    const key = `labels.catalogs.${value}`;
    const translation = this.translateService.instant(key);
    return translation === key ? value : translation;
  }

  private amount(value: number | null | undefined): string {
    return this.formatNumberPipe.transform(value);
  }

  /** A number of shares, which are always whole. */
  private count(value: number | null | undefined): string {
    return this.formatNumberPipe.transform(value, '', 0);
  }

  private percent(value: number | null | undefined): string {
    return value == null ? '' : `${this.decimalPipe.transform(value, '1.0-6')}%`;
  }

  private withCurrency(amount: string, currency: string): string {
    return amount && `${amount} ${currency}`.trim();
  }

  /** Limits of a value, such as "10 – 500", one value when both are the same, or "Min 10" when there is one. */
  private range(min: string, max: string): string {
    if (min && max) {
      return min === max ? min : `${min} – ${max}`;
    }
    if (min) {
      return `${this.translateService.instant('labels.text.Min')} ${min}`;
    }
    return max && `${this.translateService.instant('labels.text.Max')} ${max}`;
  }

  private distinct(value: (row: ShareProductRow) => string): string[] {
    return [...new Set(this.rows().map(value))].filter((item) => !!item).sort();
  }

  /**
   * Value of a filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   * @param all Value that selects All.
   */
  private filterValue(control: FormControl<string>, all: string) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue(all);
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? all)), { initialValue: all });
  }
}
