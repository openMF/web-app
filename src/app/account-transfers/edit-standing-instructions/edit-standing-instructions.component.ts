/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, Validators, FormControl, ReactiveFormsModule } from '@angular/forms';

/** Custom Services */
import { AccountTransfersService } from '../account-transfers.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { notBeforeDateValidator } from 'app/shared/validators/not-before-date.validator';
import { SAVINGS_ACCOUNT_TYPE_ID } from '../standing-instruction-account-type';

/**
 * Edit Standing Instructions
 */
@Component({
  selector: 'mifosx-edit-standing-instructions',
  templateUrl: './edit-standing-instructions.component.html',
  styleUrls: ['./edit-standing-instructions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditStandingInstructionsComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private accountTransfersService = inject(AccountTransfersService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);

  /** Standing Instructions Data */
  standingInstructionsData: any;
  /** Standing Instructions Id */
  standingInstructionsId: any;
  /** Allow Client Edit */
  allowclientedit = false;
  /** Edit Standing Instructions form. */
  editStandingInstructionsForm: FormGroup;
  /** Priority Type Data */
  priorityTypeData: any;
  /** Status Type Data */
  statusTypeData: any;
  /** Instruction Type Data  */
  instructionTypeData: any;
  /** Recurrence Type Data */
  recurrenceTypeData: any;
  /** Recurrence Frequency Type Data */
  recurrenceFrequencyTypeData: any;
  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date(2100, 0, 1);

  /**
   * Retrieves the standing instructions template from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {FormBuilder} formBuilder Form Builder
   * @param {Router} router Router
   * @param {AccountTransfersService} accountTransfersService Account Transfers Service
   * @param {SettingsService} settingsService Settings Service
   * @param {Dates} dateUtils Date Utils
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { standingInstructionsDataAndTemplate: any }) => {
        this.standingInstructionsData = data.standingInstructionsDataAndTemplate;
        this.standingInstructionsId = data.standingInstructionsDataAndTemplate.id;
        // Fineract does not store the destination. Another client is Within Bank, the same client is Own Account.
        this.allowclientedit =
          this.standingInstructionsData.fromClient.id !== this.standingInstructionsData.toClient.id;
        this.setOptions();
      });
  }

  /**
   * Creates and sets the edit standing instructions form.
   */
  ngOnInit() {
    this.createEditStandingInstructionsForm();
    this.editStandingInstructionsForm.patchValue({
      name: this.standingInstructionsData.name,
      applicant: this.standingInstructionsData.fromClient.displayName,
      type: this.standingInstructionsData.transferType.value,
      priority: this.standingInstructionsData.priority.id,
      status: this.standingInstructionsData.status.id,
      fromAccountType: this.standingInstructionsData.fromAccountType.value,
      fromAccount: this.standingInstructionsData.fromAccount.productName,
      destination: this.allowclientedit ? 'Within Bank' : 'Own Account',
      toOffice: this.standingInstructionsData.toOffice.name,
      toClientId: this.standingInstructionsData.toClient.displayName,
      toAccountType: this.standingInstructionsData.toAccountType.value,
      toAccount: this.standingInstructionsData.toAccount.productName,
      instructionType: this.standingInstructionsData.instructionType.id,
      amount: this.standingInstructionsData.amount,
      allowPartialTransfer: !!this.standingInstructionsData.allowPartialTransfer,
      validFrom: this.standingInstructionsData.validFrom && new Date(this.standingInstructionsData.validFrom),
      validTill: this.standingInstructionsData.validTill && new Date(this.standingInstructionsData.validTill),
      recurrenceType: this.standingInstructionsData.recurrenceType.id,
      recurrenceInterval: this.standingInstructionsData.recurrenceInterval,
      // An As per dues instruction has no recurrence frequency.
      recurrenceFrequency: this.standingInstructionsData.recurrenceFrequency?.id,
      recurrenceOnMonthDay: this.getRecurrenceOnMonthDay()
    });
  }

  /**
   * The saved day of the month the instruction runs on, in the current year for the date picker.
   * Fineract returns it as recurrenceOnDay and recurrenceOnMonth (1-12); both are 0 when no day is set.
   */
  getRecurrenceOnMonthDay(): Date | null {
    const day = this.standingInstructionsData.recurrenceOnDay;
    const month = this.standingInstructionsData.recurrenceOnMonth;
    if (!day || !month) {
      return null;
    }
    return new Date(new Date().getFullYear(), month - 1, day);
  }

  /**
   * Creates the standing instructions form.
   */
  createEditStandingInstructionsForm() {
    this.editStandingInstructionsForm = this.formBuilder.group({
      name: [{ value: '', disabled: true }],
      applicant: [{ value: '', disabled: true }],
      type: [{ value: '', disabled: true }],
      priority: [
        '',
        Validators.required
      ],
      status: [
        '',
        Validators.required
      ],
      fromAccountType: [{ value: '', disabled: true }],
      fromAccount: [{ value: '', disabled: true }],
      destination: [{ value: '', disabled: true }],
      toOffice: [{ value: '', disabled: true }],
      toClientId: [{ value: '', disabled: true }],
      toAccountType: [{ value: '', disabled: true }],
      toAccount: [{ value: '', disabled: true }],
      instructionType: '',
      amount: '',
      allowPartialTransfer: false,
      validFrom: [
        '',
        Validators.required
      ],
      validTill: [
        '',
        [
          Validators.required,
          notBeforeDateValidator(() => this.editStandingInstructionsForm?.get('validFrom').value)
        ]
      ],
      recurrenceType: [
        '',
        Validators.required
      ],
      recurrenceInterval: '',
      recurrenceFrequency: '',
      recurrenceOnMonthDay: ''
    });
    // The end date is checked against the start date, so check it again when the start date changes.
    this.editStandingInstructionsForm
      .get('validFrom')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.editStandingInstructionsForm.get('validTill').updateValueAndValidity());
  }

  /** Only a transfer from a savings account can be partial. */
  get isFromSavings(): boolean {
    return this.standingInstructionsData.fromAccountType.id === SAVINGS_ACCOUNT_TYPE_ID;
  }

  setOptions() {
    this.priorityTypeData = this.standingInstructionsData.priorityOptions;
    this.statusTypeData = this.standingInstructionsData.statusOptions;
    this.instructionTypeData = this.standingInstructionsData.instructionTypeOptions;
    this.recurrenceTypeData = this.standingInstructionsData.recurrenceTypeOptions;
    this.recurrenceFrequencyTypeData = this.standingInstructionsData.recurrenceFrequencyOptions;
  }

  /**
   * Submits the standing instructions form
   */
  submit() {
    const dateFormat = this.settingsService.dateFormat;
    const locale = this.settingsService.language.code;
    const standingInstructionData: any = {
      amount: this.editStandingInstructionsForm.value.amount,
      dateFormat,
      instructionType: this.editStandingInstructionsForm.value.instructionType,
      locale,
      monthDayFormat: 'dd MMMM',
      priority: this.editStandingInstructionsForm.value.priority,
      recurrenceFrequency: this.editStandingInstructionsForm.value.recurrenceFrequency,
      recurrenceInterval: this.editStandingInstructionsForm.value.recurrenceInterval,
      recurrenceType: this.editStandingInstructionsForm.value.recurrenceType,
      status: this.editStandingInstructionsForm.value.status,
      validFrom: this.dateUtils.formatDate(this.editStandingInstructionsForm.value.validFrom, dateFormat),
      validTill: this.dateUtils.formatDate(this.editStandingInstructionsForm.value.validTill, dateFormat)
    };
    // Only send the day when the user changed it: the shown date is built from what Fineract returns, which can differ
    // from what is stored (e.g. 29 February is returned as the 28th in a non-leap year), and Fineract keeps the saved day
    // when the field is left out.
    const recurrenceOnMonthDay = this.editStandingInstructionsForm.get('recurrenceOnMonthDay');
    if (recurrenceOnMonthDay.dirty) {
      standingInstructionData.recurrenceOnMonthDay = this.dateUtils.formatDate(recurrenceOnMonthDay.value, 'dd MMMM');
    }
    if (this.isFromSavings) {
      standingInstructionData.allowPartialTransfer = this.editStandingInstructionsForm.value.allowPartialTransfer;
    }
    this.accountTransfersService
      .updateStandingInstructionsData(this.standingInstructionsId, standingInstructionData)
      .subscribe((response: any) => {
        this.router.navigate(['../view'], { relativeTo: this.route });
      });
  }
}
