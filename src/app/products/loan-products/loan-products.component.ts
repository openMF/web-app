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
import { FormControl, UntypedFormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatMenu, MatMenuTrigger, MatMenuItem } from '@angular/material/menu';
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
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';

/* Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { ProductsService } from '../products.service';
import { LoanProductService } from './services/loan-product.service';
import { LoanProductBaseComponent } from './common/loan-product-base.component';
import { LOAN_PRODUCT_TYPE, LoanProduct, LoanProductType, PRODUCT_TYPES } from './models/loan-product.model';
import {
  ALL,
  LOAN_PRODUCT_STATUS_LABELS,
  LOAN_PRODUCT_TYPE_ICONS,
  LoanProductStatusFilter,
  accountingRuleLabel,
  dateTime,
  loanProductStatus,
  matchesSearch,
  singlePeriodLabel
} from './loan-product-presentation';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../pipes/format-number.pipe';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from '../../../environments/environment';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/** A product with what the table shows and filters by, in the language of the page. */
interface LoanProductRow {
  product: LoanProduct;
  status: LoanProductStatusFilter;
  statusName: string;
  currency: string;
  schedule: string;
  principal: string;
  principalRange: string;
  interestRate: string;
  interestMethod: string;
  repaidEvery: string;
  closeDate: string;
  searchText: string;
}

/** A titled group of facts in the details panel. */
interface DetailSection {
  title: string;
  items: { label: string; value: string; limits?: string }[];
}

/** No currency filter. Not ALL, which is the code of the Albanian lek. */
const ANY_CURRENCY = '';

/**
 * Loan Products component.
 *
 * Shows the loan or working capital products with a search, filters, and a panel with the terms
 * of the selected product.
 */
