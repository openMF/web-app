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
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

/** Custom Services */
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { SettingsService } from 'app/settings/settings.service';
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
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Recurring Deposit Account Charges Step
 */
@Component({
  selector: 'mifosx-recurring-deposits-account-charges-step',
  templateUrl: './recurring-deposits-account-charges-step.component.html',
  styleUrls: ['./recurring-deposits-account-charges-step.component.scss'],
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
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecurringDepositsAccountChargesStepComponent implements OnInit, OnChanges {
  private cdr = inject(ChangeDetectorRef);
  dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private settingsService = inject(SettingsService);

  @Input() recurringDepositsAccountTemplate: any;
  @Input() recurringDepositsAccountProductTemplate: any;
  @Input() currencyCode: UntypedFormControl;
  @Input() recurringDepositAccountFormValid: boolean;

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
  /** Component is pristine if there has been no changes by user interaction */
  pristine = true;
  /** For Edit Recurring Deposits Account Form */
  isChargesPatched = false;
  /** Currency Code */
  currency: Currency | null = null;

  ngOnInit() {
    this.chargesDataSource = [];
    if (this.recurringDepositsAccountTemplate.id && this.recurringDepositsAccountTemplate.charges) {
      this.chargesDataSource = this.recurringDepositsAccountTemplate.charges.map((charge: any) => ({
        ...charge,
        id: charge.chargeId,
        // For a percentage fee, amount is 0 and the percentage is in amountOrPercentage
        amount: charge.amountOrPercentage ?? charge.amount
      }));
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (this.currency == null) {
      if (this.recurringDepositsAccountTemplate.currency) {
        this.currency = this.recurringDepositsAccountTemplate.currency;
      } else if (
        this.recurringDepositsAccountProductTemplate &&
        this.recurringDepositsAccountProductTemplate.currency
      ) {
        this.currency = this.recurringDepositsAccountProductTemplate.currency;
      }
    }
    if (this.recurringDepositsAccountProductTemplate) {
      this.chargeData = this.recurringDepositsAccountProductTemplate.chargeOptions.filter(
        (c: Charge) => c.currency.code === this.currency.code
      );
      // Load the product fees only when the product changes, so a fee removed by the user does not come back.
      if (changes.recurringDepositsAccountProductTemplate && !this.recurringDepositsAccountTemplate.id) {
        this.chargesDataSource = (this.recurringDepositsAccountProductTemplate.charges || []).map((charge: any) => ({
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
    this.pristine = false;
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
    const editNoteDialogRef = this.dialog.open(FormDialogComponent, { data });
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const newCharge = { ...charge, amount: response.data.value.amount };
        this.replaceCharge(charge, newCharge);
      }
    });
  }

  /** Shows the fee day of a monthly or annual charge without a year. */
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
    const editNoteDialogRef = this.dialog.open(FormDialogComponent, { data });
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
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
    const editNoteDialogRef = this.dialog.open(FormDialogComponent, { data });
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const newCharge = { ...charge, feeInterval: response.data.value.feeInterval };
        this.replaceCharge(charge, newCharge);
      }
    });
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
      if (response?.delete && this.chargesDataSource.includes(charge)) {
        this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1);
        this.chargesDataSource = this.chargesDataSource.concat([]);
        this.pristine = false;
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * Returns Recurring Deposits Account Charges Form
   */
  get recurringDepositAccountCharges() {
    return {
      charges: this.chargesDataSource
    };
  }
}
