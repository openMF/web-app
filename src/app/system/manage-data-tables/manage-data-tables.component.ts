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
  signal
} from '@angular/core';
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
import { debounceTime, finalize, map } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { SystemService } from '../system.service';
import { Datatables } from 'app/core/utils/datatables';
import {
  ALL,
  DataTable,
  columnTypeName,
  entityIcon,
  entityName,
  isMultiRow,
  matchesSearch,
  subTypeName
} from './data-table-presentation';
import { DatatableColumn } from './datatable-column.model';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** How long to wait after typing before filtering the table. */
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * Manage Data Tables component.
 *
 * Shows the data tables with a search, filters for the entity and sub type they belong to,
 * and a panel with the columns of the selected data table.
 */
@Component({
  selector: 'mifosx-manage-data-tables',
  templateUrl: './manage-data-tables.component.html',
  styleUrls: ['./manage-data-tables.component.scss'],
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
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow,
    MatTooltip,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageDataTablesComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private popoverService = inject(PopoverService);
  private systemService = inject(SystemService);
  private translateService = inject(TranslateService);
  private datatables = inject(Datatables);
  configurationWizardService = inject(ConfigurationWizardService);

  /** Columns to be displayed in manage data tables table. */
  readonly displayedColumns: string[] = [
    'registeredTableName',
    'applicationTableName',
    'entitySubType',
    'columns',
    'multiRow',
    'actions'
  ];

  readonly entityIcon = entityIcon;
  readonly entityName = entityName;
  readonly subTypeName = subTypeName;
  readonly columnTypeName = columnTypeName;
  readonly isMultiRow = isMultiRow;

  /** Filters. */
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly entityControl = new FormControl<string>(ALL, { nonNullable: true });
  readonly subTypeControl = new FormControl<string>(ALL, { nonNullable: true });

  private readonly search = toSignal(this.searchControl.valueChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS)), {
    initialValue: ''
  });
  private readonly entity = this.filterValue(this.entityControl);
  private readonly subType = this.filterValue(this.subTypeControl);

  /** Data table data. */
  readonly dataTableData = signal<DataTable[]>([]);
  readonly loading = signal(false);
  /** Name of the data table shown in the details panel. */
  readonly selectedName = signal<string | null>(null);

  readonly selectedDataTable = computed(
    () => this.dataTableData().find((dataTable) => dataTable.registeredTableName === this.selectedName()) ?? null
  );

  /** Entities that have a data table. */
  readonly entities = computed(() =>
    [...new Set(this.dataTableData().map((dataTable) => dataTable.applicationTableName))].sort((a, b) =>
      this.label(entityName(a)).localeCompare(this.label(entityName(b)))
    )
  );

  /** Sub types that have a data table. */
  readonly subTypes = computed(() =>
    [...new Set(this.dataTableData().map((dataTable) => subTypeName(dataTable.entitySubType)))]
      .filter((subType) => !!subType)
      .sort((a, b) => this.label(a).localeCompare(this.label(b)))
  );

  /** Data tables that match the search. */
  private readonly searched = computed(() =>
    this.dataTableData().filter((dataTable) => matchesSearch(this.searchText(dataTable), this.search()))
  );

  /** Data tables of each entity, among those that match the other filters. */
  readonly entityCounts = computed(() =>
    this.countBy(
      this.searched().filter((dataTable) => this.matchesSubType(dataTable)),
      (dataTable) => dataTable.applicationTableName
    )
  );

  /** Data tables of each sub type, among those that match the other filters. */
  readonly subTypeCounts = computed(() =>
    this.countBy(
      this.searched().filter((dataTable) => this.matchesEntity(dataTable)),
      (dataTable) => subTypeName(dataTable.entitySubType)
    )
  );

  /** Data tables shown in the table. */
  readonly filtered = computed(() =>
    this.searched().filter((dataTable) => this.matchesEntity(dataTable) && this.matchesSubType(dataTable))
  );

  /** Data source for manage data tables table. */
  readonly dataSource = new MatTableDataSource<DataTable>([]);

  /** Paginator for manage data tables table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for manage data tables table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of create datatables button */
  @ViewChild('createDatatableRef') createDatatableRef: ElementRef<any>;
  /* Template for popover on create datatables button */
  @ViewChild('templateCreateDatatableRef') templateCreateDatatableRef: TemplateRef<any>;
  /* Reference of list of datatables */
  @ViewChild('datatablesList') datatablesList: ElementRef<any>;
  /* Template for popover on list of datatables */
  @ViewChild('templateDatatablesList') templateDatatablesList: TemplateRef<any>;

  /**
   * Retrieves the data tables data from `resolve`.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { dataTables?: DataTable[] }) => {
      this.dataTableData.set(data.dataTables ?? []);
    });
    effect(() => {
      this.dataSource.data = this.filtered();
    });
  }

  /**
   * Sets the paginator and sorter of the manage data tables table.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (dataTable: DataTable, column: string): string | number => {
      switch (column) {
        case 'applicationTableName':
          return this.label(entityName(dataTable.applicationTableName)).toLowerCase();
        case 'entitySubType':
          return this.label(subTypeName(dataTable.entitySubType)).toLowerCase();
        case 'columns':
          return this.customColumns(dataTable).length;
        case 'multiRow':
          return isMultiRow(dataTable) ? 1 : 0;
        default:
          return dataTable.registeredTableName.toLowerCase();
      }
    };
  }

  /** Whether any filter is applied. */
  get hasFilters(): boolean {
    return !!this.searchControl.value.trim() || this.entityControl.value !== ALL || this.subTypeControl.value !== ALL;
  }

  /** Clears the search and filters. */
  clearFilters(): void {
    this.searchControl.setValue('');
    this.entityControl.setValue(ALL);
    this.subTypeControl.setValue(ALL);
  }

  /**
   * Loads the data tables again from the server, not from the HTTP cache.
   * When it fails, the error handler shows the error and the data tables stay.
   */
  refresh(): void {
    this.loading.set(true);
    this.systemService
      .getDataTables(true)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (dataTables: DataTable[]) => {
          this.dataTableData.set(dataTables ?? []);
          this.clearMissingFilters();
        },
        error: () => {}
      });
  }

  /**
   * Shows the details of a data table, or hides them when they are already shown.
   * @param dataTable The data table.
   */
  toggleDetails(dataTable: DataTable): void {
    const name = dataTable.registeredTableName;
    this.selectedName.set(this.selectedName() === name ? null : name);
  }

  /** Hides the details panel. */
  closeDetails(): void {
    this.selectedName.set(null);
  }

  /**
   * Columns that were added to a data table, without the ones the server adds to every data table.
   * @param dataTable The data table.
   */
  customColumns(dataTable: DataTable): DatatableColumn[] {
    return (dataTable.columnHeaderData ?? []).filter((column) => !this.datatables.isSystemColumn(column.columnName));
  }

  /**
   * Label of a column, as shown on the forms of the data table.
   * @param column The column.
   * @param dataTable The data table of the column.
   */
  columnLabel(column: DatatableColumn, dataTable: DataTable): string {
    return this.datatables.getDisplayLabel(column.columnName, dataTable.columnHeaderData);
  }

  private matchesEntity(dataTable: DataTable): boolean {
    return this.entity() === ALL || dataTable.applicationTableName === this.entity();
  }

  private matchesSubType(dataTable: DataTable): boolean {
    return this.subType() === ALL || subTypeName(dataTable.entitySubType) === this.subType();
  }

  /** Clears the filters whose chip is gone because its last data table was deleted. */
  private clearMissingFilters(): void {
    if (!this.entities().includes(this.entityControl.value)) {
      this.entityControl.setValue(ALL);
    }
    if (!this.subTypes().includes(this.subTypeControl.value)) {
      this.subTypeControl.setValue(ALL);
    }
  }

  private countBy(dataTables: DataTable[], key: (dataTable: DataTable) => string): Map<string, number> {
    const counts = new Map<string, number>().set(ALL, dataTables.length);
    dataTables.map(key).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    return counts;
  }

  /**
   * Text of a data table that the search looks in, in the language of the page.
   * @param dataTable The data table.
   */
  private searchText(dataTable: DataTable): string {
    return [
      dataTable.registeredTableName,
      dataTable.applicationTableName,
      this.label(entityName(dataTable.applicationTableName)),
      this.label(subTypeName(dataTable.entitySubType)),
      ...this.customColumns(dataTable).flatMap((column) => [
        column.columnName,
        this.columnLabel(column, dataTable)
      ])
    ].join(' ');
  }

  /**
   * Translation of a name, or the name itself when it has none.
   * @param name The name.
   */
  label(name: string): string {
    const key = `labels.inputs.${name}`;
    const translation = name ? this.translateService.instant(key) : '';
    return translation === key ? name : translation;
  }

  /**
   * Value of a chip filter. Clicking the selected chip clears the filter, which then selects All again.
   * @param control The filter.
   */
  private filterValue(control: FormControl<string>) {
    control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (value == null) {
        control.setValue(ALL);
      }
    });
    return toSignal(control.valueChanges.pipe(map((value) => value ?? ALL)), { initialValue: ALL });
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
    if (this.configurationWizardService.showDatatablesPage) {
      setTimeout(() => {
        this.showPopover(this.templateCreateDatatableRef, this.createDatatableRef.nativeElement, 'bottom', true);
      });
    }
    if (this.configurationWizardService.showDatatablesList) {
      setTimeout(() => {
        this.showPopover(this.templateDatatablesList, this.datatablesList.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Create data tables Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showDatatablesPage = false;
    this.configurationWizardService.showDatatablesList = false;
    this.configurationWizardService.showDatatablesForm = true;
    this.router.navigate(['/system/data-tables/create']);
  }

  /**
   * Previous Step (Manage Datables system Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showDatatablesPage = false;
    this.configurationWizardService.showDatatablesList = false;
    this.configurationWizardService.showDatatables = true;
    this.router.navigate(['/system']);
  }
}
