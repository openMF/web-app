/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject, ChangeDetectorRef } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** Custom Services */
import { SettingsService } from 'app/settings/settings.service';
import { ProductsService } from '../../products.service';

/** Custom Components */
import { TranslateService } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { dayNumber } from '../floating-rate-presentation';
import { FloatingRatePeriodDialogComponent } from '../floating-rate-period-dialog/floating-rate-period-dialog.component';
import { MatTooltip } from '@angular/material/tooltip';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDivider } from '@angular/material/divider';
import { MatMiniFabButton, MatIconButton, MatButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Edit Floating Rate Component.
 */
@Component({
  selector: 'mifosx-edit-floating-rate',
  templateUrl: './edit-floating-rate.component.html',
  styleUrls: ['./edit-floating-rate.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTooltip,
    MatCheckbox,
    MatDivider,
    MatMiniFabButton,
    FaIconComponent,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatSortHeader,
    MatCellDef,
    MatCell,
    MatIconButton,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditFloatingRateComponent implements OnInit {
  private pendingApproval = inject(PendingApprovalService);
  private router = inject(Router);
  private formBuilder = inject(UntypedFormBuilder);
  private productsService = inject(ProductsService);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private dialog = inject(MatDialog);
  private settingsService = inject(SettingsService);
  private changeDetector = inject(ChangeDetectorRef);
  private translateService = inject(TranslateService);

  /** Floating Rate Form. */
  floatingRateForm: UntypedFormGroup;
  /** Floating Rate Data. */
  floatingRateData: any;
  /** Form Pristine Status. */
  isFloatingRateFormPristine = true;
  /** Columns to be displayed in floating rate periods table. */
  displayedColumns: string[] = [
    'fromDate',
    'interestRate',
    'isDifferential',
    'actions'
  ];
  /** Data source for floating rate periods table. */
  dataSource: MatTableDataSource<any>;
  /** Whether another active base lending rate exists. */
  baseLendingRateAvailable = false;
  /** Date Format. */
  dateFormat = this.settingsService.dateFormat;
  /** Floating Rate Period Data. */
  floatingRatePeriodsData: any[] = [];
  /** The periods as they were loaded. */
  private savedPeriods: any[] = [];

  /** Paginator for floating rate periods table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for floating rate periods table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the floating rate data from `resolve`.
   * @param {Router} router Router for navigation.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {ProductsService} productsService Product Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Dates} dateUtils Date Utils.
   * @param {MatDialog} dialog Dialog reference.
   * @param {SettingsService} settingsService Settings Service.
   * @param {TranslateService} translateService Translate Service.
   */
  constructor() {
    this.route.data.subscribe((data: { floatingRate: any; floatingrates: any[] }) => {
      this.baseLendingRateAvailable = data.floatingrates.some(
        (rate) => rate.isBaseLendingRate && rate.isActive && rate.id !== data.floatingRate.id
      );
      this.floatingRateData = data.floatingRate;
      this.floatingRatePeriodsData = data.floatingRate.ratePeriods ? data.floatingRate.ratePeriods : [];
      this.savedPeriods = [...this.floatingRatePeriodsData];
    });
  }

  /** Fineract allows a differential period only on a non-base rate, while an active base lending rate exists. */
  get canBeDifferential(): boolean {
    return this.baseLendingRateAvailable && !this.floatingRateForm.value.isBaseLendingRate;
  }

  /** Fineract allows only one active base lending rate. */
  get hasDuplicateBaseRate(): boolean {
    return this.baseLendingRateAvailable && this.floatingRateForm.value.isBaseLendingRate;
  }

  /** Whether a period added earlier is no longer allowed to be differential. */
  get hasInvalidDifferential(): boolean {
    return !this.canBeDifferential && this.editablePeriods.some((period) => period.isDifferentialToBaseLendingRate);
  }

  /** The periods to send in an update: the ones that were not saved yet and the saved ones that have not started. */
  private get editablePeriods(): any[] {
    return this.floatingRatePeriodsData.filter((period) => this.isEditable(period));
  }

  /**
   * Whether a period can still change. Fineract keeps the saved periods that have started and refuses them in a request.
   * A period without id is new or edited here, so it is always sent and Fineract reports a date that is too early.
   * @param {any} ratePeriod Floating Rate Period.
   */
  isEditable(ratePeriod: any): boolean {
    return !ratePeriod.id || this.isUpcoming(ratePeriod);
  }

  /**
   * Whether the only period left to send has to stay. Fineract ignores an update without periods, so the upcoming
   * periods it has saved would stay active although the user deleted them.
   */
  get isLastUpcomingLocked(): boolean {
    return this.editablePeriods.length === 1 && this.savedPeriods.some((period) => this.isUpcoming(period));
  }

  /**
   * Whether a period can be deleted.
   * @param {any} ratePeriod Floating Rate Period.
   */
  canDelete(ratePeriod: any): boolean {
    return this.isEditable(ratePeriod) && !this.isLastUpcomingLocked;
  }

  private isUpcoming(ratePeriod: any): boolean {
    return dayNumber(ratePeriod.fromDate) > dayNumber(this.settingsService.businessDate);
  }

  /**
   * Sets the floating rate periods table.
   */
  ngOnInit() {
    this.createFloatingRateForm();
    this.setFloatingRates();
  }

  /**
   * Creates and sets the Floating Rate Form.
   */
  createFloatingRateForm() {
    this.floatingRateForm = this.formBuilder.group({
      name: [
        this.floatingRateData.name,
        Validators.required
      ],
      isBaseLendingRate: [this.floatingRateData.isBaseLendingRate],
      isActive: [this.floatingRateData.isActive]
    });
  }

  /**
   * Initializes the data source, paginator and sorter for floating rate periods table.
   */
  setFloatingRates() {
    this.dataSource = new MatTableDataSource(this.floatingRatePeriodsData);
    // Saved rows have the date from Fineract and new rows have the picked Date, so sort both by the day.
    this.dataSource.sortingDataAccessor = (row: any, column: string) =>
      column === 'fromDate' ? this.dateUtils.parseDate(row.fromDate).getTime() : row[column];
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  /**
   * Adds a new floating rate period.
   */
  addFloatingRatePeriod() {
    const floatingRatePeriodDialogRef = this.dialog.open(FloatingRatePeriodDialogComponent, {
      data: { canBeDifferential: this.canBeDifferential }
    });
    floatingRatePeriodDialogRef.afterClosed().subscribe((response: any) => {
      if (response) {
        this.floatingRatePeriodsData.push({
          fromDate: response.fromDate,
          interestRate: response.interestRate,
          isDifferentialToBaseLendingRate: response.isDifferentialToBaseLendingRate,
          locale: this.settingsService.language.code,
          dateFormat: this.dateFormat
        });
        this.dataSource.connect().next(this.floatingRatePeriodsData);
        this.isFloatingRateFormPristine = false;
      }
    });
  }

  /**
   * Edits floating rate period.
   * @param {any} ratePeriod Floating Rate Period.
   */
  editFloatingRatePeriod(ratePeriod: any) {
    const editFloatingRatePeriodDialogRef = this.dialog.open(FloatingRatePeriodDialogComponent, {
      data: {
        fromDate: ratePeriod.fromDate,
        interestRate: ratePeriod.interestRate,
        isDifferentialToBaseLendingRate: ratePeriod.isDifferentialToBaseLendingRate,
        isNew: true,
        canBeDifferential: this.canBeDifferential
      }
    });
    editFloatingRatePeriodDialogRef.afterClosed().subscribe((response: any) => {
      if (response) {
        this.floatingRatePeriodsData[this.floatingRatePeriodsData.indexOf(ratePeriod)] = {
          fromDate: response.fromDate,
          interestRate: response.interestRate,
          isDifferentialToBaseLendingRate: response.isDifferentialToBaseLendingRate,
          locale: this.settingsService.language.code,
          dateFormat: this.dateFormat
        };
        this.dataSource.connect().next(this.floatingRatePeriodsData);
        this.isFloatingRateFormPristine = false;
      }
    });
  }

  /**
   * Deletes the floating rate period.
   * @param {any} ratePeriod Floating Rate Period.
   */
  deleteFloatingRatePeriod(ratePeriod: any) {
    const deleteFloatingRatePeriodRef = this.dialog.open(DeleteDialogComponent, {
      data: {
        deleteContext:
          this.translateService.instant('labels.inputs.floating rate period with from date as') +
          ' ' +
          this.dateUtils.formatDate(ratePeriod.fromDate, this.dateFormat)
      }
    });
    deleteFloatingRatePeriodRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.floatingRatePeriodsData.splice(this.floatingRatePeriodsData.indexOf(ratePeriod), 1);
        this.dataSource.connect().next(this.floatingRatePeriodsData);
        this.changeDetector.markForCheck();
        this.isFloatingRateFormPristine = false;
      }
    });
  }

  /**
   * Submits the floating rate form and creates floating rate,
   * if successful redirects to view created floating rate.
   */
  submit() {
    const editablePeriods = this.editablePeriods;
    // Only the copies in the request change. The rows keep their id and date, because this page and the rate view read them.
    this.floatingRateForm.value.ratePeriods =
      editablePeriods.length > 0
        ? editablePeriods.map((floatingRatePeriod) => ({
            fromDate: this.dateUtils.formatDate(floatingRatePeriod.fromDate, this.dateFormat),
            interestRate: floatingRatePeriod.interestRate,
            isDifferentialToBaseLendingRate: floatingRatePeriod.isDifferentialToBaseLendingRate,
            locale: this.settingsService.language.code,
            dateFormat: this.dateFormat
          }))
        : undefined;
    this.productsService
      .updateFloatingRate(this.route.snapshot.paramMap.get('id'), this.floatingRateForm.value)
      .subscribe((response: any) => {
        // The edits were made on the resolved rate, so its view would show changes that are not
        // approved yet. The list loads the rates from the server instead.
        if (this.pendingApproval.handle(response, ['../../'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(
          [
            '../../',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      });
  }
}
