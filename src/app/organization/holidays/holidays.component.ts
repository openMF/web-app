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
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { FormControl, ReactiveFormsModule } from '@angular/forms';

/** rxjs Imports */
import { of, take } from 'rxjs';

/** Custom Services */
import { OrganizationService } from '../organization.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Holidays component.
 */
@Component({
  selector: 'mifosx-holidays',
  templateUrl: './holidays.component.html',
  styleUrls: ['./holidays.component.scss'],
  providers: [DateFormatPipe],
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
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HolidaysComponent implements OnInit, AfterViewInit {
  private organizationService = inject(OrganizationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private destroyRef = inject(DestroyRef);
  private dateFormatPipe = inject(DateFormatPipe);

  /** Office selector. */
  officeSelector = new FormControl();
  /** Holidays data. */
  holidaysData: any;
  /** Offices data. */
  officeData: any;
  /** Columns to be displayed in holidays table. */
  displayedColumns: string[] = [
    'name',
    'fromDate',
    'toDate',
    'repaymentsRescheduledTo',
    'status'
  ];
  /** Data source for holidays table. */
  dataSource: MatTableDataSource<any>;
  /** Active filter text preserved across office changes. */
  private filterValue = '';

  /** Paginator for holidays table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for holidays table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create holiday button */
  @ViewChild('buttonCreateHoliday') buttonCreateHoliday: ElementRef<any>;
  /* Template for popover on create holiday button */
  @ViewChild('templateButtonCreateHoliday') templateButtonCreateHoliday: TemplateRef<any>;
  /* Reference of filter */
  @ViewChild('filterRef') filterRef: ElementRef<any>;
  /* Template to show popover on filter */
  @ViewChild('templateFilterRef') templateFilterRef: TemplateRef<any>;

  /**
   * Retrieves the offices data from `resolve`.
   * @param {OrganizationService} organizationService Organization Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {Router} router Router.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { offices: any }) => {
      this.officeData = data.offices;
    });
  }

  /**
   * Filters data in holidays table based on passed value.
   * @param {string} filterValue Value to filter data.
   */
  applyFilter(filterValue: string) {
    this.filterValue = filterValue.trim().toLowerCase();
    if (this.dataSource) {
      this.dataSource.filter = this.filterValue;
    }
  }

  /**
   * Retrieves holidays data on changing office.
   */
  ngOnInit() {
    this.onChangeOffice();
  }

  /**
   * Retrieves the holidays data on changing office and sets the holidays table.
   */
  onChangeOffice() {
    this.officeSelector.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((officeId = this.officeSelector.value) => {
        this.holidaysData = [];
        this.organizationService
          .getHolidays(officeId)
          .pipe(take(1))
          .subscribe((holidays: any) => {
            this.holidaysData = holidays.filter((holiday: any) => holiday.status.value !== 'Deleted');
            this.setHolidays();
          });
      });
  }

  /**
   * Initializes the data source, paginator and sorter for holidays table.
   */
  setHolidays() {
    this.dataSource = new MatTableDataSource(this.holidaysData);
    this.dataSource.sortingDataAccessor = (holiday: any, property: string) => {
      switch (property) {
        case 'name':
          return (holiday.name ?? '').toLowerCase();
        case 'fromDate':
          return this.toSortableDate(holiday.fromDate);
        case 'toDate':
          return this.toSortableDate(holiday.toDate);
        case 'repaymentsRescheduledTo':
          return holiday.reschedulingType === 1
            ? Number.MAX_SAFE_INTEGER
            : this.toSortableDate(holiday.repaymentsRescheduledTo);
        case 'status':
          return (holiday.status?.value ?? '').toLowerCase();
        default:
          return holiday[property];
      }
    };
    this.dataSource.filterPredicate = (holiday: any, filter: string) => {
      const normalized = filter.trim().toLowerCase();
      const rescheduledText =
        holiday.reschedulingType === 1 ? 'next repayment date' : this.formatFilterDate(holiday.repaymentsRescheduledTo);
      return (
        (holiday.name ?? '').toLowerCase().includes(normalized) ||
        this.formatFilterDate(holiday.fromDate).includes(normalized) ||
        this.formatFilterDate(holiday.toDate).includes(normalized) ||
        rescheduledText.includes(normalized) ||
        (holiday.status?.value ?? '').toLowerCase().includes(normalized)
      );
    };
    this.dataSource.filter = this.filterValue;
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  private toSortableDate(value: unknown): number {
    if (Array.isArray(value)) {
      const [
        year = 0,
        month = 0,
        day = 0
      ] = value;
      return year * 10000 + month * 100 + day;
    }
    return value ? new Date(value as string | Date).getTime() || 0 : 0;
  }

  private formatFilterDate(value: unknown): string {
    const formatted = String(this.dateFormatPipe.transform(value) ?? '').toLowerCase();
    if (Array.isArray(value)) {
      const [
        year = 0,
        month = 0,
        day = 0
      ] = value;
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return `${iso} ${formatted}`.trim();
    }
    return `${String(value ?? '').toLowerCase()} ${formatted}`.trim();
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
    if (this.configurationWizardService.showHolidayPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonCreateHoliday, this.buttonCreateHoliday.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showHolidayFilter) {
      setTimeout(() => {
        this.showPopover(this.templateFilterRef, this.filterRef.nativeElement, 'bottom', true);
      });
    }
  }

  /**
   * Next Step (Create Employee) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showHolidayPage = false;
    this.configurationWizardService.showHolidayFilter = false;
    this.configurationWizardService.showCreateEmployee = true;
    this.router.navigate(['/organization']);
  }

  /**
   * Previous Step (Manage Holidays) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showHolidayPage = false;
    this.configurationWizardService.showHolidayFilter = false;
    this.configurationWizardService.showCreateHoliday = true;
    this.router.navigate(['/organization']);
  }
}
