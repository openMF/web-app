/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, ViewChild, inject } from '@angular/core';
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
import { SystemService } from '../../system.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/** Data Imports */
import { appTableData, entitySubTypeData } from '../app-table-data';

/** Custom Components */
import { TranslateService } from '@ngx-translate/core';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { ColumnDialogComponent } from '../column-dialog/column-dialog.component';
import { DatatableColumn } from '../datatable-column.model';
import { MatButton, MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatTooltip } from '@angular/material/tooltip';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Edit Data Table Component.
 */
@Component({
  selector: 'mifosx-edit-data-table',
  templateUrl: './edit-data-table.component.html',
  styleUrls: ['./edit-data-table.component.scss'],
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
    MatIconButton,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditDataTableComponent implements OnInit {
  private systemService = inject(SystemService);
  private formBuilder = inject(UntypedFormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private pendingApproval = inject(PendingApprovalService);

  /** Data Table Form. */
  dataTableForm: UntypedFormGroup;
  /** Data Table Data. */
  dataTableData: any;
  entitySubTypeData = entitySubTypeData;
  showEntitySubType: boolean;
  /** Column Data. */
  columnData: DatatableColumn[];
  /** Application Table Data. */
  appTableData = appTableData;
  /** Boolean to check if form is edited or not. */
  isFormEdited = false;
  /** Data Table Changes Data. */
  dataTableChangesData: {
    apptableName: string;
    entitySubType: string;
    dropColumns?: { name: string }[];
    changeColumns: {
      name: string;
      newName?: string;
      code?: string;
      newCode?: string;
      mandatory: boolean;
      length?: number;
      unique?: boolean;
      indexed?: boolean;
    }[];
    addColumns?: {
      name?: string;
      type?: string;
      code?: string;
      mandatory?: boolean;
      length?: number;
      unique?: boolean;
      indexed?: boolean;
    }[];
  } = {
    apptableName: '',
    changeColumns: [],
    addColumns: [],
    dropColumns: [],
    entitySubType: ''
  };
  /** Data passed to dialog. */
  dataForDialog: DatatableColumn = {
    columnName: undefined,
    columnDisplayType: undefined,
    isColumnNullable: undefined,
    columnLength: undefined,
    columnCode: undefined,
    columnCodes: undefined,
    type: undefined,
    isColumnUnique: undefined,
    isColumnIndexed: undefined
  };
  /** Columns to be displayed in columns table. */
  displayedColumns: string[] = [
    'name',
    'type',
    'length',
    'code',
    'mandatory',
    'unique',
    'indexed',
    'actions'
  ];
  /** Data source for columns table. */
  dataSource: MatTableDataSource<any>;
  /** Paginator for columns table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;
  /** Sorter for columns table. */
  @ViewChild(MatSort, { static: true }) sort: MatSort;

  /**
   * Retrieves the data table and column codes data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {SystemService} systemService System Service.
   * @param {Router} router Router for navigation.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {MatDialog} dialog Dialog Reference.
   */
  constructor() {
    this.route.data.subscribe((data: { dataTable: any; columnCodes: any }) => {
      this.dataTableData = data.dataTable;

      // Get the relationship column name based on application table
      const relationshipColumnName = this.getRelationshipColumnName(this.dataTableData.applicationTableName);

      this.dataTableData.columnHeaderData.forEach((item: any) => {
        // Mark system columns (id, created_at, updated_at) and relationship column as system
        item.system = [
            'id',
            'created_at',
            'updated_at'
          ].includes(item.columnName) || item.columnName === relationshipColumnName;
      });
      this.columnData = this.dataTableData.columnHeaderData;
      this.dataForDialog.columnCodes = data.columnCodes;
    });
  }

  /**
   * Gets the relationship column name.
   * @param {string} appTableName Application table name.
   * @returns {string} Relationship column name.
   */
  getRelationshipColumnName(appTableName: string): string {
    // Map application table names to their relationship column names
    const tableToColumnMap: { [key: string]: string } = {
      m_client: 'client_id',
      m_group: 'group_id',
      m_center: 'center_id',
      m_office: 'office_id',
      m_loan: 'loan_id',
      m_wc_loan: 'wc_loan_id',
      m_savings_account: 'savings_account_id',
      m_savings_account_transaction: 'savings_transaction_id',
      m_product_loan: 'product_loan_id',
      m_wc_loan_product: 'wc_product_loan_id',
      m_savings_product: 'savings_product_id',
      m_share_product: 'share_product_id'
    };

    return tableToColumnMap[appTableName] || '';
  }

  /**
   * Create and set data table form and columns table.
   */
  ngOnInit() {
    this.initData();
    this.createDataTableForm();
    this.setColumns();
    this.dataTableForm.controls.apptableName.valueChanges.subscribe((value: any) => {
      this.showEntitySubType = value === 'm_client';
    });
  }

  /**
   * Initializes the data source, paginator and sorter for columns table.
   */
  setColumns() {
    this.dataSource = new MatTableDataSource(this.columnData);
    this.dataSource.paginator = this.paginator;
    this.dataSource.sort = this.sort;
  }

  /**
   * Initializes data table changes and column data.
   */
  initData() {
    // Remove the 'id' column if it exists (primary key for multi-row datatables)
    // but keep the relationship column visible (it's already marked as system)
    if (this.columnData.length > 0 && this.columnData[0].columnName === 'id') {
      this.columnData.shift();
    }

    this.dataTableChangesData.apptableName = this.dataTableData.applicationTableName;
    this.dataTableChangesData.entitySubType = this.dataTableData.entitySubType;
    for (let index = 0; index < this.columnData.length; index++) {
      this.columnData[index].columnDisplayType = this.getColumnType(
        this.columnData[index].columnDisplayType,
        this.columnData[index].columnType
      );
      this.columnData[index].type = 'existing';
      this.columnData[index].originalName = this.columnData[index].columnName;
    }
    this.showEntitySubType = this.dataTableData.applicationTableName === 'm_client';
  }

  /**
   * Creates the data table form.
   */
  createDataTableForm() {
    this.dataTableForm = this.formBuilder.group({
      datatableName: [
        { value: this.dataTableData.registeredTableName, disabled: true },
        Validators.required
      ],
      apptableName: [
        { value: this.dataTableData.applicationTableName, disabled: true },
        Validators.required
      ],
      entitySubType: [{ value: this.dataTableData.entitySubType, disabled: true }]
    });
  }

  /**
   * Adds a new column.
   */
  addColumn() {
    this.dataForDialog.columnName = undefined;
    this.dataForDialog.columnDisplayType = undefined;
    this.dataForDialog.columnType = undefined;
    this.dataForDialog.isColumnNullable = false;
    this.dataForDialog.isColumnUnique = false;
    this.dataForDialog.isColumnIndexed = false;
    this.dataForDialog.columnLength = undefined;
    this.dataForDialog.columnCode = undefined;
    this.dataForDialog.type = 'new';
    const addColumnDialogRef = this.dialog.open(ColumnDialogComponent, {
      data: this.dataForDialog,
      height: '450px',
      width: '400px'
    });
    addColumnDialogRef.afterClosed().subscribe((response: any) => {
      if (response !== '') {
        this.isFormEdited = true;
        const newColumn: DatatableColumn = {
          columnName: response.name,
          columnDisplayType: response.type,
          columnType: response.type === 'json' ? 'JSON' : undefined,
          isColumnNullable: !response.mandatory,
          isColumnUnique: response.unique,
          isColumnIndexed: response.indexed,
          columnLength: response.length,
          columnCode: response.code,
          type: 'new'
        };
        let alreadyExist = false;
        this.columnData.forEach((column: DatatableColumn) => {
          if (
            newColumn.columnName === column.columnName ||
            (newColumn.columnName === column.columnName &&
              newColumn.columnDisplayType === column.columnDisplayType &&
              newColumn.isColumnNullable === column.isColumnNullable)
          ) {
            alreadyExist = true;
          }
        });
        if (!alreadyExist) {
          this.dataTableChangesData.addColumns.push({
            name: response.name,
            type: response.type,
            mandatory: response.mandatory,
            unique: response.unique,
            indexed: response.indexed,
            length: response.length,
            code: response.code
          });
          this.columnData.push(newColumn);
          this.dataSource.data = this.columnData;
        }
      }
    });
  }

  /**
   * Edits column.
   * @param {any} column Column.
   */
  editColumn(column: any) {
    this.dataForDialog.columnName = column.columnName;
    this.dataForDialog.columnDisplayType = column.columnDisplayType;
    this.dataForDialog.columnType = column.columnType;
    this.dataForDialog.isColumnNullable = !column.isColumnNullable;
    this.dataForDialog.isColumnUnique = column.isColumnUnique;
    this.dataForDialog.isColumnIndexed = column.isColumnIndexed;
    this.dataForDialog.columnLength = column.columnLength;
    this.dataForDialog.columnCode = column.columnCode;
    this.dataForDialog.type = column.type;
    const editColumnDialogRef = this.dialog.open(ColumnDialogComponent, {
      data: this.dataForDialog,
      height: '450px',
      width: '400px'
    });
    editColumnDialogRef.afterClosed().subscribe((response: any) => {
      if (response !== '') {
        if (
          column.type === 'new' &&
          response.name !== column.columnName &&
          this.columnData.some((other) => other.columnName === response.name)
        ) {
          return;
        }
        this.isFormEdited = true;
        if (column.type === 'new') {
          // The dialog's form value omits disabled controls (unique is disabled for mandatory columns).
          const unique = response.unique ?? column.isColumnUnique;
          const indexed = response.indexed ?? column.isColumnIndexed;
          this.dataTableChangesData.addColumns[
            this.dataTableChangesData.addColumns.findIndex(
              (newColumn) =>
                newColumn.name === column.columnName &&
                newColumn.type === column.columnDisplayType &&
                newColumn.mandatory === !column.isColumnNullable
            )
          ] = {
            name: response.name,
            type: response.type,
            code: response.code,
            mandatory: response.mandatory,
            length: response.length,
            unique: unique,
            indexed: indexed
          };
          this.columnData[this.columnData.indexOf(column)] = {
            columnName: response.name,
            columnDisplayType: response.type,
            isColumnNullable: !response.mandatory,
            isColumnUnique: unique,
            isColumnIndexed: indexed,
            columnLength: response.length,
            columnCode: response.code,
            type: 'new'
          };
        } else if (column.type === 'existing') {
          // Fineract knows the column under the name it was saved with, so a second edit must still send that
          // name. Taken from the row, the name was already the one the first edit set, and Fineract answered
          // 403: column <new name> does not exist.
          const savedName = column.originalName ?? column.columnName;
          this.columnData[this.columnData.indexOf(column)] = {
            columnName: response.name,
            originalName: savedName,
            columnDisplayType: column.columnDisplayType,
            isColumnNullable: column.isColumnNullable,
            isColumnUnique: column.unique,
            isColumnIndexed: column.indexed,
            columnLength: column.columnLength,
            columnCode: column.columnCode,
            type: 'existing'
          };

          const index = this.dataTableChangesData.changeColumns.findIndex((newColumn) => newColumn.name === savedName);
          const change = {
            name: savedName,
            newName: response.name,
            code: column.columnCode,
            newCode: response.code,
            mandatory: response.mandatory,
            length: response.length
          };
          if (index === -1) {
            this.dataTableChangesData.changeColumns.push(change);
          } else {
            this.dataTableChangesData.changeColumns[index] = change;
          }
        }
        this.dataSource.data = this.columnData;
      }
    });
  }

  /**
   * Deletes the column.
   * @param {any} column Column.
   */
  deleteColumn(column: any) {
    const deleteColumnDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.translateService.instant('labels.inputs.Column') + ' ' + column.columnName }
    });
    deleteColumnDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.isFormEdited = true;
        this.columnData.splice(this.columnData.indexOf(column), 1);
        this.dataSource.data = this.columnData;
        if (column.type === 'existing') {
          const savedName = column.originalName ?? column.columnName;
          // A rename that is dropped again in the same visit must not be sent with the delete.
          this.dataTableChangesData.changeColumns = this.dataTableChangesData.changeColumns.filter(
            (changedColumn) => changedColumn.name !== savedName
          );
          this.dataTableChangesData.dropColumns.push({
            name: savedName
          });
        } else if (column.type === 'new') {
          this.dataTableChangesData.addColumns.splice(
            this.dataTableChangesData.addColumns.findIndex(
              (newColumn) =>
                newColumn.name === column.columnName &&
                newColumn.type === column.columnDisplayType &&
                newColumn.mandatory === !column.isColumnNullable
            ),
            1
          );
        }
      }
    });
  }

  /**
   * Returns the modified Column Type.
   * @param {string} columnDisplayType Column Display Type.
   * @returns {string} Column Type.
   */
  getColumnType(columnDisplayType: string, columnType?: string): string {
    return this.normalizeColumnType(columnDisplayType, columnType);
  }

  normalizeColumnType(columnDisplayType: string, columnType?: string): string {
    if (columnDisplayType === 'TEXT' && columnType && columnType.toString().toLowerCase() === 'json') {
      return 'json';
    }
    switch (columnDisplayType) {
      case 'INTEGER': {
        return 'Number';
      }
      case 'CODELOOKUP': {
        return 'Dropdown';
      }
      case 'JSON':
      case 'json': {
        return 'json';
      }
      default: {
        return columnDisplayType[0] + columnDisplayType.substring(1).toLowerCase();
      }
    }
  }

  /**
   * Submits the data table form and updates data table,
   * if successful redirects to view updated data table.
   */
  submit() {
    if (!this.dataTableChangesData.addColumns || this.dataTableChangesData.addColumns.length === 0) {
      this.dataTableChangesData.addColumns = undefined;
    }
    if (!this.dataTableChangesData.changeColumns || this.dataTableChangesData.changeColumns.length === 0) {
      this.dataTableChangesData.changeColumns = undefined;
    }
    if (!this.dataTableChangesData.dropColumns || this.dataTableChangesData.dropColumns.length === 0) {
      this.dataTableChangesData.dropColumns = undefined;
    }
    this.systemService
      .updateDataTable(this.dataTableChangesData, this.dataTableData.registeredTableName)
      .subscribe((response: any) => {
        // With maker-checker on, nothing is changed yet, so say the request went for approval.
        this.pendingApproval.handle(response);
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }
}
