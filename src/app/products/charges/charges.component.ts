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
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** rxjs Imports */
import { debounceTime, finalize, map } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { ProductsService } from '../products.service';
import { Charges } from 'app/core/utils/charges';
import { OptionData } from 'app/shared/models/option-data.model';
import { Charge } from './models/charge.model';
import {
  CHARGE_STATUS_FILTERS,
  CHARGE_STATUS_LABELS,
  CHARGE_TYPE_FILTERS,
  CHARGE_TYPE_LABELS,
  ChargeAppliesToFilter,
  ChargeStatusFilter,
  ChargeTypeFilter,
  amountDigits,
  appliesToIcon,
  isPercentageCharge,
  matchesAppliesTo,
  matchesSearch,
  matchesStatus,
  matchesType,
  monthDayText,
  repeatUnitLabel
} from './charge-presentation';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatIconButton } from '@angular/material/button';
import { MatPrefix } from '@angular/material/form-field';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * Charges component.
 *
 * Shows the charges with a search, filters for what they apply to, their type and status,
 * and a panel with the details of the selected charge.
 */
@Component({
  selector: 'mifosx-charges',
  templateUrl: './charges.component.html',
  styleUrls: ['./charges.component.scss'],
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
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ChargesComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private popoverService = inject(PopoverService);
  private productsService = inject(ProductsService);
  private translateService = inject(TranslateService);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in charges table. */
  readonly displayedColumns: string[] = [
    'name',
    'chargeAppliesTo',
    'chargeTimeType',
    'amount',
    'penalty',
    'active',
    'actions'
  ];

  readonly chargeAppliesToOptions: OptionData[] = inject(Charges).getChargeAppliesToOptions();
  readonly statusFilters = CHARGE_STATUS_FILTERS;
  readonly statusLabels = CHARGE_STATUS_LABELS;
  readonly typeFilters = CHARGE_TYPE_FILTERS;
  readonly typeLabels = CHARGE_TYPE_LABELS;
  readonly appliesToIcon = appliesToIcon;
  readonly amountDigits = amountDigits;
  readonly isPercentageCharge = isPercentageCharge;
  readonly repeatUnitLabel = repeatUnitLabel;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly appliesToControl = new FormControl<ChargeAppliesToFilter>('ALL', { nonNullable: true });
  readonly statusControl = new FormControl<ChargeStatusFilter>('ALL', { nonNullable: true });
  readonly typeControl = new FormControl<ChargeTypeFilter>('ALL', { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly appliesTo = this.filterValue<ChargeAppliesToFilter>(this.appliesToControl);
  private readonly status = this.filterValue<ChargeStatusFilter>(this.statusControl);
  private readonly type = this.filterValue<ChargeTypeFilter>(this.typeControl);

  /** Charge data. */
  readonly chargeData = signal<Charge[]>([]);
  readonly loading = signal(false);
  /** ID of the charge shown in the details panel. */
  readonly selectedId = signal<number | null>(null);

  readonly selectedCharge = computed(() => this.chargeData().find((charge) => charge.id === this.selectedId()) ?? null);

  /** Number of active charges, for the summary. */
  readonly activeCount = computed(() => this.chargeData().filter((charge) => charge.active).length);

  /** Charges that match the search. */
  private readonly searched = computed(() =>
    this.chargeData().filter((charge) => matchesSearch(this.searchText(charge), this.search()))
  );

  /** Charges for each kind of account, among those that match the other filters. */
  readonly appliesToCounts = computed(() => {
    const counts = new Map<ChargeAppliesToFilter, number>();
    const matching = this.searched().filter(
      (charge) => matchesStatus(charge, this.status()) && matchesType(charge, this.type())
    );
    counts.set('ALL', matching.length);
    matching.forEach((charge) => {
      const id = charge.chargeAppliesTo?.id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    });
    return counts;
  });

  /** Charges of each type, among those that match the other filters. */
  readonly typeCounts = computed(() => {
    const matching = this.searched().filter(
      (charge) => matchesAppliesTo(charge, this.appliesTo()) && matchesStatus(charge, this.status())
    );
    const count = (type: ChargeTypeFilter) => matching.filter((charge) => matchesType(charge, type)).length;
    return { ALL: count('ALL'), FEE: count('FEE'), PENALTY: count('PENALTY') };
  });

  /** Charges of each status, among those that match the other filters. */
  readonly statusCounts = computed(() => {
    const matching = this.searched().filter(
      (charge) => matchesAppliesTo(charge, this.appliesTo()) && matchesType(charge, this.type())
    );
    const count = (status: ChargeStatusFilter) => matching.filter((charge) => matchesStatus(charge, status)).length;
    return { ALL: count('ALL'), ACTIVE: count('ACTIVE'), INACTIVE: count('INACTIVE') };
  });

  /** Charges shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter(
      (charge) =>
        matchesAppliesTo(charge, this.appliesTo()) &&
        matchesStatus(charge, this.status()) &&
        matchesType(charge, this.type())
    )
  );

  /** Data source for charges table. */
  readonly dataSource = new MatTableDataSource<Charge>([]);

  /** Paginator for charges table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for charges table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create charges button */
  @ViewChild('buttonCreateCharge') buttonCreateCharge: ElementRef<any>;
  /* Template for popover on create charges button */
  @ViewChild('templateButtonCreateCharge') templateButtonCreateCharge: TemplateRef<any>;
  /* Reference of charges table */
  @ViewChild('chargesTable') chargesTable: ElementRef<any>;
  /* Template for popover on charges table */
  @ViewChild('templateChargesTable') templateChargesTable: TemplateRef<any>;

  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { charges?: Charge[] }) => {
      this.chargeData.set(data.charges ?? []);
    });
    effect(() => {
      this.dataSource.data = this.filtered();
    });
    // Shows the first page of the table when the search or a filter changes.
    effect(() => {
      this.search();
      this.appliesTo();
      this.status();
      this.type();
      untracked(() => this.paginator?.firstPage());
    });
  }

  /**
   * Sets the paginator and sorter of the charges table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (charge: Charge, column: string): string | number => {
      switch (column) {
        case 'name':
          return charge.name.toLowerCase();
        case 'chargeAppliesTo':
        case 'chargeTimeType':
          return this.catalogText(charge[column]?.value);
        case 'penalty':
        case 'active':
          return charge[column] ? 1 : 0;
        default:
          return charge.amount;
      }
    };
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return (
      !!this.searchControl.value.trim() ||
      this.appliesToControl.value !== 'ALL' ||
      this.statusControl.value !== 'ALL' ||
      this.typeControl.value !== 'ALL'
    );
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.appliesToControl.setValue('ALL');
    this.statusControl.setValue('ALL');
    this.typeControl.setValue('ALL');
  }

  /**
   * Loads the charges again from the server, not the cache. When it fails, the error handler shows the error and the charges stay.
   */
  refresh(): void {
    this.loading.set(true);
    this.productsService
      .getCharges(true)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (charges: Charge[]) => this.chargeData.set(charges ?? []),
        error: () => {}
      });
  }

  /**
   * Shows the details of a charge, or hides them when they are already shown.
   * @param charge The charge.
   */
  toggleDetails(charge: Charge): void {
    this.selectedId.set(this.selectedId() === charge.id ? null : charge.id);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedId.set(null);
  }

  /**
   * Day of the year on which a charge is due, in the language of the page.
   * @param charge The charge.
   */
  monthDay(charge: Charge): string {
    return monthDayText(charge.feeOnMonthDay, this.translateService.currentLang || 'en-US');
  }

  /**
   * Text of a charge that the search looks in, in the language of the page.
   * @param charge The charge.
   */
  private searchText(charge: Charge): string {
    return [
      charge.name,
      charge.amount,
      charge.currency?.code,
      charge.currency?.name,
      this.catalogText(charge.chargeAppliesTo?.value),
      this.catalogText(charge.chargeTimeType?.value),
      this.catalogText(charge.chargeCalculationType?.value)
    ].join(' ');
  }

  private catalogText(value: string | undefined): string {
    return value ? this.translateService.instant(`labels.catalogs.${value}`) : '';
  }

  /**
   * Value of a chip filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   */
  private filterValue<T extends string | number>(control: FormControl<T | 'ALL'>) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue('ALL');
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? 'ALL')), {
      initialValue: 'ALL' as T | 'ALL'
    });
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showChargesPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonCreateCharge, this.buttonCreateCharge.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showChargesList) {
      setTimeout(() => {
        this.showPopover(this.templateChargesTable, this.chargesTable.nativeElement, 'top', true);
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
   * Next Step (Loan Products - Products Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showChargesPage = false;
    this.configurationWizardService.showChargesList = false;
    this.configurationWizardService.showLoanProducts = true;
    this.router.navigate(['/products']);
  }

  /**
   * Previous Step (Charges - Products Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showChargesPage = false;
    this.configurationWizardService.showChargesList = false;
    this.configurationWizardService.showCharges = true;
    this.router.navigate(['/products']);
  }
}
