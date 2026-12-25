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
  TemplateRef,
  ElementRef,
  Injector,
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
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';

/* Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { ProductsService } from '../products.service';
import {
  ALL,
  EnumOption,
  FIXED_DEPOSIT_FEATURE_LABELS,
  FixedDepositFeatureFilter,
  FixedDepositProduct,
  InterestRateChart,
  InterestRateChartSlab,
  accountingRuleLabel,
  hasFeature,
  matchesSearch,
  singlePeriodLabel,
  termDays
} from './fixed-deposit-product-presentation';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Screens on which the details panel is below the table, as the stylesheet lays it out. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1100px)';

/** A product with what the table shows and filters by, in the language of the page. */
interface FixedDepositProductRow {
  product: FixedDepositProduct;
  currency: string;
  depositAmount: string;
  depositAmountRange: string;
  depositPeriod: string;
  depositPeriodMultiples: string;
  lockIn: string;
  /** Stays the same in every language, so a selected filter still matches after the language changes. */
  accountingRuleKey: string;
  accountingRule: string;
  searchText: string;
}

/** A titled group of facts in the details panel. */
interface DetailSection {
  title: string;
  items: { label: string; value: string; limits?: string }[];
}

/** A rate of the interest rate chart, as the details panel shows it. */
interface ChartSlab {
  period: string;
  amount: string;
  rate: string;
  description: string;
}

/** An accounting rule to filter by. */
interface AccountingRuleOption {
  key: string;
  label: string;
}

/** No currency or accounting rule filter. Not ALL, which is the code of the Albanian lek. */
const ANY = '';

/**
 * Fixed Deposit Products component.
 *
 * Shows the fixed deposit products with a search, filters, and a panel with the terms and the
 * interest rate chart of the selected product.
 */
