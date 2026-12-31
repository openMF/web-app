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
  ChangeDetectorRef,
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
import { FormControl } from '@angular/forms';
import { MatButtonToggleGroup, MatButtonToggle } from '@angular/material/button-toggle';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatPrefix } from '@angular/material/form-field';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatPaginator } from '@angular/material/paginator';
import { MatSelectTrigger } from '@angular/material/select';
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
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { merge } from 'rxjs';

/** Custom Utils */
import { sanitizeCsvValue } from 'app/core/utils/csv.utils';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { OfficeTreeService } from '../offices/office-tree-service.service';

/** Custom Models */
import { Office, OfficeNode } from '../offices/office-node.model';

/** Custom Components */
import { ExternalIdentifierComponent } from '../../shared/external-identifier/external-identifier.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Employee as returned by the server. */
export interface Employee {
  id: number;
  firstname: string;
  lastname: string;
  displayName: string;
  officeId: number;
  officeName: string;
  isLoanOfficer: boolean;
  isActive: boolean;
  mobileNo?: string;
  externalId?: string;
  joiningDate?: number[] | string;
}

/** Status filter of the employees. */
export type EmployeeStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

/** Loan officer filter of the employees. */
export type LoanOfficerFilter = 'ALL' | 'YES' | 'NO';

/** A row of the employees tree table: either an office or an employee of that office. */
export interface EmployeeTreeRow {
  /** Office shown in the row, for office rows. */
  office?: OfficeNode;
  /** Employee shown in the row, for employee rows. */
  employee?: Employee;
  /** Depth of the row in the tree. */
  level: number;
  /** One entry per ancestor level, used to draw the guide lines. */
  guides: number[];
  /** Whether the employees and sub-offices of the office are shown. */
  expanded: boolean;
  /** Number of matching employees in the office and the offices below it. */
  count: number;
}

/**
 * Employees component.
 */
