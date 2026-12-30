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
  Input,
  OnChanges,
  SimpleChanges,
  inject
} from '@angular/core';
import { UntypedFormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';

/** Dialog Components */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { SettingsService } from 'app/settings/settings.service';

/** Custom Services */
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { Dates } from 'app/core/utils/dates';
import { Charge, Currency } from 'app/shared/models/general.model';
import { MatButton, MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import {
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
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { DateFormatPipe } from '../../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Fixed Deposit Account Charges Step
 */
@Component({
  selector: 'mifosx-fixed-deposit-account-charges-step',
  templateUrl: './fixed-deposit-account-charges-step.component.html',
  styleUrls: ['./fixed-deposit-account-charges-step.component.scss'],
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
    MatStepperPrevious,
    MatStepperNext,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FixedDepositAccountChargesStepComponent implements OnInit, OnChanges {
  private cdr = inject(ChangeDetectorRef);
  dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);

  /** Fixed deposits account template */
  @Input() fixedDepositsAccountTemplate: any;
  /** Fixed deposits account and product template */
  @Input() fixedDepositsAccountProductTemplate: any;
  /** Validity of fixed depsits account form */
  @Input() fixedDepositAccountFormValid: boolean;
  /** Currency Code */
  currency: Currency | null = null;

  /** Charges Data */
  chargeData: any;
  /** Charges Data Source */
  chargesDataSource: {}[] = [];
  /** Charges table columns */
  displayedColumns: string[] = [
    'name',
    'chargeCalculationType',
    'amount',
    'chargeTimeType',
    'date',
    'repaymentsEvery',
    'action'
  ];
  /** For Edit Fixed Deposits Account Form */
  isChargesPatched = false;
  /** Component is pristine if there has been no changes by user interaction */
  pristine = true;

  ngOnInit() {
    this.chargesDataSource = [];
    if (this.fixedDepositsAccountTemplate.id && this.fixedDepositsAccountTemplate.charges) {
      this.chargesDataSource = this.fixedDepositsAccountTemplate.charges.map((charge: any) => ({
        ...charge,
        id: charge.chargeId,
        // For a percentage fee, amount is 0 and the percentage is in amountOrPercentage
        amount: charge.amountOrPercentage ?? charge.amount
      }));
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (this.currency == null) {
      if (this.fixedDepositsAccountTemplate.currency) {
        this.currency = this.fixedDepositsAccountTemplate.currency;
      } else if (this.fixedDepositsAccountProductTemplate && this.fixedDepositsAccountProductTemplate.currency) {
        this.currency = this.fixedDepositsAccountProductTemplate.currency;
      }
    }
    if (this.fixedDepositsAccountProductTemplate) {
      this.chargeData = this.fixedDepositsAccountProductTemplate.chargeOptions.filter(
        (c: Charge) => c.currency.code === this.currency.code
      );
      // Load the product fees only when the product changes, so a fee removed by the user does not come back.
      if (changes.fixedDepositsAccountProductTemplate && !this.fixedDepositsAccountTemplate.id) {
        this.chargesDataSource = (this.fixedDepositsAccountProductTemplate.charges || []).map((charge: any) => ({
          ...charge,
          id: charge.chargeId
        }));
      }
    }
  }

  /**
   * Add a charge
   */
  addCharge(charge: any) {
    this.chargesDataSource = this.chargesDataSource.concat([charge.value]);
    charge.value = '';
    this.pristine = false;
  }

  /** Replaces a charge, only if it is still in the list. Selecting another product changes the list. */
  private replaceCharge(oldCharge: any, newCharge: any) {
    const index = this.chargesDataSource.indexOf(oldCharge);
    if (index === -1) {
      return;
    }
    this.chargesDataSource.splice(index, 1, newCharge);
    this.chargesDataSource = this.chargesDataSource.concat([]);
    this.cdr.markForCheck();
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
        value: charge.amount,
        type: 'number',
        required: false
      })
    ];
    const data = {
      title: 'Edit Charge Amount',
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editChargeAmountDialogRef = this.dialog.open(FormDialogComponent, { data });
    editChargeAmountDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const newCharge = { ...charge, amount: response.data.value.amount };
        this.replaceCharge(charge, newCharge);
      }
    });
    this.pristine = false;
  }

  /**
   * Formats the fee day of a monthly or annual charge for display. The value may be Fineract's
   * ISO month-day "--07-22" for a saved account, the [month, day] of the product template, or a
   * date picked in the dialog.
   * @param {any} feeOnMonthDay Fee day
   * @returns {string} Formatted fee day
   */
  formatFeeOnMonthDay(feeOnMonthDay: any): string {
    return this.dateUtils.formatMonthDay(feeOnMonthDay, 'dd MMMM', this.settingsService.dateFormat);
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
      title: 'Edit Charge Date',
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editChargeDateDialogRef = this.dialog.open(FormDialogComponent, { data });
    editChargeDateDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        let newCharge: any;
        const date = response.data.value.date;
        switch (charge.chargeTimeType.value) {
          case 'Specified due date':
          case 'Weekly Fee':
            // Keep the picked date itself. As text like 05/11/2027 it would be read again as 11 May.
            newCharge = { ...charge, dueDate: date };
            break;
          case 'Annual Fee':
            newCharge = {
              ...charge,
              feeOnMonthDay: this.dateUtils.formatDate(date, this.settingsService.dateFormat)
            };
            break;
        }
        this.replaceCharge(charge, newCharge);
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
    const editChargeFeeIntervalDialogRef = this.dialog.open(FormDialogComponent, { data });
    editChargeFeeIntervalDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const newCharge = { ...charge, feeInterval: response.data.value.feeInterval };
        this.replaceCharge(charge, newCharge);
      }
    });
    this.pristine = false;
  }

  /**
   * Delete a particular charge
   * @param charge Charge
   */
  deleteCharge(charge: any) {
    this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1);
    this.chargesDataSource = this.chargesDataSource.concat([]);
    this.pristine = false;
  }

  /**
   * Returns Fixed Deposits Account Charges Form
   */
  get fixedDepositAccountCharges() {
    return { charges: this.chargesDataSource };
  }
}
