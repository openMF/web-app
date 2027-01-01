/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, Validators, FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription, finalize, merge } from 'rxjs';

/** Custom Services */
import { AccountTransfersService } from '../account-transfers.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { notBeforeDateValidator } from 'app/shared/validators/not-before-date.validator';
import { SAVINGS_ACCOUNT_TYPE_ID } from '../standing-instruction-account-type';

/**
 * Create Standing Instructions
 */
@Component({
  selector: 'mifosx-create-standing-instructions',
  templateUrl: './create-standing-instructions.component.html',
  styleUrls: ['./create-standing-instructions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateStandingInstructionsComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private accountTransfersService = inject(AccountTransfersService);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Standing Instructions Data */
  standingIntructionsTemplate: any;
  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date(2100, 0, 1);
  /** Allow Client Edit */
  allowclientedit = true;
  /** Pending request for the dropdown options */
  private optionsRequest?: Subscription;
  /** Whether an instruction creation request is in progress. */
  isSubmitting = false;
  /** Edit Standing Instructions form. */
  createStandingInstructionsForm: FormGroup;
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
  /** Transfer Type Data */
  transferTypeData: any;
  /** From Account Type Data */
  fromAccountTypeData: any;
  /** From Account Data */
  fromAccountData: any;
  /** Destination Type Data */
  destinationTypeData: { id: number; value: string }[];
  /** To Office Type Data */
  toOfficeTypeData: any;
  /** To Client Type Data */
  toClientTypeData: any;
  /** To Account Type Data */
  toAccountTypeData: any;
  /** To Account Data */
  toAccountData: any;
  /** Account Type Id */
  accountTypeId: any;
  /** Office Id */
  officeId: any;
  /** ToOffice Id Boolean for disabling the officeId formControl */
  ToOfficeId: any;
  /** ToClient Id Boolean for disabling the officeId formControl */
  ToClientId: any;
  /** Account Type */
  accountType: any;
  /** Client Id */
  clientId: any;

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
      .subscribe((data: { standingIntructionsTemplate: any }) => {
        this.standingIntructionsTemplate = data.standingIntructionsTemplate;
        this.setParams();
        this.setOptions();
      });
  }

  /** Sets the value from the URL */
  setParams() {
    this.officeId = this.route.snapshot.queryParams['officeId'];
    this.accountType = this.route.snapshot.queryParams['accountType'];
    this.clientId = this.route.parent.snapshot.params['clientId'];
    switch (this.accountType) {
      case 'fromloans':
        this.accountTypeId = '1';
        break;
      case 'fromsavings':
        this.accountTypeId = '2';
        break;
      default:
        this.accountTypeId = '0';
    }
  }

  /**
   * Creates and sets the create standing instructions form.
   */
  ngOnInit() {
    this.createCreateStandingInstructionsForm();
    this.buildDependencies();
    this.createStandingInstructionsForm.patchValue({
      applicant: this.standingIntructionsTemplate.fromClient.displayName
    });
  }

  /**
   * Creates the standing instruction form.
   */
  createCreateStandingInstructionsForm() {
    this.createStandingInstructionsForm = this.formBuilder.group({
      name: [
        '',
        Validators.required
      ],
      applicant: [{ value: '', disabled: true }],
      transferType: [
        '',
        Validators.required
      ],
      priority: [
        '',
        Validators.required
      ],
      status: [
        '',
        Validators.required
      ],
      fromAccountType: [
        '',
        Validators.required
      ],
      fromAccountId: [
        '',
        Validators.required
      ],
      destination: [
        '',
        Validators.required
      ],
      toOfficeId: [
        '',
        Validators.required
      ],
      toClientId: [
        '',
        Validators.required
      ],
      toAccountType: [
        '',
        Validators.required
      ],
      toAccountId: [
        '',
        Validators.required
      ],
      instructionType: [
        '',
        Validators.required
      ],
      amount: [
        '',
        Validators.required
      ],
      allowPartialTransfer: false,
      validFrom: [
        '',
        Validators.required
      ],
      validTill: [
        '',
        [
          Validators.required,
          notBeforeDateValidator(() => this.createStandingInstructionsForm?.get('validFrom').value)
        ]
      ],
      recurrenceType: [
        '',
        Validators.required
      ],
      recurrenceInterval: [
        '',
        Validators.required
      ],
      recurrenceFrequency: [
        '',
        Validators.required
      ],
      recurrenceOnMonthDay: [
        '',
        Validators.required
      ]
    });
  }

  /** Only a transfer from a savings account can be partial. */
  get isFromSavings(): boolean {
    return this.createStandingInstructionsForm.controls.fromAccountType.value === SAVINGS_ACCOUNT_TYPE_ID;
  }

  /** Sets options value */
  setOptions() {
    this.transferTypeData = this.standingIntructionsTemplate.transferTypeOptions;
    this.priorityTypeData = this.standingIntructionsTemplate.priorityOptions;
    this.statusTypeData = this.standingIntructionsTemplate.statusOptions;
    this.fromAccountTypeData = this.standingIntructionsTemplate.fromAccountTypeOptions;
    this.fromAccountData = this.standingIntructionsTemplate.fromAccountOptions;
    this.destinationTypeData = [
      { id: 1, value: 'labels.selections.standingInstructions.own.account' },
      { id: 2, value: 'labels.selections.standingInstructions.other.bank' }
    ];
    this.toOfficeTypeData = this.standingIntructionsTemplate.toOfficeOptions;
    this.toClientTypeData = this.standingIntructionsTemplate.toClientOptions;
    this.toAccountTypeData = this.standingIntructionsTemplate.toAccountTypeOptions;
    this.toAccountData = this.standingIntructionsTemplate.toAccountOptions;
    this.instructionTypeData = this.standingIntructionsTemplate.instructionTypeOptions;
    this.recurrenceTypeData = this.standingIntructionsTemplate.recurrenceTypeOptions;
    this.recurrenceFrequencyTypeData = this.standingIntructionsTemplate.recurrenceFrequencyOptions;
  }

  /**
   * Changes the value on change of destination value
   */
  buildDependencies() {
    const { toOfficeId, toClientId, toAccountType, toAccountId } = this.createStandingInstructionsForm.controls;
    // The beneficiary belongs to the office, so clear it when the office changes.
    toOfficeId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => toClientId.reset(''));
    // The account belongs to the beneficiary, so the old one can not stay selected.
    merge(toClientId.valueChanges, toAccountType.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        toAccountId.reset('');
        this.toAccountData = [];
      });
    // The end date is checked against the start date, so check it again when the start date changes.
    this.createStandingInstructionsForm
      .get('validFrom')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.createStandingInstructionsForm.get('validTill').updateValueAndValidity());
    this.createStandingInstructionsForm
      .get('destination')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((destination: any) => {
        if (destination === 1) {
          this.allowclientedit = false;
          this.createStandingInstructionsForm.patchValue({
            toOfficeId: this.officeId,
            toClientId: this.clientId
          });
          this.ToOfficeId = true;
          this.ToClientId = true;
        } else {
          this.allowclientedit = true;
          this.createStandingInstructionsForm.patchValue({
            toOfficeId: '',
            toClientId: ''
          });
          this.createStandingInstructionsForm.controls['toOfficeId'].enable();
          this.createStandingInstructionsForm.controls['toClientId'].enable();
        }
        this.changeEvent();
        this.cdr.markForCheck();
      });

    const simpleConditions = [
      { source: 'instructionType', target: 'amount' },
      { source: 'recurrenceType', target: 'recurrenceInterval' },
      { source: 'recurrenceType', target: 'recurrenceFrequency' }
    ];

    simpleConditions.forEach((cond) => {
      this.applyConditionalValidation(cond.source, cond.target, (val) => val === 1);
    });

    this.createStandingInstructionsForm
      .get('recurrenceType')
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const recurrenceType = this.createStandingInstructionsForm.get('recurrenceType')?.value;
        const recurrenceFrequency = this.createStandingInstructionsForm.get('recurrenceFrequency')?.value;
        const targetControl = this.createStandingInstructionsForm.get('recurrenceOnMonthDay');
        const shouldRequire = recurrenceType === 1 && (recurrenceFrequency === 2 || recurrenceFrequency === 3);

        if (shouldRequire) {
          targetControl?.setValidators([Validators.required]);
        } else {
          targetControl?.clearValidators();
        }
        targetControl?.updateValueAndValidity();
      });

    this.applyConditionalValidation(
      'recurrenceFrequency',
      'recurrenceOnMonthDay',
      (val) => this.createStandingInstructionsForm.get('recurrenceType')?.value === 1 && (val === 2 || val === 3)
    );
  }

  private applyConditionalValidation(
    sourceControlName: string,
    targetControlName: string,
    condition: (value: any) => boolean
  ) {
    this.createStandingInstructionsForm
      .get(sourceControlName)
      ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        const targetControl = this.createStandingInstructionsForm.get(targetControlName);

        if (condition(value)) {
          targetControl?.setValidators([Validators.required]);
        } else {
          targetControl?.clearValidators();
        }

        targetControl?.updateValueAndValidity();
      });
  }

  /** Executes on change of various select options */
  changeEvent() {
    // A copy, so that the form keeps every value for the submit.
    const formValue = this.refineObject({ ...this.createStandingInstructionsForm.value });
    // It does not change the options.
    delete formValue['allowPartialTransfer'];
    // A late response would list the accounts of the old beneficiary.
    this.optionsRequest?.unsubscribe();
    this.optionsRequest = this.accountTransfersService
      .getStandingInstructionsTemplate(this.clientId, this.officeId, this.accountTypeId, formValue)
      .subscribe((response: any) => {
        this.standingIntructionsTemplate = response;
        this.setOptions();
        this.cdr.markForCheck();
      });
  }

  /** Refine Object
   * Removes the object param with null or '' values
   */
  refineObject(dataObj: { [key: string]: any }) {
    const propNames = Object.getOwnPropertyNames(dataObj);
    for (let i = 0; i < propNames.length; i++) {
      const propName = propNames[i];
      if (dataObj[propName] === null || dataObj[propName] === undefined || dataObj[propName] === '') {
        delete dataObj[propName];
      }
    }
    return dataObj;
  }

  /**
   * Submits the standing instructions form
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }
    const dateFormat = this.settingsService.dateFormat;
    const locale = this.settingsService.language.code;
    const standingInstructionData = {
      ...this.createStandingInstructionsForm.value,
      dateFormat,
      locale,
      monthDayFormat: 'dd MMMM',
      fromClientId: this.clientId,
      fromOfficeId: this.officeId,
      validFrom: this.dateUtils.formatDate(this.createStandingInstructionsForm.value.validFrom, dateFormat),
      validTill: this.dateUtils.formatDate(this.createStandingInstructionsForm.value.validTill, dateFormat),
      recurrenceOnMonthDay: this.dateUtils.formatDate(
        this.createStandingInstructionsForm.value.recurrenceOnMonthDay,
        'dd MMMM'
      )
    };
    delete standingInstructionData['destination'];
    delete standingInstructionData['applicant'];
    if (!this.isFromSavings) {
      delete standingInstructionData['allowPartialTransfer'];
    }
    this.isSubmitting = true;
    this.accountTransfersService
      .createStandingInstructions(standingInstructionData)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: () => this.router.navigate(['../../'], { relativeTo: this.route }),
        error: () => {
          // The HTTP error interceptor displays the error.
        }
      });
  }
}
