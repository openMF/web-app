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
  OnChanges,
  Input,
  inject
} from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { FormControl } from '@angular/forms';

/** Custom Dialogs */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

/** Custom Models */
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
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
import { TranslateService } from '@ngx-translate/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { ChargesFilterPipe } from '../../../pipes/charges-filter.pipe';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Savings Account Charges Step
 */
@Component({
  selector: 'mifosx-savings-account-charges-step',
  templateUrl: './savings-account-charges-step.component.html',
  styleUrls: ['./savings-account-charges-step.component.scss'],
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
    ChargesFilterPipe,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsAccountChargesStepComponent implements OnInit, OnChanges {
  private dialog = inject(MatDialog);
  private dateUtils = inject(Dates);
  private translateService = inject(TranslateService);
  private settingsService = inject(SettingsService);
  private cdr = inject(ChangeDetectorRef);

  /** Savings Account Product Template */
  @Input() savingsAccountProductTemplate: any;
  /** Savings Account Template */
  @Input() savingsAccountTemplate: any;
  /** Currency Code */
  @Input() currencyCode: FormControl;
  /** active Client Members in case of GSIM Account */
  @Input() activeClientMembers?: any;

  /** Charge Data */
  chargeData: any = [];
  /** Charges Data Source */
  chargesDataSource: {}[] = [];
  /** Component is pristine if there has been no changes by user interaction */
  pristine = true;
  /** The edit charge dialog while it is open. */
  private chargeDialogRef?: MatDialogRef<FormDialogComponent>;

  constructor() {
    // The dialog stays open on browser Back until the unsaved-changes guard decides; close it once the page is left.
    inject(DestroyRef).onDestroy(() => this.chargeDialogRef?.close());
  }
  /** For Edit Savings Account Form */
  isChargesPatched = false;
  /** Display columns for charges table */
  displayedColumns: string[] = [
    'name',
    'chargeCalculationType',
    'amount',
    'chargeTimeType',
    'date',
    'repaymentsEvery',
    'action'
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
    'name'
  ];

  ngOnInit() {
    if (this.savingsAccountTemplate?.id) {
      this.loadAccountCharges();
    }
  }

  ngOnChanges() {
    if (this.savingsAccountProductTemplate) {
      this.chargeData = this.savingsAccountProductTemplate.chargeOptions;
      const isSavedProduct =
        this.savingsAccountTemplate?.id &&
        this.savingsAccountTemplate.savingsProductId === this.savingsAccountProductTemplate.savingsProductId;
      if (!isSavedProduct) {
        this.chargesDataSource = (this.savingsAccountProductTemplate.charges || []).map((charge: any) => ({
          ...charge,
          id: charge.chargeId
        }));
        this.isChargesPatched = false;
      } else if (!this.isChargesPatched) {
        this.loadAccountCharges();
      }
    }
  }

  private loadAccountCharges(): void {
    // An account charge holds the calculated amount in `amount`; the value entered for the charge
    // (flat amount or percentage) is `amountOrPercentage`, which is what the form sends back.
    this.chargesDataSource = (this.savingsAccountTemplate.charges || []).map((charge: any) => ({
      ...charge,
      id: charge.chargeId,
      amount: charge.amountOrPercentage ?? charge.amount
    }));
    this.isChargesPatched = true;
  }

  /**
   * Adds the charge to charges table
   * @param {any} charge Charge
   */
  addCharge(charge: any) {
    this.chargesDataSource = this.chargesDataSource.concat([charge.value]);
    charge.value = '';
    this.pristine = false;
    this.cdr.markForCheck();
  }

  /**
   * Replaces an existing charge in `chargesDataSource`, marks the step dirty, and triggers OnPush check.
   */
  private replaceCharge(oldCharge: any, newCharge: any): void {
    const index = this.chargesDataSource.indexOf(oldCharge);
    if (index === -1 || !newCharge) {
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
        label: this.translateService.instant('labels.inputs.Amount'),
        value: charge.amount,
        type: 'number',
        required: false
      })
    ];
    const data = {
      title: this.translateService.instant('labels.heading.Edit Charge Amount'),
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editNoteDialogRef = this.openChargeDialog(data);
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        this.replaceCharge(charge, { ...charge, amount: response.data.value.amount });
      }
    });
  }

  /**
   * Edits the Charge Date
   * @param {any} charge Charge
   */
  editChargeDate(charge: any) {
    const formfields: FormfieldBase[] = [
      new DatepickerBase({
        controlName: 'date',
        label: this.translateService.instant('labels.inputs.Date'),
        value: charge.dueDate || charge.feeOnMonthDay || '',
        type: 'datetime-local',
        maxDate: this.settingsService.maxFutureDate,
        required: false
      })
    ];
    const data = {
      title: this.translateService.instant('labels.heading.Edit Charge Date'),
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editNoteDialogRef = this.openChargeDialog(data);
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        let newCharge: any;
        const date = response.data.value.date;
        switch (charge.chargeTimeType?.value) {
          case 'Specified due date':
          case 'Weekly Fee':
            // Keep the picked date itself. As text with a Spanish month it could not be read again.
            newCharge = { ...charge, dueDate: date };
            break;
          case 'Annual Fee':
          case 'Monthly Fee': {
            const dateMonthDay = this.dateUtils.formatDate(date, 'dd MMMM');
            newCharge = { ...charge, feeOnMonthDay: dateMonthDay };
            break;
          }
          default:
            return;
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
    const editNoteDialogRef = this.openChargeDialog(data);
    editNoteDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        this.replaceCharge(charge, { ...charge, feeInterval: response.data.value.feeInterval });
      }
    });
  }

  /**
   * Removes the charge from charges table
   * @param {any} charge Charge
   */
  deleteCharge(charge: any) {
    this.chargesDataSource.splice(this.chargesDataSource.indexOf(charge), 1);
    this.chargesDataSource = this.chargesDataSource.concat([]);
    this.pristine = false;
    this.cdr.markForCheck();
  }

  /**
   * Returns savings account charges
   */
  get savingsAccountCharges() {
    return { charges: this.chargesDataSource };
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
