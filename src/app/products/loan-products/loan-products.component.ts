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
  inject
} from '@angular/core';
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
  MatRow
} from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';

/* Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { ProductsService } from '../products.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTooltip } from '@angular/material/tooltip';
import { MatMenu, MatMenuTrigger, MatMenuItem } from '@angular/material/menu';
import { StatusLookupPipe } from '../../pipes/status-lookup.pipe';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { UntypedFormControl } from '@angular/forms';
import { LOAN_PRODUCT_TYPE, LoanProductType, PRODUCT_TYPES } from './models/loan-product.model';
import { Subscription } from 'rxjs';
import { LoanProductBaseComponent } from './common/loan-product-base.component';
import { LoanProductService } from './services/loan-product.service';
import { environment } from '../../../environments/environment';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'mifosx-loan-products',
  templateUrl: './loan-products.component.html',
  styleUrls: ['./loan-products.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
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
    MatPaginator,
    MatMenu,
    MatMenuTrigger,
    MatMenuItem,
    StatusLookupPipe,
    DateFormatPipe
  ],
  providers: [DateFormatPipe],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanProductsComponent extends LoanProductBaseComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private productsService = inject(ProductsService);
  private dateFormatPipe = inject(DateFormatPipe);
  private translateService = inject(TranslateService);

  loanProductSelector = new UntypedFormControl();

  /**
   * Production mode (MIFOS_PRODUCTION_MODE) - hides the Convenient loan product creation flow,
   * leaving Classic as the only way to create a loan product.
   */
  productionMode = environment.productionMode === true;

  loanProductsData: any;
  displayedColumns: string[] = [
    'name',
    'shortName',
    'closeDate',
    'status'
  ];
  dataSource: MatTableDataSource<any>;
  loanProductOptions: any = PRODUCT_TYPES;
  /** The product type the rows on screen were loaded for; row links use it, so an id never pairs with the wrong type. */
  rowsProductType: LoanProductType = LOAN_PRODUCT_TYPE.LOAN;
  private productsRequest?: Subscription;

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

  /**
   * @param {ActivatedRoute} route ActivatedRoute.
   * @param {Router} router Router.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    super();

    const productType = this.route.snapshot.queryParamMap.get('productType') || 'loan';
    this.loanProductService.initialize(productType);

    this.route.data.subscribe((data: { loanProducts: any }) => {
      this.loanProductsData = data.loanProducts;
    });
  }

  ngOnInit() {
    this.dataSource = new MatTableDataSource(this.loanProductsData ?? []);
    this.dataSource.sortingDataAccessor = (loanProduct: any, property: string) => {
      switch (property) {
        case 'name':
          return (loanProduct.name ?? '').toLowerCase();
        case 'shortName':
          return (loanProduct.shortName ?? '').toLowerCase();
        case 'closeDate':
          return this.getDateTimestamp(loanProduct.closeDate);
        case 'status':
          return this.getStatusLabel(loanProduct.status).toLowerCase();
        default:
          return loanProduct[property];
      }
    };
    this.dataSource.filterPredicate = (loanProduct: any, filter: string) => {
      const normalized = filter.trim().toLowerCase();
      if (!normalized) {
        return true;
      }
      const name = (loanProduct.name ?? '').toLowerCase();
      const shortName = (loanProduct.shortName ?? '').toLowerCase();
      const closeDate = String(this.dateFormatPipe.transform(loanProduct.closeDate) ?? '').toLowerCase();
      const status = this.getStatusLabel(loanProduct.status).toLowerCase();
      return (
        name.includes(normalized) ||
        shortName.includes(normalized) ||
        closeDate.includes(normalized) ||
        status.includes(normalized)
      );
    };
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    // Follow the product type in the URL: on entry, and when the router reuses this list for a new `?productType`.
    // A change that came from the selector already matches, so it is not loaded twice.
    this.route.queryParamMap.subscribe((params) => {
      const productType = LoanProductService.fromQueryParam(params.get('productType'));
      if (productType !== this.loanProductSelector.value) {
        this.loanProductSelector.patchValue(productType);
        this.fetchProducts();
      }
    });
  }

  /**
   * Keeps `?productType` in step with the selector, so the view, Back and shared links return to the same list.
   * replaceUrl: switching the type should not add a history entry per click.
   */
  onProductTypeChange(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { productType: this.loanProductSelector.value },
      replaceUrl: true
    });
    this.fetchProducts();
  }

  applyFilter(filterValue: string) {
    this.dataSource.filter = filterValue.trim().toLowerCase();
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

  fetchProducts(): void {
    const productType: string = this.loanProductSelector.value === LOAN_PRODUCT_TYPE.LOAN ? '' : 'workingcapital';
    if (productType === '') {
      this.loanProductService.initialize(LOAN_PRODUCT_TYPE.LOAN);
    } else {
      this.loanProductService.initialize(LOAN_PRODUCT_TYPE.WORKING_CAPITAL);
    }
    const requestedType = this.loanProductService.productType.value;
    this.loanProductsData = [];
    this.dataSource.data = this.loanProductsData;
    // Cancel a list request still in flight for the other type, so a late response can't replace these rows.
    this.productsRequest?.unsubscribe();
    this.productsRequest = this.productsService.getLoanProducts(this.loanProductService.loanProductPath).subscribe({
      next: (data: any) => {
        this.loanProductsData = data;
        this.dataSource.data = this.loanProductsData;
        this.rowsProductType = requestedType;
      },
      error: () => {
        // Error already handled by ErrorHandlerService
      }
    });
  }

  private getDateTimestamp(dateValue: any): number {
    if (!dateValue) {
      return 0;
    }
    if (Array.isArray(dateValue)) {
      const [
        year,
        month,
        day
      ] = dateValue;
      return new Date(year, month - 1, day).getTime();
    }
    const timestamp = new Date(dateValue).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
  }

  private getStatusLabel(status: string): string {
    const key = status === 'loanProduct.active' ? 'labels.inputs.Active' : 'labels.catalogs.Inactive';
    return String(this.translateService.instant(key) ?? '');
  }
}
