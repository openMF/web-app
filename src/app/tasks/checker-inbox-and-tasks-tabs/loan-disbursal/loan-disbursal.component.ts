/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ViewChild,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SelectionModel } from '@angular/cdk/collections';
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
import { MatPaginator } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';

/** Dialog Imports */
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';

/** rxjs Imports */
import { finalize } from 'rxjs/operators';

/** Custom Services */
import { TasksService } from '../../tasks.service';
import { AlertService } from 'app/core/alert/alert.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { TranslateService } from '@ngx-translate/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatCheckbox } from '@angular/material/checkbox';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** One answer in the response of the batch API. */
interface BatchItem {
  requestId: number;
  statusCode: number;
  body?: string;
}

/** The parts of a Fineract error that can be shown to the user. */
interface FineractError {
  defaultUserMessage?: string;
  errors?: { defaultUserMessage?: string }[];
}

@Component({
  selector: 'mifosx-loan-disbursal',
  templateUrl: './loan-disbursal.component.html',
  styleUrls: ['./loan-disbursal.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCheckbox,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanDisbursalComponent implements AfterViewInit {
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService);
  private tasksService = inject(TasksService);
  private destroyRef = inject(DestroyRef);
  private alertService = inject(AlertService);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Loans Data */
  loans: any;
  /** Batch Requests */
  batchRequests: any[];
  /** Datasource for loans disbursal table */
  dataSource: MatTableDataSource<any>;
  /** Row Selection */
  selection: SelectionModel<any>;
  /** True until the queue is read again after a batch, so a loan can't be sent twice. */
  disbursing = false;
  /** Displayed Columns for loan disbursal data */
  displayedColumns: string[] = [
    'select',
    'client',
    'loanAccountNumber',
    'loanProduct',
    'principal'
  ];

  /**
   * Retrieves the loans data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Dialog} dialog MatDialog.
   * @param {Dates} dateUtils Date Utils.
   * @param {router} router Router.
   * @param {SettingsService} settingsService Settings Service.
   * @param {TasksService} tasksService Tasks Service.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { loansData: any }) => {
      this.loans = data.loansData.pageItems;
      this.loans = this.loans.filter((account: any) => {
        return account.status.waitingForDisbursal === true;
      });
      this.dataSource = new MatTableDataSource(this.loans);
      this.selection = new SelectionModel(true, []);
    });
  }
  @ViewChild(MatPaginator) paginator: MatPaginator;

  /** Whether every row that matches the filter is selected. */
  isAllSelected() {
    const rows = this.dataSource.filteredData;
    return rows.length > 0 && rows.every((row: any) => this.selection.isSelected(row));
  }

  /** Selects the rows that match the filter if they are not all selected; otherwise clear selection. */
  masterToggle() {
    this.isAllSelected() ? this.selection.clear() : this.selection.select(...this.dataSource.filteredData);
  }

  /** The label for the checkbox on the passed row */
  checkboxLabel(row?: any): string {
    if (!row) {
      return `${this.isAllSelected() ? 'select' : 'deselect'} all`;
    }
    return `${this.selection.isSelected(row) ? 'deselect' : 'select'} row ${row.position + 1}`;
  }

  disburseLoan() {
    const disburseLoanDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Loan Disbursal'),
        dialogContext: this.translateService.instant('labels.dialogContext.Are you sure you want to Disburse Loan')
      }
    });
    disburseLoanDialogRef.afterClosed().subscribe((response: { confirm: any }) => {
      if (response.confirm) {
        this.bulkLoanDisbursal();
      }
    });
  }

  bulkLoanDisbursal() {
    const dateFormat = this.settingsService.dateFormat;
    const actualDisbursementDate = this.dateUtils.formatDate(this.settingsService.businessDate, dateFormat);
    const locale = this.settingsService.language.code;
    const formData = {
      dateFormat,
      actualDisbursementDate,
      locale
    };
    const listSelectedAccounts = this.selection.selected;
    this.batchRequests = [];
    let reqId = 1;
    listSelectedAccounts.forEach((element: any) => {
      const url = 'loans/' + element.id + '?command=disburse';
      const bodyData = JSON.stringify(formData);
      const batchData = { requestId: reqId++, relativeUrl: url, method: 'POST', body: bodyData };
      this.batchRequests.push(batchData);
    });
    this.disbursing = true;
    this.changeDetectorRef.markForCheck();
    this.tasksService
      .submitBatchData(this.batchRequests)
      .pipe(
        finalize(() => {
          // Until the queue is read again nobody knows which of these still wait, so they can't be sent again.
          this.dataSource.data = this.dataSource.data.filter((loan: any) => !listSelectedAccounts.includes(loan));
          this.loanResource();
        })
      )
      .subscribe((response: BatchItem[]) => this.showRefusedLoans(listSelectedAccounts, response));
  }

  /** The batch itself answers 200, so a loan that Fineract refused is only visible in its own item. */
  private showRefusedLoans(accounts: { accountNo: string }[], response: BatchItem[]) {
    const refused = response
      .filter((item) => Number(item.statusCode) >= 400)
      .map((item) => {
        const error: FineractError = JSON.parse(item.body || '{}');
        const message =
          error.errors?.[0]?.defaultUserMessage ??
          error.defaultUserMessage ??
          this.translateService.instant('errors.error.server.internal.message');
        return `${accounts[item.requestId - 1].accountNo}: ${message}`;
      });
    if (refused.length > 0) {
      this.alertService.alert({
        type: this.translateService.instant('labels.heading.Loan Disbursal'),
        message: refused.join(' ')
      });
    }
  }

  loanResource() {
    this.tasksService
      .getAllLoansToBeDisbursed()
      .pipe(
        finalize(() => {
          this.disbursing = false;
          this.selection.clear();
          this.changeDetectorRef.markForCheck();
        })
      )
      .subscribe((response: any) => {
        this.loans = response.pageItems;
        this.loans = this.loans.filter((account: any) => {
          return account.status.waitingForDisbursal;
        });
        this.dataSource.data = this.loans;
      });
  }

  ngAfterViewInit() {
    this.bindPaginator();
  }

  applyFilter(filterValue: string = '') {
    this.dataSource.filter = filterValue.trim().toLowerCase();
    // A row hidden by the filter must not stay selected for the bulk action.
    const hidden = this.selection.selected.filter((row: any) => !this.dataSource.filteredData.includes(row));
    this.selection.deselect(...hidden);
    this.paginator?.firstPage();
  }

  private bindPaginator() {
    if (this.dataSource) {
      this.dataSource.paginator = this.paginator;
    }
  }
}