@Component({
  selector: 'mifosx-employees',
  templateUrl: './employees.component.html',
  styleUrls: ['./employees.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatButtonToggleGroup,
    MatButtonToggle,
    MatChipListbox,
    MatChipOption,
    MatSelectTrigger,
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
    MatPaginator,
    MatIconButton,
    MatPrefix,
    MatMenu,
    MatMenuContent,
    MatMenuItem,
    MatMenuTrigger,
    ExternalIdentifierComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EmployeesComponent implements OnInit, AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private officeTreeService = inject(OfficeTreeService);
  private popoverService = inject(PopoverService);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  protected configurationWizardService = inject(ConfigurationWizardService);

  /** Button toggle group form control for type of view. (list/tree) */
  viewGroup = new FormControl('treeView', { nonNullable: true });
  /** Search by employee name, office, mobile number or external id. */
  searchControl = new FormControl('', { nonNullable: true });
  /** Status filter. */
  statusControl = new FormControl<EmployeeStatusFilter>('ALL', { nonNullable: true });
  /** Loan officer filter. */
  loanOfficerControl = new FormControl<LoanOfficerFilter>('ALL', { nonNullable: true });

  /** Options of the status filter. */
  readonly statusOptions: EmployeeStatusFilter[] = [
    'ALL',
    'ACTIVE',
    'INACTIVE'
  ];
  /** Labels of the status filter options. */
  readonly statusLabels: Record<EmployeeStatusFilter, string> = {
    ALL: 'labels.inputs.All',
    ACTIVE: 'labels.inputs.Active',
    INACTIVE: 'labels.inputs.Inactive'
  };
  /** Options of the loan officer filter. */
  readonly loanOfficerOptions: LoanOfficerFilter[] = [
    'ALL',
    'YES',
    'NO'
  ];
  /** Labels of the loan officer filter options. */
  readonly loanOfficerLabels: Record<LoanOfficerFilter, string> = {
    ALL: 'labels.inputs.All',
    YES: 'labels.buttons.Yes',
    NO: 'labels.buttons.No'
  };

  /** All employees. */
  employees: Employee[] = [];
  /** Number of employees of each status, shown on the status filter. */
  statusCounts: Record<EmployeeStatusFilter, number> = { ALL: 0, ACTIVE: 0, INACTIVE: 0 };

  /** Offices tree. */
  private treeData: OfficeNode[] = [];
  /** All offices as a flat list. */
  private officeNodes: OfficeNode[] = [];
  /** Offices by id. */
  private officesById = new Map<number, OfficeNode>();
  /** Employees of each office, by office id, sorted by name. */
  private employeesByOffice = new Map<number, Employee[]>();
  /** Offices whose employees and sub-offices are shown. */
  private expandedOffices = new Set<OfficeNode>();
  /** Offices that were expanded before filtering, restored once the filters are cleared. */
  private expandedBeforeFilter: Set<OfficeNode> | undefined;
  /** Rows shown in the employees tree table. */
  treeRows: EmployeeTreeRow[] = [];

  /** Columns to be displayed in employees tree table. */
  treeColumns: string[] = [
    'name',
    'mobileNo',
    'joiningDate',
    'isLoanOfficer',
    'isActive',
    'actions'
  ];
  /** Columns to be displayed in employees table. */
  displayedColumns: string[] = [
    'displayName',
    'officeName',
    'mobileNo',
    'joiningDate',
    'isLoanOfficer',
    'isActive',
    'actions'
  ];
  /** Data source for employees table. */
  dataSource = new MatTableDataSource<Employee>([]);
  /** Selected employee. */
  employee: Employee | undefined;
  /** Offices from the top level down to the office of the selected employee. */
  employeePath: OfficeNode[] = [];

  /** Paginator for employees table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for employees table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /* Reference of import employees button */
  @ViewChild('buttonImportEmployees') buttonImportEmployees: ElementRef<any>;
  /* Template for popover on import employees button */
  @ViewChild('templateButtonImportEmployees') templateButtonImportEmployees: TemplateRef<any>;
  /* Reference of employees table */
  @ViewChild('tableEmployees') tableEmployees: ElementRef<any>;
  /* Template for popover on employees table */
  @ViewChild('templateTableEmployees') templateTableEmployees: TemplateRef<any>;

  /**
   * Retrieves the employees and offices data from `resolve`.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data: { employees: Employee[]; offices: Office[] }) => {
      this.setData(data.employees, data.offices);
      this.applyFilters();
    });
  }

  /**
   * Sets the employees table, and filters the tree and table as the search and filters change.
   */
  ngOnInit() {
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
    this.dataSource.sortingDataAccessor = (employee: Employee, property: string) => {
      if (property === 'joiningDate') {
        return this.getIsoDate(employee.joiningDate);
      }
      if (property === 'isLoanOfficer' || property === 'isActive') {
        return employee[property] ? 1 : 0;
      }
      return String(employee[property as keyof Employee] ?? '').toLowerCase();
    };

    // Clicking the selected status chip deselects it, so an empty selection falls back to all statuses
    this.statusControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((status) => {
      if (!status) {
        this.statusControl.setValue('ALL');
      }
    });

    merge(this.searchControl.valueChanges, this.statusControl.valueChanges, this.loanOfficerControl.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());
  }

  /**
   * Builds the offices tree and places each employee under their office.
   * @param {Employee[]} employees Employees.
   * @param {Office[]} offices Offices.
   */
  private setData(employees: Employee[], offices: Office[]) {
    this.employees = employees || [];
    const tree = this.officeTreeService.buildOfficeTree(offices || []);
    this.officesById = new Map(
      this.flatten(tree).map((office) => [
        office.id,
        office
      ])
    );

    // An employee whose office is not in the list of offices gets a top level group of its own
    for (const employee of this.employees) {
      if (!this.officesById.has(employee.officeId)) {
        const office = new OfficeNode(employee.officeName, employee.officeId);
        this.officesById.set(office.id, office);
        tree.push(office);
      }
    }

    const byName = (one: Employee, two: Employee) => (one.displayName || '').localeCompare(two.displayName || '');
    this.employeesByOffice = new Map();
    for (const employee of [...this.employees].sort(byName)) {
      const officeEmployees = this.employeesByOffice.get(employee.officeId) ?? [];
      officeEmployees.push(employee);
      this.employeesByOffice.set(employee.officeId, officeEmployees);
    }

    this.treeData = tree;
    this.officeNodes = this.flatten(tree);
    this.expandedOffices = new Set(tree);
    this.expandedBeforeFilter = undefined;
    this.statusCounts = {
      ALL: this.employees.length,
      ACTIVE: this.employees.filter((employee) => employee.isActive).length,
      INACTIVE: this.employees.filter((employee) => !employee.isActive).length
    };
    this.closeEmployee();
  }

  /**
   * Gets the given offices and all the offices below them.
   * @param {OfficeNode[]} offices Offices.
   */
  private flatten(offices: OfficeNode[]): OfficeNode[] {
    return offices.flatMap((office) => [
      office,
      ...this.flatten(office.children)
    ]);
  }

  /** Whether a search or a filter is in use. */
  private get isFiltered(): boolean {
    return (
      !!this.searchControl.value.trim() || this.statusControl.value !== 'ALL' || this.loanOfficerControl.value !== 'ALL'
    );
  }

  /**
   * Checks if an employee matches the search and the filters.
   * @param {Employee} employee Employee.
   */
  private matchesFilters(employee: Employee): boolean {
    const status = this.statusControl.value;
    if ((status === 'ACTIVE' && !employee.isActive) || (status === 'INACTIVE' && employee.isActive)) {
      return false;
    }
    const loanOfficer = this.loanOfficerControl.value;
    if ((loanOfficer === 'YES' && !employee.isLoanOfficer) || (loanOfficer === 'NO' && employee.isLoanOfficer)) {
      return false;
    }
    const search = this.searchControl.value.trim().toLowerCase();
    return !search || [
        employee.displayName,
        employee.officeName,
        employee.mobileNo,
        employee.externalId
      ].some((value) => (value || '').toLowerCase().includes(search));
  }

  /**
   * Gets the office of an employee and the offices above it, starting from the office itself.
   * @param {Employee} employee Employee.
   */
  private getOffices(employee: Employee): OfficeNode[] {
    const offices: OfficeNode[] = [];
    for (let office = this.officesById.get(employee.officeId); office; office = office.parent) {
      offices.push(office);
    }
    return offices;
  }

  /**
   * Applies the search and the filters, and opens the offices that contain matching employees so they can be seen.
   */
  private applyFilters() {
    const matching = this.employees.filter((employee) => this.matchesFilters(employee));
    if (this.isFiltered) {
      this.expandedBeforeFilter ??= this.expandedOffices;
      this.expandedOffices = new Set(matching.flatMap((employee) => this.getOffices(employee)));
    } else if (this.expandedBeforeFilter) {
      this.expandedOffices = this.expandedBeforeFilter;
      this.expandedBeforeFilter = undefined;
    }

    // Close the details of the selected employee when the filters hide them
    if (this.employee && !matching.includes(this.employee)) {
      this.closeEmployee();
    }

    this.dataSource.data = matching;
    this.updateRows();
  }

  /**
   * Updates the rows of the employees tree table.
   */
  private updateRows() {
    const matching = new Set(this.dataSource.data);
    const officeEmployees = (office: OfficeNode) =>
      (this.employeesByOffice.get(office.id) ?? []).filter((employee) => matching.has(employee));

    // Number of matching employees in each office and the offices below it
    const counts = new Map<OfficeNode, number>();
    const countEmployees = (office: OfficeNode): number => {
      const total = office.children.reduce((sum, child) => sum + countEmployees(child), officeEmployees(office).length);
      counts.set(office, total);
      return total;
    };
    this.treeData.forEach(countEmployees);

    // An office is shown only if it has matching employees; its own employees come before its sub-offices
    const rows: EmployeeTreeRow[] = [];
    const guides = (level: number) => Array.from({ length: level }, (_, index) => index);
    const addRows = (office: OfficeNode, level: number) => {
      const count = counts.get(office) ?? 0;
      if (!count) {
        return;
      }
      const expanded = this.expandedOffices.has(office);
      rows.push({ office, level, guides: guides(level), expanded, count });
      if (!expanded) {
        return;
      }
      for (const employee of officeEmployees(office)) {
        rows.push({ employee, level: level + 1, guides: guides(level + 1), expanded: false, count: 0 });
      }
      office.children.forEach((child) => addRows(child, level + 1));
    };
    this.treeData.forEach((office) => addRows(office, 0));

    this.treeRows = rows;
    this.changeDetectorRef.markForCheck();
  }

  /**
   * Tracks the rows of the tree by their office or employee, so toggling an office does not re-render every row.
   */
  trackRow = (_: number, row: EmployeeTreeRow) => row.office ?? row.employee;

  /**
   * Shows or hides the employees and sub-offices of an office row of the tree.
   * @param {EmployeeTreeRow} row Row of the tree.
   * @param {Event} event Event that triggered the toggle.
   */
  toggleRow(row: EmployeeTreeRow, event?: Event) {
    event?.stopPropagation();
    if (!row.office) {
      return;
    }
    if (this.expandedOffices.has(row.office)) {
      this.expandedOffices.delete(row.office);
    } else {
      this.expandedOffices.add(row.office);
    }
    this.updateRows();
  }

  /**
   * Shows the details of an employee row, or shows or hides the content of an office row.
   * @param {EmployeeTreeRow} row Row of the tree.
   */
  openRow(row: EmployeeTreeRow) {
    if (row.employee) {
      this.viewEmployee(row.employee);
    } else {
      this.toggleRow(row);
    }
  }

  /**
   * Checks if a keyboard event was triggered on the row itself, and not on a button inside the row.
   * @param {Event} event Keyboard event of the row.
   */
  isRowTarget(event: Event): boolean {
    return event.target === event.currentTarget;
  }

  /**
   * Expands the whole tree.
   */
  expandAll() {
    this.expandedOffices = new Set(this.officeNodes);
    this.updateRows();
  }

  /**
   * Collapses the whole tree.
   */
  collapseAll() {
    this.expandedOffices = new Set();
    this.updateRows();
  }

  /**
   * Shows the details of an employee, and opens the offices above them so their row can be seen.
   * @param {Employee} employee Employee to be viewed.
   */
  viewEmployee(employee: Employee) {
    const offices = this.getOffices(employee);
    this.employee = employee;
    this.employeePath = [...offices].reverse();
    offices.forEach((office) => this.expandedOffices.add(office));
    this.updateRows();
  }

  /**
   * Closes the details of the selected employee.
   */
  closeEmployee() {
    this.employee = undefined;
    this.employeePath = [];
  }

  /**
   * Gets the initials of an employee, shown in their avatar.
   * @param {Employee} employee Employee.
   */
  getInitials(employee: Employee): string {
    return [
      employee.firstname,
      employee.lastname
    ]
      .map((name) => (name || '').trim().charAt(0))
      .join('')
      .toUpperCase();
  }

  /**
   * Gets a date of the server in ISO format.
   * @param {number[] | string | undefined} date Date as [year, month, day] or as a string.
   */
  private getIsoDate(date: number[] | string | undefined): string {
    return Array.isArray(date) ? date.map((part) => String(part).padStart(2, '0')).join('-') : date || '';
  }

  /**
   * Downloads the employees that match the search and filters as a CSV file.
   */
  exportEmployees() {
    const header = [
      'First Name',
      'Last Name',
      'Office',
      'Loan Officer',
      'Mobile Number',
      'Joining Date',
      'External ID',
      'Status'
    ];
    const rows = this.dataSource.data.map((employee) =>
      [
        employee.firstname,
        employee.lastname,
        employee.officeName,
        employee.isLoanOfficer ? 'Yes' : 'No',
        employee.mobileNo,
        this.getIsoDate(employee.joiningDate),
        employee.externalId,
        employee.isActive ? 'Active' : 'Inactive'
      ]
        .map((value) => `"${sanitizeCsvValue(value).replace(/"/g, '""')}"`)
        .join()
    );
    const csv = [
      header.join(),
      ...rows
    ].join('\r\n');
    // The byte order mark lets spreadsheets read accented names
    const url = URL.createObjectURL(
      new Blob(
        [
          '\uFEFF',
          csv
        ],
        { type: 'text/csv;charset=utf-8' }
      )
    );
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'Employees.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
    if (this.configurationWizardService.showEmployeeList) {
      setTimeout(() => {
        this.showPopover(this.templateButtonImportEmployees, this.buttonImportEmployees.nativeElement, 'bottom', true);
      });
    }
    if (this.configurationWizardService.showEmployeeTable) {
      setTimeout(() => {
        this.showPopover(this.templateTableEmployees, this.tableEmployees.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Create Employee Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showEmployeeList = false;
    this.configurationWizardService.showEmployeeTable = false;
    this.configurationWizardService.showEmployeeForm = true;
    this.router.navigate(['/organization/employees/create']);
  }

  /**
   * Previous Step (Manage Employees) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showEmployeeList = false;
    this.configurationWizardService.showEmployeeTable = false;
    this.configurationWizardService.showCreateEmployee = true;
    this.router.navigate(['/organization']);
  }
}
