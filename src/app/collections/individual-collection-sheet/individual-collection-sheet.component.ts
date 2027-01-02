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
  OnDestroy,
  ViewChild,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { distinctUntilChanged, finalize, switchMap, takeUntil, tap } from 'rxjs/operators';

/** Services Import */
import { CollectionsService } from '../collections.service';
import { DataReloadService } from 'app/core/services/data-reload.service';

/** Custom Dialogs */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { confirmDiscardChanges } from 'app/shared/unsaved-changes/unsaved-changes.guard';

/** Custom Models */
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';

/** Custom Services */
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { OrganizationService } from 'app/organization/organization.service';

/**
 * Individual Collection Sheet
 */
@Component({
  selector: 'mifosx-individual-collection-sheet',
  templateUrl: './individual-collection-sheet.component.html',
  styleUrls: ['./individual-collection-sheet.component.scss'],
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
    MatPaginator
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class IndividualCollectionSheetComponent implements OnInit, OnDestroy {
  private formBuilder = inject(FormBuilder);
  private collectionsService = inject(CollectionsService);
  private organizationService = inject(OrganizationService);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private dataReloadService = inject(DataReloadService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  officesData: any;
  loanOfficerData: any = [];
  loansData: any = [];
  savingsData: any = [];
  minDate = new Date(2000, 0, 1);
  maxDate = new Date();
  collectionSheetForm: FormGroup;
  isCollapsed = false;
  collectionSheetData: any;

  private reloadContext = 'individual-collection-sheet';
  private buildDependencies$ = new Subject<void>();
  /** checks and stores the local storage values */
  Success: boolean;
  /** Bulk Disbursement Transactions Data */
  bulkDisbursementTransactionsData: {
    bulkRepaymentTransactions?: any[];
    bulkSavingsDueTransactions?: any[];
  } = {};
  /** Bulk Repayment Transactions Data */
  bulkRepaymentTransactions: any[] = [];
  /** Bulk Savings Due Data */
  bulkSavingsDueTransactions: any[] = [];
  /** Office, date and staff of the sheet on screen; the form may have changed since. */
  private sheetParameters: any = null;
  /** True while the payments are being sent, so they cannot be sent twice. */
  isSubmitting = false;
  /** True while a collection sheet is being loaded, so two requests cannot overlap. */
  isLoading = false;
  /** Checks if there is no client data in the response */
  noData = false;

  /** Columns to be displayed in loans table. */
  loansDisplayedColumns: string[] = [
    'loanAccount',
    'productName',
    'clientName',
    'totalDue',
    'charges',
    'actions'
  ];
  /** Columns to be displayed in savings table. */
  savingsDisplayedColumns: string[] = [
    'depositAccount',
    'savingsAccountNo',
    'productName',
    'clientName',
    'totalDue',
    'actions'
  ];

  /** Data source for loans table. */
  loansDataSource: MatTableDataSource<any>;
  /** Data source for savings table. */
  savingsDataSource: MatTableDataSource<any>;

  /** Paginator for table. */
  @ViewChild(MatPaginator, { read: true }) paginator: MatPaginator;
  /** Sorter for table. */
  @ViewChild(MatSort, { read: true }) sort: MatSort;

  /**
   * Retrieves the offices data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {OrganizationService} collectionsService Organization Service.
   * @param {Route} route Route.
   * @param {Dates} dateUtils Date Utils to format date.
   * @param {Dialog} dialog Dialog component.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  ngOnInit(): void {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { officesData: any }) => {
      this.officesData = data.officesData;
    });

    // Subscribe to reload events
    this.dataReloadService
      .getReloadObservable(this.reloadContext)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshData();
        this.cdr.markForCheck();
      });

    this.maxDate = this.settingsService.businessDate;
    if (localStorage.getItem('Success')) {
      localStorage.removeItem('Success');
      this.Success = true;
      setTimeout(() => {
        this.Success = false;
        this.cdr.markForCheck();
      }, 3000);
    }
    this.createCollectionSheetForm();
    this.buildDependencies();
  }

  ngOnDestroy(): void {
    this.buildDependencies$.next();
    this.buildDependencies$.complete();
    if (this.reloadContext) {
      this.dataReloadService.cleanup(this.reloadContext);
    }
  }

  /**
   * Creates the Individual Collection Sheet Form
   */
  createCollectionSheetForm() {
    this.collectionSheetForm = this.formBuilder.group({
      officeId: [
        '',
        Validators.required
      ],
      transactionDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      staffId: ['']
    });
  }

  /**
   * Checks for the office id value change
   */
  buildDependencies() {
    // Complete previous subscription before creating new one
    this.buildDependencies$.next();

    this.collectionSheetForm
      .get('officeId')
      .valueChanges.pipe(
        takeUntil(this.buildDependencies$),
        takeUntilDestroyed(this.destroyRef),
        distinctUntilChanged(),
        tap(() => {
          this.loanOfficerData = [];
          this.collectionSheetForm.get('staffId').setValue('');
        }),
        switchMap((value: any) => this.organizationService.getStaffs(value))
      )
      .subscribe((response: any) => {
        this.loanOfficerData = response;
        this.cdr.markForCheck();
      });
  }

  /**
   * Initializes the data source, paginator and sorter for loans and savings table.
   * @param {any} data
   */
  organizeData(data: any) {
    data.clients.forEach((client: any) => {
      if (client.loans) {
        client.loans.forEach((loan: any) => {
          const loanData = {
            ...loan,
            // Fineract sends the dues split by component, there is no totalDue in the response.
            totalDue: this.roundToCurrency(
              Number(loan.principalDue ?? 0) + Number(loan.interestDue ?? 0),
              loan.currency
            ),
            clientName: client.clientName,
            clientId: client.clientId
          };
          this.loansData.push(loanData);
        });
      }
      if (client.savings) {
        client.savings.forEach((saving: any) => {
          const savingData = {
            ...saving,
            clientName: client.clientName,
            clientId: client.clientId
          };
          this.savingsData.push(savingData);
        });
      }
    });
    if (this.loansData.length > 0) {
      this.loansDataSource = new MatTableDataSource(this.loansData);
      this.loansDataSource.paginator = this.paginator;
      this.loansDataSource.sort = this.sort;
    }
    if (this.savingsData.length > 0) {
      this.savingsDataSource = new MatTableDataSource(this.savingsData);
      this.savingsDataSource.paginator = this.paginator;
      this.savingsDataSource.sort = this.sort;
    }
  }

  /**
   * Gets Loan Total Due Amount
   */
  getLoanTotalDueAmount(loan: any) {
    let principalInterestDue = loan.totalDue;
    let chargesDue = loan.chargesDue;
    if (isNaN(principalInterestDue)) {
      principalInterestDue = 0;
    }
    if (isNaN(chargesDue)) {
      chargesDue = 0;
    }
    return this.roundToCurrency(Number(principalInterestDue) + Number(chargesDue), loan.currency);
  }

  /**
   * Rounds to the nearest unit of the currency. Adding decimals leaves float noise, such as
   * 100.18 + 0.2 = 100.38000000000001.
   */
  private roundToCurrency(amount: number, currency?: { decimalPlaces?: number }): number {
    const factor = 10 ** (currency?.decimalPlaces ?? 2);
    return Math.round(amount * factor) / factor;
  }

  /**
   * Returns the payment entered for a row, or undefined when it has none.
   */
  getPayment(type: 'loans' | 'savings', row: any): any {
    return type === 'loans'
      ? this.bulkRepaymentTransactions.find((payment: any) => payment.loanId === row.loanId)
      : this.bulkSavingsDueTransactions.find((payment: any) => payment.savingsId === row.savingsId);
  }

  /**
   * Shows the payment dialog box and stores the return data.
   * An account has one payment: the dialog opens with the one already entered, and confirming replaces it.
   */
  showAndStorePaymentDetails(type: 'loans' | 'savings', selectedData: any, index: number) {
    const payment = this.getPayment(type, selectedData);
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'paymentTypeId',
        label: 'Payment Type',
        value: payment?.paymentTypeId,
        options: { label: 'name', value: 'id', data: this.collectionSheetData.paymentTypeOptions },
        required: false
      }),
      new InputBase({
        controlName: 'accountNumber',
        label: 'Account #',
        value: payment?.accountNumber,
        type: 'text',
        required: false
      }),
      new InputBase({
        controlName: 'checkNumber',
        label: 'Cheque #',
        value: payment?.checkNumber,
        type: 'text',
        required: false
      }),
      new InputBase({
        controlName: 'routingCode',
        label: 'Routing Code',
        value: payment?.routingCode,
        type: 'text',
        required: false
      }),
      new InputBase({
        controlName: 'receiptNumber',
        label: 'Receipt #',
        value: payment?.receiptNumber,
        type: 'text',
        required: false
      }),
      new InputBase({
        controlName: 'bankNumber',
        label: 'Bank #',
        value: payment?.bankNumber,
        type: 'text',
        required: false
      })
    ];
    const data = {
      title: `Payment for ${type === 'loans' ? 'Loan' : 'Saving'} Id ${type === 'loans' ? selectedData.loanId : selectedData.savingsId}`,
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const showPaymentDetailsDialogRef = this.dialog.open(FormDialogComponent, { data });
    showPaymentDetailsDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        if (type === 'loans') {
          const totalDue = this.getLoanTotalDueAmount(selectedData);
          const loanTransaction: {
            loanId: any;
            transactionAmount: number;
            paymentTypeId?: string;
            accountNumber?: any;
            checkNumber?: number;
            routingCode?: string;
            receiptNumber?: number;
            bankNumber?: number;
          } = {
            loanId: selectedData.loanId,
            transactionAmount: totalDue
          };
          if (response.data.value.paymentTypeId !== '') {
            loanTransaction['paymentTypeId'] = response.data.value.paymentTypeId;
            loanTransaction['accountNumber'] = response.data.value.accountNumber;
            loanTransaction['checkNumber'] = response.data.value.checkNumber;
            loanTransaction['routingCode'] = response.data.value.routingCode;
            loanTransaction['receiptNumber'] = response.data.value.receiptNumber;
            loanTransaction['bankNumber'] = response.data.value.bankNumber;
          }
          this.bulkRepaymentTransactions = [
            ...this.bulkRepaymentTransactions.filter((item: any) => item.loanId !== loanTransaction.loanId),
            loanTransaction
          ];
        } else {
          let dueAmount = selectedData.dueAmount;
          if (isNaN(dueAmount)) {
            dueAmount = 0;
          }
          const savingsTransaction: {
            savingsId: any;
            transactionAmount: any;
            depositAccountType: number;
            accountNumber?: any;
            checkNumber?: number;
            routingCode?: string;
            receiptNumber?: number;
            bankNumber?: number;
            paymentTypeId?: string;
          } = {
            savingsId: selectedData.savingsId,
            transactionAmount: dueAmount,
            depositAccountType:
              selectedData.depositAccountType === 'Saving Deposit'
                ? 100
                : selectedData.depositAccountType === 'Recurring Deposit'
                  ? 300
                  : 400
          };
          if (response.data.value.paymentTypeId !== '') {
            savingsTransaction['paymentTypeId'] = response.data.value.paymentTypeId;
            savingsTransaction['accountNumber'] = response.data.value.accountNumber;
            savingsTransaction['checkNumber'] = response.data.value.checkNumber;
            savingsTransaction['routingCode'] = response.data.value.routingCode;
            savingsTransaction['receiptNumber'] = response.data.value.receiptNumber;
            savingsTransaction['bankNumber'] = response.data.value.bankNumber;
          }
          if (savingsTransaction.transactionAmount > 0) {
            this.bulkSavingsDueTransactions = [
              ...this.bulkSavingsDueTransactions.filter((item: any) => item.savingsId !== savingsTransaction.savingsId),
              savingsTransaction
            ];
          }
        }
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Removes the payment entered for a row; the payments of the other rows are kept.
   */
  removePayment(type: 'loans' | 'savings', row: any): void {
    if (type === 'loans') {
      this.bulkRepaymentTransactions = this.bulkRepaymentTransactions.filter(
        (payment: any) => payment.loanId !== row.loanId
      );
    } else {
      this.bulkSavingsDueTransactions = this.bulkSavingsDueTransactions.filter(
        (payment: any) => payment.savingsId !== row.savingsId
      );
    }
  }

  /**
   * Searches collection sheet data, asking first when that would drop payments that were not submitted.
   */
  previewCollectionSheet() {
    if (this.bulkRepaymentTransactions.length === 0 && this.bulkSavingsDueTransactions.length === 0) {
      this.loadCollectionSheet();
      return;
    }
    confirmDiscardChanges(this.dialog).subscribe((discard: boolean) => {
      if (discard) {
        this.loadCollectionSheet();
        this.cdr.markForCheck();
        return;
      }
      // Go back to the sheet that holds the payments, with the date they were entered for.
      this.collectionSheetForm.patchValue(this.sheetParameters);
      this.isCollapsed = true;
      this.cdr.markForCheck();
    });
  }

  /**
   * Loads the collection sheet for the selected office, date and staff.
   */
  private loadCollectionSheet() {
    if (this.isLoading) {
      return;
    }
    this.isLoading = true;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const form = this.collectionSheetForm;
    const parameters = form.value;
    const collectionSheet = {
      ...parameters,
      transactionDate: this.dateUtils.formatDate(parameters.transactionDate, dateFormat),
      dateFormat,
      locale
    };
    if (collectionSheet.staffId === '') {
      delete collectionSheet.staffId;
    }
    form.disable({ emitEvent: false });
    this.collectionsService
      .retrieveCollectionSheetData(collectionSheet)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          form.enable({ emitEvent: false });
          this.isLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((response: any) => {
        this.clearSheet();
        if (response.clients.length > 0) {
          this.collectionSheetData = response;
          this.sheetParameters = parameters;
          this.organizeData(response);
          this.isCollapsed = true;
        } else {
          this.noData = true;
          setTimeout(() => {
            this.noData = false;
            this.cdr.markForCheck();
          }, 3000);
        }
        // OnPush: the response arrives after the click, so the view has to be told to update.
        this.cdr.markForCheck();
      });
  }

  /**
   * Submit the data with all the payments data
   */
  submit() {
    if (this.isSubmitting || !this.sheetParameters) {
      return;
    }
    this.isSubmitting = true;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const transactionDate = this.dateUtils.formatDate(this.sheetParameters.transactionDate, dateFormat);
    this.bulkDisbursementTransactionsData['bulkRepaymentTransactions'] = this.bulkRepaymentTransactions;
    this.bulkDisbursementTransactionsData['bulkSavingsDueTransactions'] = this.bulkSavingsDueTransactions;
    const finalSubmitData = {
      dateFormat,
      locale,
      actualDisbursementDate: transactionDate,
      transactionDate,
      bulkDisbursementTransactions: this.bulkDisbursementTransactionsData
    };
    this.collectionsService
      .executeSaveCollectionSheet(finalSubmitData)
      .pipe(
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe(() => {
        this.reload();
        localStorage.setItem('Success', 'true');
      });
  }

  /**
   * Triggers a reload event for the collection sheet.
   */
  reload(): void {
    this.dataReloadService.triggerReload(this.reloadContext);
  }

  /**
   * Refreshes the collection sheet data when reload is triggered.
   */
  private refreshData(): void {
    // Re-create the form and rebuild dependencies
    this.isCollapsed = false;
    this.clearSheet();

    this.createCollectionSheetForm();
    this.buildDependencies();
  }

  /**
   * Drops the rows and the payments of the sheet on screen, so none of them end up in the next one.
   */
  private clearSheet(): void {
    this.collectionSheetData = null;
    this.sheetParameters = null;
    this.bulkRepaymentTransactions = [];
    this.bulkSavingsDueTransactions = [];
    this.bulkDisbursementTransactionsData = {};
    this.loansData = [];
    this.savingsData = [];
    this.loansDataSource = null;
    this.savingsDataSource = null;
  }
}