@Component({
  selector: 'mifosx-fixed-deposit-products',
  templateUrl: './fixed-deposit-products.component.html',
  styleUrls: ['./fixed-deposit-products.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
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
    MatTooltip,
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
export class FixedDepositProductsComponent implements OnInit, AfterViewInit {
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
  readonly features: FixedDepositFeatureFilter[] = [
    'ALL',
    'LOCK_IN',
    'PENAL_INTEREST'
  ];
  readonly featureLabels = FIXED_DEPOSIT_FEATURE_LABELS;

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

  /** Fixed deposit products, from the route resolver. */
  readonly products = toSignal(
    this.route.data.pipe(map((data) => (data['fixedDepositProducts'] ?? []) as FixedDepositProduct[])),
    { initialValue: [] as FixedDepositProduct[] }
  );

  /** ID of the product shown in the details panel. */
  readonly selectedId = signal<number | null>(null);

  /** Interest rate chart of the selected product, which only the product itself returns. */
  readonly chart = signal<InterestRateChart | null>(null);
  readonly chartLoading = signal(false);
  readonly chartFailed = signal(false);
  private readonly charts = new Map<number, InterestRateChart | null>();
  private chartRequest?: Subscription;

  /**
   * Columns to be displayed. The details panel takes the place of the accounting rule, which the stylesheet hides
   * while the panel is open. The columns stay the same, so the table keeps its rows, and the focused row its focus.
   */
  readonly displayedColumns = [
    'name',
    'depositAmount',
    'depositPeriod',
    'lockIn',
    'accountingRule',
    'actions'
  ];

  /** The details panel. */
  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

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

  /** Rates of the interest rate chart of the selected product. */
  readonly chartSlabs = computed(() => {
    this.language();
    return (this.chart()?.chartSlabs ?? []).map((slab) => this.toSlab(slab));
  });

  /** Start of the interest rate chart of the selected product. */
  readonly chartFromDate = computed(() => {
    this.language();
    return this.dateFormatPipe.transform(this.chart()?.fromDate);
  });

  /** Currencies and accounting rules to filter by. */
  readonly currencies = computed(() => this.distinct((row) => row.currency));
  readonly accountingRules = computed<AccountingRuleOption[]>(() => {
    const options = new Map<string, AccountingRuleOption>();
    this.rows()
      .filter((row) => !!row.accountingRuleKey)
      .forEach((row) => options.set(row.accountingRuleKey, { key: row.accountingRuleKey, label: row.accountingRule }));
    return [...options.values()].sort((a, b) => a.label.localeCompare(b.label));
  });

  /** Products that match every filter but the feature. */
  private readonly searched = computed(() =>
    this.rows().filter(
      (row) =>
        matchesSearch(row.searchText, this.search()) &&
        (this.currency() === ANY || row.currency === this.currency()) &&
        (this.accounting() === ANY || row.accountingRuleKey === this.accounting())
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
    this.searched().filter((row) => hasFeature(row.product, this.feature() as FixedDepositFeatureFilter))
  );

  readonly dataSource = new MatTableDataSource<FixedDepositProductRow>([]);

  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create fixed product button */
  @ViewChild('buttonCreateFixedProduct') buttonCreateFixedProduct: ElementRef<any>;
  /* Template for popover on create fixed product button */
  @ViewChild('templateButtonCreateFixedProduct') templateButtonCreateFixedProduct: TemplateRef<any>;
  /* Reference of fixed deposit products table */
  @ViewChild('fixedProductsTable') fixedProductsTable: ElementRef<any>;
  /* Template for popover on fixed deposit products table */
  @ViewChild('templateFixedProductsTable') templateFixedProductsTable: TemplateRef<any>;

  constructor() {
    effect(() => {
      this.dataSource.data = this.filtered();
      this.dataSource.paginator?.firstPage();
    });
  }

  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: FixedDepositProductRow, column: string): string | number => {
      const product = row.product;
      switch (column) {
        case 'depositAmount':
          return product.depositAmount ?? 0;
        case 'depositPeriod':
          return termDays(product.minDepositTerm, product.minDepositTermType);
        case 'lockIn':
          return termDays(product.lockinPeriodFrequency, product.lockinPeriodFrequencyType);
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
    this.loadChart(id);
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
    this.chartRequest?.unsubscribe();
    this.selectedId.set(null);
    this.chart.set(null);
    this.chartLoading.set(false);
    this.chartFailed.set(false);
  }

  /**
   * Loads the interest rate chart of a product, once.
   * @param id ID of the product.
   */
  loadChart(id: number): void {
    // A request still in flight for another product must not fill this panel.
    this.chartRequest?.unsubscribe();
    this.chartFailed.set(false);
    if (this.charts.has(id)) {
      this.chart.set(this.charts.get(id));
      this.chartLoading.set(false);
      return;
    }
    this.chart.set(null);
    this.chartLoading.set(true);
    this.chartRequest = this.productsService
      .getFixedDepositProduct(String(id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product: FixedDepositProduct) => {
          const chart = product?.activeChart ?? null;
          this.charts.set(id, chart);
          this.chart.set(chart);
          this.chartLoading.set(false);
        },
        error: () => {
          // The error handler shows the error. The panel offers to try again.
          this.chartLoading.set(false);
          this.chartFailed.set(true);
        }
      });
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showFixedDepositProductsPage) {
      setTimeout(() => {
        this.showPopover(
          this.templateButtonCreateFixedProduct,
          this.buttonCreateFixedProduct.nativeElement,
          'bottom',
          true
        );
      });
    }

    if (this.configurationWizardService.showFixedDepositProductsList) {
      setTimeout(() => {
        this.showPopover(this.templateFixedProductsTable, this.fixedProductsTable.nativeElement, 'top', true);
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
   * Next Step (Recurring Deposits Products-Products Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showFixedDepositProductsPage = false;
    this.configurationWizardService.showFixedDepositProductsList = false;
    this.configurationWizardService.showRecurringDepositProducts = true;
    this.router.navigate(['/products']);
  }

  /**
   * Previous Step (Fixed Deposits Products-Products Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showFixedDepositProductsPage = false;
    this.configurationWizardService.showFixedDepositProductsList = false;
    this.configurationWizardService.showFixedDepositProducts = true;
    this.router.navigate(['/products']);
  }

  private toRow(product: FixedDepositProduct): FixedDepositProductRow {
    const currency = product.currency?.code ?? '';
    const accountingRule = accountingRuleLabel(product);
    const depositAmountRange = this.range(this.amount(product.minDepositAmount), this.amount(product.maxDepositAmount));
    return {
      product,
      currency,
      depositAmount: this.withCurrency(this.amount(product.depositAmount), currency),
      // A range that is only the deposit amount itself tells nothing more.
      depositAmountRange: depositAmountRange === this.amount(product.depositAmount) ? '' : depositAmountRange,
      depositPeriod: this.range(
        this.term(product.minDepositTerm, product.minDepositTermType),
        this.term(product.maxDepositTerm, product.maxDepositTermType)
      ),
      depositPeriodMultiples: this.term(product.inMultiplesOfDepositTerm, product.inMultiplesOfDepositTermType),
      lockIn: this.term(product.lockinPeriodFrequency, product.lockinPeriodFrequencyType),
      accountingRuleKey: String(product.accountingRule?.id ?? product.accountingRule?.value ?? ''),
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

  private toDetails(row: FixedDepositProductRow): DetailSection[] {
    const product = row.product;
    const sections: DetailSection[] = [
      {
        title: 'labels.heading.Terms',
        items: [
          { label: 'labels.inputs.Deposit Amount', value: row.depositAmount, limits: row.depositAmountRange },
          {
            label: 'labels.inputs.Minimum Deposit Term',
            value: this.term(product.minDepositTerm, product.minDepositTermType)
          },
          {
            label: 'labels.inputs.Maximum Deposit Term',
            value: this.term(product.maxDepositTerm, product.maxDepositTermType)
          },
          { label: 'labels.inputs.Deposit Term In multiple of', value: row.depositPeriodMultiples },
          { label: 'labels.inputs.Lock-in Period', value: row.lockIn }
        ]
      },
      {
        title: 'labels.heading.Interest',
        items: [
          {
            label: 'labels.inputs.Interest Compounding Period',
            value: this.catalog(product.interestCompoundingPeriodType?.value)
          },
          {
            label: 'labels.inputs.Interest Posting Period',
            value: this.catalog(product.interestPostingPeriodType?.value)
          },
          {
            label: 'labels.inputs.Interest Calculated Using',
            value: this.catalog(product.interestCalculationType?.value)
          },
          {
            label: 'labels.inputs.Days in Year',
            value: this.catalog(product.interestCalculationDaysInYearType?.value)
          }
        ]
      },
      {
        title: 'labels.heading.Settings',
        items: [
          { label: 'labels.inputs.Currency', value: this.currencyName(product) },
          { label: 'labels.inputs.Apply Penal Interest (less)', value: this.yesNo(product.preClosurePenalApplicable) },
          { label: 'labels.inputs.Penal Interest', value: this.penalInterest(product) },
          { label: 'labels.inputs.Withhold Tax is Applicable', value: this.yesNo(product.withHoldTax) },
          {
            label: 'labels.inputs.Withhold Tax Group',
            value: product.withHoldTax ? (product.taxGroup?.name ?? '') : ''
          },
          { label: 'labels.inputs.Accounting Rule', value: row.accountingRule }
        ]
      }
    ];
    // A product only has some of these, depending on its settings.
    return sections
      .map((section) => ({ ...section, items: section.items.filter((item) => !!item.value || !!item.limits) }))
      .filter((section) => section.items.length > 0);
  }

  private toSlab(slab: InterestRateChartSlab): ChartSlab {
    // A chart period can start, or end, at 0.
    const from = this.term(slab.fromPeriod, slab.periodType, true);
    const to = this.term(slab.toPeriod, slab.periodType, true);
    return {
      period: this.range(from, to),
      amount: this.range(this.amount(slab.amountRangeFrom), this.amount(slab.amountRangeTo)),
      rate: this.percent(slab.annualInterestRate),
      description: slab.description ?? ''
    };
  }

  /** Penalty for closing a deposit early, such as "2% Whole Term". */
  private penalInterest(product: FixedDepositProduct): string {
    if (!product.preClosurePenalApplicable) {
      return '';
    }
    const rate = this.percent(product.preClosurePenalInterest);
    return rate && `${rate} ${this.catalog(product.preClosurePenalInterestOnType?.value)}`.trim();
  }

  /**
   * A term, such as "1 Week" or "12 Months".
   * @param count Number of periods. Without zeroIsTerm, 0 means there is no term.
   * @param type Type of the periods.
   * @param zeroIsTerm Whether 0 is a term, such as the start of an interest rate chart period.
   */
  private term(count: number | null | undefined, type: EnumOption | null | undefined, zeroIsTerm = false): string {
    if (count == null || (count === 0 && !zeroIsTerm)) {
      return '';
    }
    const period = type?.value ?? '';
    const single = singlePeriodLabel(period);
    return count === 1 && single
      ? `1 ${this.translateService.instant(single)}`
      : `${count} ${this.catalog(period)}`.trim();
  }

  private currencyName(product: FixedDepositProduct): string {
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

  private percent(value: number | null | undefined): string {
    return value == null ? '' : `${this.decimalPipe.transform(value, '1.0-6')}%`;
  }

  private withCurrency(amount: string, currency: string): string {
    return amount && `${amount} ${currency}`.trim();
  }

  /** Limits of a value, such as "1,000 – 5,000", one value when both are the same, or "Min 1,000" when there is one. */
  private range(min: string, max: string): string {
    if (min && max) {
      return min === max ? min : `${min} – ${max}`;
    }
    if (min) {
      return `${this.translateService.instant('labels.text.Min')} ${min}`;
    }
    return max && `${this.translateService.instant('labels.text.Max')} ${max}`;
  }

  private distinct(value: (row: FixedDepositProductRow) => string): string[] {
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