@Component({
  selector: 'mifosx-loan-products',
  templateUrl: './loan-products.component.html',
  styleUrls: ['./loan-products.component.scss'],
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
    MatPaginator,
    MatMenu,
    MatMenuTrigger,
    MatMenuItem
  ],
  providers: [
    DateFormatPipe,
    DecimalPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanProductsComponent extends LoanProductBaseComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private popoverService = inject(PopoverService);
  private productsService = inject(ProductsService);
  private dateFormatPipe = inject(DateFormatPipe);
  private decimalPipe = inject(DecimalPipe);
  private formatNumberPipe = inject(FormatNumberPipe);
  private translateService = inject(TranslateService);
  configurationWizardService = inject(ConfigurationWizardService);

  loanProductSelector = new UntypedFormControl();

  /**
   * Production mode (MIFOS_PRODUCTION_MODE) - hides the Convenient loan product creation flow,
   * leaving Classic as the only way to create a loan product.
   */
  productionMode = environment.productionMode === true;

  readonly all = ALL;
  readonly anyCurrency = ANY_CURRENCY;
  readonly loanProductOptions = PRODUCT_TYPES;
  readonly typeIcons = LOAN_PRODUCT_TYPE_ICONS;
  readonly statuses: LoanProductStatusFilter[] = [
    'ALL',
    'ACTIVE',
    'INACTIVE'
  ];
  readonly statusLabels = LOAN_PRODUCT_STATUS_LABELS;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly currencyControl = new FormControl<string>(ANY_CURRENCY, { nonNullable: true });
  readonly scheduleControl = new FormControl<string>(ALL, { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly status = this.filterValue(this.statusControl);
  private readonly currency = this.filterValue(this.currencyControl, ANY_CURRENCY);
  private readonly schedule = this.filterValue(this.scheduleControl);

  /** Changes when the language of the page does, so the rows are translated again. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** Products of the chosen type. */
  readonly products = signal<LoanProduct[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  /** The product type the rows on screen were loaded for; row links use it, so an id never pairs with the wrong type. */
  readonly rowsProductType = signal<LoanProductType>(LOAN_PRODUCT_TYPE.LOAN);
  /** ID of the product shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  private productsRequest?: Subscription;

  /**
   * Columns to be displayed. Working capital products have no interest rate or number of repayments.
   * The details panel takes the place of the expiry date of loans, so the other columns fit beside it.
   */
  readonly displayedColumns = computed(() => (this.rowsProductType() === LOAN_PRODUCT_TYPE.LOAN ? [
          'name',
          'principal',
          'interestRate',
          'repayments',
          ...(this.selectedRow() ? [] : ['closeDate']),
          'status',
          'actions'
        ] : [
          'name',
          'principal',
          'closeDate',
          'status',
          'actions'
        ]));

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

  /** Currencies and schedule types to filter by. */
  readonly currencies = computed(() => this.distinct((row) => row.currency));
  readonly schedules = computed(() => this.distinct((row) => row.schedule));

  /** Products that match every filter but the status. */
  private readonly searched = computed(() =>
    this.rows().filter(
      (row) =>
        matchesSearch(row.searchText, this.search()) &&
        (this.currency() === ANY_CURRENCY || row.currency === this.currency()) &&
        (this.schedule() === ALL || row.schedule === this.schedule())
    )
  );

  /** Products of each status, among those that match the other filters. */
  readonly statusCounts = computed(() => {
    const active = this.searched().filter((row) => row.status === 'ACTIVE').length;
    return new Map<LoanProductStatusFilter, number>([
      [
        'ALL',
        this.searched().length
      ],
      [
        'ACTIVE',
        active
      ],
      [
        'INACTIVE',
        this.searched().length - active
      ]
    ]);
  });

  /** Products shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter((row) => this.status() === ALL || row.status === this.status())
  );

  readonly dataSource = new MatTableDataSource<LoanProductRow>([]);

  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create loan product button */
  @ViewChild('buttonCreateLoanProduct') buttonCreateLoanProduct: ElementRef<any>;
  /* Template for popover on create loan product button */
  @ViewChild('templateButtonCreateLoanProduct') templateButtonCreateLoanProduct: TemplateRef<any>;
  /* Reference of loan products table */
  @ViewChild('loanProductsTable') loanProductsTable: ElementRef<any>;
  /* Template for popover on loan products table */
  @ViewChild('templateLoanProductsTable') templateLoanProductsTable: TemplateRef<any>;

  constructor() {
    super();
    effect(() => {
      this.dataSource.data = this.filtered();
    });
  }

  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (row: LoanProductRow, column: string): string | number => {
      switch (column) {
        case 'principal':
          return row.product.principal ?? 0;
        case 'interestRate':
          return row.product.annualInterestRate ?? 0;
        case 'repayments':
          return row.product.numberOfRepayments ?? 0;
        case 'closeDate':
          return dateTime(row.product.closeDate);
        case 'status':
          return row.statusName.toLowerCase();
        default:
          return (row.product.name ?? '').toLowerCase();
      }
    };
    this.loanProductSelector.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((productType) => this.onProductTypeChange(productType));
    // Follow the product type in the URL: on entry, and when the router reuses this list for a new `?productType`.
    // A change that came from the selector already matches, so it is not loaded twice.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const productType = LoanProductService.fromQueryParam(params.get('productType'));
      if (productType !== this.loanProductSelector.value) {
        this.loanProductSelector.setValue(productType, { emitEvent: false });
        this.fetchProducts();
      }
    });
  }

  /**
   * Loads the products of the type that was chosen, and keeps `?productType` in step with it, so the view, Back and
   * shared links return to the same list.
   * replaceUrl: switching the type should not add a history entry per click.
   * @param productType The type, or null when the selected chip was clicked, which clears it.
   */
  private onProductTypeChange(productType: LoanProductType | null): void {
    if (!productType) {
      // One type is always shown, so select it again.
      this.loanProductSelector.setValue(this.rowsProductType(), { emitEvent: false });
      return;
    }
    if (productType === this.rowsProductType()) {
      return;
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { productType },
      replaceUrl: true
    });
    this.fetchProducts();
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || this.currencyControl.value !== ANY_CURRENCY || [
        this.statusControl,
        this.scheduleControl
      ].some((control) => control.value !== ALL);
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.statusControl.setValue(ALL);
    this.currencyControl.setValue(ANY_CURRENCY);
    this.scheduleControl.setValue(ALL);
  }

  /**
   * Shows the terms of a product, or hides them when they are already shown.
   * @param id ID of the product.
   */
  toggleDetails(id: number): void {
    this.selectedId.set(this.selectedId() === id ? null : id);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showLoanProductsPage) {
      setTimeout(() => {
        this.showPopover(
          this.templateButtonCreateLoanProduct,
          this.buttonCreateLoanProduct.nativeElement,
          'bottom',
          true
        );
      });
    }

    if (this.configurationWizardService.showLoanProductsList) {
      setTimeout(() => {
        this.showPopover(this.templateLoanProductsTable, this.loanProductsTable.nativeElement, 'top', true);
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
   * Next Step (Savings Products - Products Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showLoanProductsPage = false;
    this.configurationWizardService.showLoanProductsList = false;
    this.configurationWizardService.showSavingsProducts = true;
    this.router.navigate(['/products']);
  }

  /**
   * PRevious Step (Loan Products - Products Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showLoanProductsPage = false;
    this.configurationWizardService.showLoanProductsList = false;
    this.configurationWizardService.showLoanProducts = true;
    this.router.navigate(['/products']);
  }

  /** Loads the products of the chosen type. */
  fetchProducts(): void {
    const requestedType = LoanProductService.fromQueryParam(this.loanProductSelector.value);
    this.loanProductService.initialize(requestedType);
    this.closeDetails();
    // The other type may not have the chosen currency or schedule type.
    this.currencyControl.setValue(ANY_CURRENCY);
    this.scheduleControl.setValue(ALL);
    this.products.set([]);
    this.rowsProductType.set(requestedType);
    this.failed.set(false);
    this.loading.set(true);
    // Cancel a list request still in flight for the other type, so a late response can't replace these rows.
    this.productsRequest?.unsubscribe();
    this.productsRequest = this.productsService
      .getLoanProducts(this.loanProductService.loanProductPath)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (products: LoanProduct[]) => {
          this.products.set(products ?? []);
          this.loading.set(false);
        },
        error: () => {
          // The error handler shows the error. The table offers to try again.
          this.loading.set(false);
          this.failed.set(true);
        }
      });
  }

  private toRow(product: LoanProduct): LoanProductRow {
    const status = loanProductStatus(product);
    const statusName = this.translateService.instant(LOAN_PRODUCT_STATUS_LABELS[status]);
    const currency = product.currency?.code ?? '';
    const closeDate = this.dateFormatPipe.transform(product.closeDate);
    return {
      product,
      status,
      statusName,
      currency,
      schedule: product.loanScheduleType?.value ?? '',
      principal: this.withCurrency(this.amount(product.principal), currency),
      principalRange: this.range(this.amount(product.minPrincipal), this.amount(product.maxPrincipal)),
      interestRate: this.interestRate(product),
      interestMethod: this.catalog(product.interestType?.value),
      repaidEvery: this.repaidEvery(product),
      closeDate,
      searchText: [
        product.name,
        product.shortName,
        product.description,
        currency,
        closeDate,
        statusName
      ].join(' ')
    };
  }

  private toDetails(row: LoanProductRow): DetailSection[] {
    const product = row.product;
    const accountingRule = accountingRuleLabel(product);
    const sections: DetailSection[] = [
      {
        title: 'labels.heading.Terms',
        items: [
          { label: 'labels.inputs.Principal', value: row.principal, limits: row.principalRange },
          {
            label: 'labels.inputs.Nominal Interest Rate',
            value: row.interestRate,
            limits: product.isLinkedToFloatingInterestRates
              ? ''
              : this.range(
                  this.percent(product.minInterestRatePerPeriod),
                  this.percent(product.maxInterestRatePerPeriod)
                )
          },
          { label: 'labels.inputs.Interest Method', value: row.interestMethod },
          {
            label: 'labels.inputs.Period Payment Rate',
            value: this.percent(product.periodPaymentRate),
            limits: this.range(this.percent(product.minPeriodPaymentRate), this.percent(product.maxPeriodPaymentRate))
          },
          {
            label: 'labels.inputs.Annual EIR',
            value: this.percent(product.annualEir),
            limits: this.range(this.percent(product.minAnnualEir), this.percent(product.maxAnnualEir))
          },
          {
            label: 'labels.inputs.Payment Amount',
            value: this.withCurrency(this.amount(product.paymentAmount), row.currency),
            limits: this.range(this.amount(product.minPaymentAmount), this.amount(product.maxPaymentAmount))
          },
          {
            label: 'labels.inputs.Discount',
            value: this.withCurrency(this.amount(product.discount), row.currency)
          },
          {
            label: 'labels.inputs.Number of Repayments',
            value: this.count(product.numberOfRepayments),
            limits: this.range(this.count(product.minNumberOfRepayments), this.count(product.maxNumberOfRepayments))
          },
          { label: 'labels.inputs.Repaid every', value: this.period(product) },
          { label: 'labels.inputs.Amortization', value: this.catalog(product.amortizationType?.value) }
        ]
      },
      {
        title: 'labels.heading.Settings',
        items: [
          { label: 'labels.inputs.Loan Schedule Type', value: this.catalog(product.loanScheduleType?.value) },
          { label: 'labels.inputs.Repayment Strategy', value: this.catalog(product.transactionProcessingStrategyName) },
          {
            label: 'labels.inputs.Accounting Rule',
            value: accountingRule
              ? this.translateService.instant(accountingRule)
              : this.catalog(product.accountingRule?.value)
          },
          { label: 'labels.inputs.Fund', value: product.fundName ?? '' },
          { label: 'labels.inputs.Delinquency Bucket', value: product.delinquencyBucket?.name ?? '' },
          { label: 'labels.inputs.Start Date', value: this.dateFormatPipe.transform(product.startDate) },
          { label: 'labels.inputs.Expiry Date', value: row.closeDate }
        ]
      }
    ];
    // A product only has some of these, depending on its type and settings.
    return sections
      .map((section) => ({ ...section, items: section.items.filter((item) => !!item.value || !!item.limits) }))
      .filter((section) => section.items.length > 0);
  }

  /** Interest rate with its period, such as "12% Per year", or the floating rate it follows. */
  private interestRate(product: LoanProduct): string {
    if (product.isLinkedToFloatingInterestRates) {
      return this.translateService.instant('labels.inputs.Floating Rate');
    }
    const rate = this.percent(product.interestRatePerPeriod);
    return rate && `${rate} ${this.catalog(product.interestRateFrequencyType?.value)}`.trim();
  }

  /** How often a repayment is due, such as "every 2 Weeks" or "every Month". */
  private repaidEvery(product: LoanProduct): string {
    const period = this.period(product);
    return product.repaymentEvery && singlePeriodLabel(product.repaymentFrequencyType?.value ?? '')
      ? `${this.translateService.instant('labels.commons.every')} ${period}`
      : period;
  }

  /** Time between repayments, such as "2 Weeks" or "Month". Other periods, such as "Semi Monthly", have no number. */
  private period(product: LoanProduct): string {
    const period = product.repaymentFrequencyType?.value ?? '';
    const single = singlePeriodLabel(period);
    if (!single || !product.repaymentEvery) {
      return this.catalog(period);
    }
    return product.repaymentEvery === 1
      ? this.translateService.instant(single)
      : `${product.repaymentEvery} ${this.catalog(period)}`;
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

  private count(value: number | null | undefined): string {
    return value == null ? '' : String(value);
  }

  private withCurrency(amount: string, currency: string): string {
    return amount && `${amount} ${currency}`.trim();
  }

  /** Limits of a value, such as "1,000 – 5,000", or "Min 1,000" when there is only one. */
  private range(min: string, max: string): string {
    if (min && max) {
      return `${min} – ${max}`;
    }
    if (min) {
      return `${this.translateService.instant('labels.text.Min')} ${min}`;
    }
    return max && `${this.translateService.instant('labels.text.Max')} ${max}`;
  }

  private distinct(value: (row: LoanProductRow) => string): string[] {
    return [...new Set(this.rows().map(value))].filter((item) => !!item).sort();
  }

  /**
   * Value of a filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   * @param all Value that selects All.
   */
  private filterValue(control: FormControl<string>, all = ALL) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue(all);
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? all)), { initialValue: all });
  }
}
