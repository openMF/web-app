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
  DestroyRef,
  OnInit,
  Input,
  OnChanges,
  SimpleChanges,
  inject
} from '@angular/core';
// import { FormControl } from '@angular/forms';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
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

/** Dialog Components */
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

/** Custom Services */
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { ActivatedRoute } from '@angular/router';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatDivider } from '@angular/material/divider';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TranslateService } from '@ngx-translate/core';
import { LoanCharge } from 'app/loans/models/loan-charge.model';
import { ChargeAppliesToCode, isDownPaymentCharge } from 'app/products/charges/models/charge.model';
import { LoanProducts } from 'app/products/loan-products/loan-products';

const INSTALLMENT_FEE_TIME_TYPE_ID = 8;

/**
 * Recurring Deposit Account Charges Step
 */
@Component({
  selector: 'mifosx-loans-account-charges-step',
  templateUrl: './loans-account-charges-step.component.html',
  styleUrls: ['./loans-account-charges-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatIconButton,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatDivider,
    MatStepperPrevious,
    MatStepperNext,
    DateFormatPipe,
    FormatNumberPipe,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoansAccountChargesStepComponent implements OnInit, OnChanges {
  dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private settingsService = inject(SettingsService);
  private translateService = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  // @Input loansAccountProductTemplate: LoansAccountProductTemplate
  @Input() loansAccountProductTemplate: any;
  // @Imput loansAccountTemplate: LoansAccountTemplate
  @Input() loansAccountTemplate: any;
  // @Input() loansAccountFormValid: LoansAccountFormValid
  @Input() loansAccountFormValid: boolean;
  /** active Client Members in case of GSIM Account */
  @Input() activeClientMembers?: any;
  // returns the chosen savings account linked to the loan account
  @Input() loansSavingsAccountLinked: any;
  /** `enableDownPayment` of this loan from the Terms step; `undefined` when the product has no down payment. */
  @Input() loanEnableDownPayment?: boolean;

  /** Charges Data */
  chargeData: any;
  /** Charges Data Source */
  chargesDataSource: {}[] = [];
  /** Overdue Charges Data Source */
  overDueChargesDataSource: {}[] = [];
  /** Collateral Data Source */
  collateralDataSource: {}[] = [];
  /** Charges table columns */
  chargesDisplayedColumns: string[] = [
    'name',
    'chargeCalculationType',
    'amount',
    'chargeTimeType',
    'date',
    'action'
  ];
  /** Columns to be displayed in overdue charges table. */
  overdueChargesDisplayedColumns: string[] = [
    'name',
    'type',
    'amount',
    'collectedon'
  ];
  /** Table Data Source */
  dataSource: any;
  /** Check for select all the Clients List */
  selectAllItems = false;
  /** Loan Purpose Options */
  loanPurposeOptions: string[] = [];
  /** Table Displayed Columns */
  displayedColumn: string[] = [
    'check',
    'id',
    'name',
    'purpose',
    'amount'
  ];
  /** Component is pristine if there has been no changes by user interaction */
  pristine = true;
  /** The edit charge dialog while it is open. */
  private chargeDialogRef?: MatDialogRef<FormDialogComponent>;
  /** Check if value of collateral added  is more than principal amount */
  isCollateralSufficient = false;
  /** Total value of all collateral added to a loan */
  totalCollateralValue: any = 0;
  loanId: any = null;

  /**
   * Loans Account Charges Form Step
   * @param {dialog} MatDialog Mat Dialog
   * @param {Dates} dateUtils Date Utils
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.loanId = this.route.snapshot.params['loanId'];
    // The dialog stays open on browser Back until the unsaved-changes guard decides; close it once the page is left.
    inject(DestroyRef).onDestroy(() => this.chargeDialogRef?.close());
  }

  ngOnInit() {
    if (this.loansAccountTemplate && this.loansAccountTemplate.charges) {
      this.chargesDataSource =
        this.loansAccountTemplate.charges
          .filter((loanCharge: LoanCharge) => this.downPaymentChargesAllowed || !isDownPaymentCharge(loanCharge))
          .map((loanCharge: LoanCharge) => {
            const amount = this.savedChargeAmount(loanCharge);
            return {
              ...loanCharge,
              amount,
              id: loanCharge.id,
              chargeId: loanCharge.chargeId
            };
          }) || [];
    }
    this.dataSource = new MatTableDataSource<any>(this.activeClientMembers);
  }

  /**
   * Executes on change of input values
   */
  ngOnChanges(changes: SimpleChanges = {}) {
    if (this.loansAccountProductTemplate) {
      this.loanPurposeOptions = this.loansAccountProductTemplate.loanPurposeOptions;
      this.chargeData = this.loansAccountProductTemplate.chargeOptions;
      // filter chargeData to have charges that have chargePaymentMode not 'Account Transfer' if no savings account is linked
      const hasLinkedGSIMAccount = this.loansAccountTemplate?.gsimData?.groupId != null;
      if (!this.loansSavingsAccountLinked && !hasLinkedGSIMAccount) {
        this.chargeData = this.chargeData.filter(
          (charge: any) => charge.chargePaymentMode?.value != 'Account transfer'
        );
      }
      if (!this.downPaymentChargesAllowed) {
        this.chargeData = this.chargeData.filter((charge: any) => !isDownPaymentCharge(charge));
      }
      if (this.loansAccountProductTemplate.overdueCharges) {
        this.overDueChargesDataSource = this.loansAccountProductTemplate.overdueCharges;
      }
      // Only a new template re-seeds the table: any other input (form validity, which follows this step's
      // own `pristine`, or the down payment toggle) would otherwise drop the user's charge edits.
      if ('loansAccountProductTemplate' in changes || 'loansAccountTemplate' in changes) {
        this.seedCharges();
      }
      this.removeUnsupportedDownPaymentCharges();
    }
  }

  /** Fineract rejects a down payment fee unless this loan has down payment enabled and a Progressive schedule. */
  private get downPaymentChargesAllowed(): boolean {
    return (
      this.loanEnableDownPayment !== false &&
      LoanProducts.supportsDownPaymentCharges(
        this.loansAccountProductTemplate?.product?.enableDownPayment,
        this.loansAccountProductTemplate?.loanScheduleType?.code
      )
    );
  }

  private seedCharges() {
    const isModification = this.loanId != null;
    // On Modify, fill the table from the product only when the officer picks another product, so an application
    // saved without charges does not get the product's charges back.
    const isOtherProduct = this.loansAccountProductTemplate.product?.id !== this.loansAccountTemplate?.loanProductId;
    if (
      (!isModification || isOtherProduct) &&
      this.loansAccountProductTemplate.charges &&
      this.loansAccountProductTemplate.charges.length > 0 &&
      this.chargesDataSource.length === 0
    ) {
      this.chargesDataSource =
        this.loansAccountProductTemplate.charges.map((charge: any) => ({
          ...charge,
          chargeId: charge.chargeId || charge.id
        })) || [];
    } else if (isModification && this.loansAccountTemplate && this.loansAccountTemplate.charges) {
      this.chargesDataSource =
        this.loansAccountTemplate.charges.map((loanCharge: LoanCharge) => {
          const amount = this.savedChargeAmount(loanCharge);
          return {
            ...loanCharge,
            amount,
            id: loanCharge.id,
            chargeId: loanCharge.chargeId
          };
        }) || [];
    }
  }

  private removeUnsupportedDownPaymentCharges() {
    if (this.downPaymentChargesAllowed || !this.chargesDataSource.some((charge) => isDownPaymentCharge(charge))) {
      return;
    }
    this.chargesDataSource = this.chargesDataSource.filter((charge) => !isDownPaymentCharge(charge));
    this.pristine = false;
  }

  /**
   * Add a charge
   */
  addCharge(charge: any) {
    const { id, ...chargeOption } = charge.value;
    const newCharge = { ...chargeOption, chargeId: id };
    this.chargesDataSource = this.chargesDataSource.concat([newCharge]);
    charge.value = '';
    this.pristine = false;
  }

  /**
   * Edits the Charge Amount
   * @param {any} charge Charge
   */
  editChargeAmount(charge: any) {
    const formfields: FormfieldBase[] = [
      new InputBase({
        controlName: 'amount',
        label: 'Amount',
        // Same value as the table and the request. For a percentage fee it is the rate.
        value: charge.amount,
        type: 'number',
        step: 'any',
        required: false
      })
    ];
    const data = {
      title:
        this.translateService.instant('labels.buttons.Edit') +
        ' ' +
        this.translateService.instant('labels.inputs.Charge Amount'),
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editNoteDialogRef = this.openChargeDialog(data);
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const newCharge = { ...charge, amount: response.data.value.amount };
        this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1, newCharge);
        this.chargesDataSource = this.chargesDataSource.concat([]);
        this.cdr.markForCheck();
      }
    });
    this.pristine = false;
  }

  /**
   * Edits the Charge Date
   * @param {any} charge Charge
   */
  editChargeDate(charge: any) {
    const formfields: FormfieldBase[] = [
      new DatepickerBase({
        controlName: 'date',
        label: 'Date',
        value: charge.dueDate || charge.feeOnMonthDay || '',
        type: 'datetime-local',
        maxDate: this.settingsService.maxFutureDate,
        required: false
      })
    ];
    const data = {
      title:
        this.translateService.instant('labels.buttons.Edit') +
        ' ' +
        this.translateService.instant('labels.inputs.Charge Date'),
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editNoteDialogRef = this.openChargeDialog(data);
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        let newCharge: any;
        const date = response.data.value.date;
        switch (charge.chargeTimeType.value) {
          case 'Specified due date':
          case 'Weekly Fee':
            // Keep the picked date itself. As text like 05/11/2027 it could be read again as another day.
            newCharge = { ...charge, dueDate: date };
            break;
          case 'Annual Fee':
            newCharge = {
              ...charge,
              feeOnMonthDay: this.dateUtils.formatDate(date, this.settingsService.dateFormat)
            };
            break;
        }
        this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1, newCharge);
        this.chargesDataSource = this.chargesDataSource.concat([]);
        this.cdr.markForCheck();
      }
    });
    this.pristine = false;
  }

  /**
   * Edits the Charge Fee Interval
   * @param {any} charge Charge
   */
  editChargeFeeInterval(charge: any) {
    const formfields: FormfieldBase[] = [
      new InputBase({
        controlName: 'feeInterval',
        label: 'Fee Interval',
        value: charge.feeInterval,
        type: 'text',
        required: false
      })
    ];
    const data = {
      title: 'Edit Charge Fee Interval',
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editNoteDialogRef = this.openChargeDialog(data);
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const newCharge = { ...charge, feeInterval: response.data.value.feeInterval };
        this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1, newCharge);
        this.chargesDataSource = this.chargesDataSource.concat([]);
        this.cdr.markForCheck();
      }
    });
    this.pristine = false;
  }

  /**
   * Delete a particular charge
   * @param charge Charge
   */
  deleteCharge(charge: any) {
    const deleteChargeDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `charge ${charge.name}` }
    });
    deleteChargeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1);
        this.chargesDataSource = this.chargesDataSource.concat([]);
        this.pristine = false;
        this.cdr.markForCheck();
      }
    });
  }

  get isValid() {
    return true;
    // !this.activeClientMembers ||
    // this.selectedClientMembers?.selectedMembers?.reduce((acc: any, cur: any) => acc + (cur.principal ?? 0), 0) > 0
  }

  /**
   * Returns Loans Account Charges and Collateral Form
   */
  get loansAccountCharges() {
    return {
      charges: this.chargesDataSource
    };
  }

  get selectedClientMembers() {
    return { selectedMembers: this.activeClientMembers.filter((item: any) => item.selected) };
  }

  /** Toggle all checks */
  toggleSelects() {
    for (const member of this.activeClientMembers) {
      member.selected = this.selectAllItems;
    }
  }

  /** Check if all the checks are selected */
  toggleSelect() {
    const len = this.activeClientMembers.length;
    this.selectAllItems =
      len === 0 ? false : this.activeClientMembers.filter((item: any) => item.selected).length === len;
  }

  private savedChargeAmount(charge: LoanCharge): number {
    if (this.isPercentageCharge(charge)) {
      return charge.percentage;
    }
    // Fineract returns the total in amount but expects the fee for one installment on update.
    if (
      charge.chargeTimeType?.id === INSTALLMENT_FEE_TIME_TYPE_ID &&
      charge.chargeCalculationType.code === ChargeAppliesToCode.ChargeCalculationTypeFlat
    ) {
      return charge.amountOrPercentage ?? charge.amount;
    }
    return charge.amount;
  }

  private isPercentageCharge(loanCharge: LoanCharge): boolean {
    return loanCharge.chargeCalculationType.code.includes('.percent.');
  }

  /**
   * True while an edit charge dialog is open with a changed value that is not confirmed yet.
   */
  hasChargeDraft(): boolean {
    return !!this.chargeDialogRef?.componentInstance?.form?.dirty;
  }

  /** Opens an edit charge dialog and keeps track of it while it is open. */
  private openChargeDialog(data: any): MatDialogRef<FormDialogComponent> {
    const dialogRef = this.dialog.open(FormDialogComponent, { data, closeOnNavigation: false });
    this.chargeDialogRef = dialogRef;
    dialogRef.afterClosed().subscribe(() => {
      if (this.chargeDialogRef === dialogRef) {
        this.chargeDialogRef = undefined;
      }
    });
    return dialogRef;
  }
}
