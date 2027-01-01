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
  ViewChild,
  AfterViewInit,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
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
import { MatDialog } from '@angular/material/dialog';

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
  RECURRING_DEPOSIT_FEATURE_LABELS,
  RecurringDepositFeatureFilter,
  RecurringDepositProduct,
  InterestRateChart,
  InterestRateChartSlab,
  accountingRuleLabel,
  depositTypeLabel,
  hasFeature,
  matchesSearch,
  singlePeriodLabel,
  termDays
} from './recurring-deposit-product-presentation';
import { SettingsService } from '../../settings/settings.service';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';

/** Custom Dialog Component */
import { NextStepDialogComponent } from '../../configuration-wizard/next-step-dialog/next-step-dialog.component';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A product with what the table shows and filters by, in the language of the page. */
interface RecurringDepositProductRow {
  product: RecurringDepositProduct;
  currency: string;
  depositAmount: string;
  depositAmountRange: string;
  depositPeriod: string;
  depositPeriodMultiples: string;
  depositType: string;
  lockIn: string;
  /** Identifies the accounting rule in every language, to filter by. */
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

/** No currency or accounting rule filter. Not ALL, which is the code of the Albanian lek. */
const ANY = '';

/**
 * Recurring Deposit Products component.
 *
 * Shows the recurring deposit products with a search, filters, and a panel with the terms and the
 * interest rate chart of the selected product.
 */
@Component({
  selector: 'mifosx-recurring-deposit-products',
  templateUrl: './recurring-deposit-products.component.html',
  styleUrls: ['./recurring-deposit-products.component.scss'],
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
export class RecurringDepositProductsComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private popoverService = inject(PopoverService);
  private productsService = inject(ProductsService);
  private dateFormatPipe = inject(DateFormatPipe);
  private decimalPipe = inject(DecimalPipe);
  private formatNumberPipe = inject(FormatNumberPipe);
  private translateService = inject(TranslateService);
  private settingsService = inject(SettingsService);
  configurationWizardService = inject(ConfigurationWizardService);

  readonly any = ANY;
  readonly features: RecurringDepositFeatureFilter[] = [
    'ALL',
    'MANDATORY',
    'VOLUNTARY',
    'WITHDRAWALS'
  ];
  readonly featureLabels = RECURRING_DEPOSIT_FEATURE_LABELS;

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

  /** Recurring deposit products, from the route resolver. */
  readonly products = signal<RecurringDepositProduct[]>([]);
  /** Server and tenant that the products are from. */
  private productsScope = '';

  /** ID of the product shown in the details panel. */
  readonly selectedId = signal<number | null>(null);

  /** Interest rate chart of the selected product, which only the product itself returns. */
  readonly chart = signal<InterestRateChart | null>(null);
  readonly chartLoading = signal(false);
  readonly chartFailed = signal(false);
  /** Request for the chart, or for the products when they are from another tenant. */
  private chartRequest?: Subscription;

  /** Columns to be displayed. The details panel takes the place of the accounting rule, so the others fit. */
  readonly displayedColumns = computed(() => [
    'name',
    'depositAmount',
    'depositPeriod',
    'depositType',
    'lockIn',
    ...(this.selectedRow() ? [] : ['accountingRule']),
    'actions'
  ]);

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
  readonly currencies = computed(() =>
    [...new Set(this.rows().map((row) => row.currency))].filter((currency) => !!currency).sort()
  );
  readonly accountingRules = computed(() => {
    const labels = new Map(
      this.rows().map((row) => [
        row.accountingRuleKey,
        row.accountingRule
      ])
    );
    return [...labels]
      .map(
        ([
          key,
          label
        ]) => ({ key, label })
      )
      .filter((rule) => !!rule.key)
      .sort((a, b) => a.label.localeCompare(b.label));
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
    this.searched().filter((row) => hasFeature(row.product, this.feature() as RecurringDepositFeatureFilter))
  );

  readonly dataSource = new MatTableDataSource<RecurringDepositProductRow>([]);

  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create recurring deposit product button */
  @ViewChild('buttonCreateRecurringProduct') buttonCreateRecurringProduct: ElementRef<any>;
  /* Template for popover on create recurring deposit product button */
  @ViewChild('templateButtonCreateRecurringProduct') templateButtonCreateRecurringProduct: TemplateRef<any>;
  /* Reference of recurring deposit products table */
  @ViewChild('recurringProductsTable') recurringProductsTable: ElementRef<any>;
  /* Template for popover on recurring deposit products table */
  @ViewChild('templateRecurringProductsTable') templateRecurringProductsTable: TemplateRef<any>;

  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed())
      .subscribe((data) => this.setProducts(data['recurringDepositProducts'], this.apiScope()));
    effect(() => {
      this.dataSource.data = this.filtered();
      this.dataSource.paginator?.firstPage();
    });
  }

  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: RecurringDepositProductRow, column: string): string | number => {
      const product = row.product;
      switch (column) {
        case 'depositAmount':
          return product.depositAmount ?? 0;
        case 'depositPeriod':
          return termDays(product.minDepositTerm, product.minDepositTermType);
        case 'depositType':
          return row.depositType.toLowerCase();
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
   * Loads the interest rate chart of a product, each time it is shown, as it may have changed since.
   * @param id ID of the product.
   */
  loadChart(id: number): void {
    // A request still in flight for another product must not fill this panel.
    this.chartRequest?.unsubscribe();
    // Another tab can switch the tenant, where the same ID is another product.
    if (this.apiScope() !== this.productsScope) {
      this.reloadProducts();
      return;
    }
    this.chartFailed.set(false);
    this.chart.set(null);
    this.chartLoading.set(true);
    this.chartRequest = this.productsService
      .getRecurringDepositProduct(String(id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product: RecurringDepositProduct) => {
          this.chart.set(product?.activeChart ?? null);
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
    if (this.configurationWizardService.showRecurringDepositProductsPage) {
      setTimeout(() => {
        this.showPopover(
          this.templateButtonCreateRecurringProduct,
          this.buttonCreateRecurringProduct.nativeElement,
          'bottom',
          true
        );
      });
    }

    if (this.configurationWizardService.showRecurringDepositProductsList) {
      setTimeout(() => {
        this.showPopover(this.templateRecurringProductsTable, this.recurringProductsTable.nativeElement, 'top', true);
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
   * Opens Dialog for next step (Setup Funds and Manage Reports) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showRecurringDepositProductsPage = false;
    this.configurationWizardService.showRecurringDepositProductsList = false;
    this.openNextStepDialog();
  }

  /**
   * Previous Step (Recurring Deposit Products-Products Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showRecurringDepositProductsPage = false;
    this.configurationWizardService.showRecurringDepositProductsList = false;
    this.configurationWizardService.showRecurringDepositProducts = true;
    this.router.navigate(['/products']);
  }

  /**
   * Next Step (Setup Funds and Manage Reports) Dialog Configuration Wizard.
   */
  openNextStepDialog() {
    const nextStepDialogRef = this.dialog.open(NextStepDialogComponent, {
      data: {
        nextStepName: 'Setup Funds and Manage Reports',
        previousStepName: 'Products',
        stepPercentage: 94
      }
    });
    nextStepDialogRef.afterClosed().subscribe((response?: { nextStep?: boolean }) => {
      if (!response) {
        return;
      }
      if (response.nextStep) {
        this.configurationWizardService.showRecurringDepositProductsPage = false;
        this.configurationWizardService.showRecurringDepositProductsList = false;
        this.configurationWizardService.showManageFunds = true;
        this.router.navigate(['/organization']);
      } else {
        this.configurationWizardService.showRecurringDepositProductsPage = false;
        this.configurationWizardService.showRecurringDepositProductsList = false;
        this.router.navigate(['/home']);
      }
    });
  }

  /** Reads the products again, from the server and tenant that are now in use. */
  private reloadProducts(): void {
    this.closeDetails();
    const scope = this.apiScope();
    this.chartRequest = this.productsService
      .getRecurringDepositProducts()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (products: RecurringDepositProduct[]) => this.setProducts(products, scope),
        error: () => {
          // The error handler shows the error. Opening a product tries again.
        }
      });
  }

  private setProducts(products: RecurringDepositProduct[] | null | undefined, scope: string): void {
    this.productsScope = scope;
    this.products.set(products ?? []);
  }

  /** Server and tenant that requests go to. */
  private apiScope(): string {
    return JSON.stringify([
      this.settingsService.serverUrl,
      this.settingsService.tenantIdentifier
    ]);
  }

  private toRow(product: RecurringDepositProduct): RecurringDepositProductRow {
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
      depositType: this.translateService.instant(depositTypeLabel(product)),
      lockIn: this.term(product.lockinPeriodFrequency, product.lockinPeriodFrequencyType),
      accountingRuleKey: accountingRule ?? product.accountingRule?.value ?? '',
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

  private toDetails(row: RecurringDepositProductRow): DetailSection[] {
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
        title: 'labels.heading.Recurring',
        items: [
          { label: 'labels.inputs.Recurring Deposit Type', value: row.depositType },
          { label: 'labels.inputs.Allow Withdrawals', value: this.yesNo(product.allowWithdrawal) },
          {
            label: 'labels.inputs.Adjust advance payments toward future installments',
            value: this.yesNo(product.adjustAdvanceTowardsFuturePayments)
          }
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
  private penalInterest(product: RecurringDepositProduct): string {
    if (!product.preClosurePenalApplicable) {
      return '';
    }
    const rate = this.percent(product.preClosurePenalInterest);
    return rate && `${rate} ${this.catalog(product.preClosurePenalInterestOnType?.value)}`.trim();
  }

  /**
   * A term, such as "1 Week" or "12 Months".
   * @param count Number of periods.
   * @param type Type of the periods.
   * @param keepZero Whether zero is a term, as in a rate for 0 to 6 months, rather than no term.
   */
  private term(count: number | null | undefined, type: EnumOption | null | undefined, keepZero = false): string {
    if (count == null || (!count && !keepZero)) {
      return '';
    }
    const period = type?.value ?? '';
    const single = singlePeriodLabel(period);
    return count === 1 && single
      ? `1 ${this.translateService.instant(single)}`
      : `${count} ${this.catalog(period)}`.trim();
  }

  private currencyName(product: RecurringDepositProduct): string {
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
