/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, Input, OnChanges, inject } from '@angular/core';
import {
  AbstractControl,
  UntypedFormGroup,
  UntypedFormBuilder,
  Validators,
  UntypedFormControl,
  ReactiveFormsModule
} from '@angular/forms';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { isGroupDeposit } from 'app/deposits/deposit-owner';
import { Currency } from 'app/shared/models/general.model';
import { MatCheckbox } from '@angular/material/checkbox';
import { InputAmountComponent } from '../../../../shared/input-amount/input-amount.component';
import { MatDivider } from '@angular/material/divider';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PositiveIntegerDirective } from 'app/directives/positive-integer.directive';

/** Custom Services */

/**
 * Recurring Deposits Account Settings Step
 */
@Component({
  selector: 'mifosx-recurring-deposits-account-settings-step',
  templateUrl: './recurring-deposits-account-settings-step.component.html',
  styleUrls: ['./recurring-deposits-account-settings-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    InputAmountComponent,
    MatDivider,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext,
    PositiveIntegerDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecurringDepositsAccountSettingsStepComponent implements OnInit, OnChanges {
  private formBuilder = inject(UntypedFormBuilder);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);

  private readonly manualSchedule: Record<string, AbstractControl>;

  @Input() isNew = true;
  @Input() recurringDepositsAccountTemplate: any;
  @Input() recurringDepositsAccountProductTemplate: any;

  /** Recurring Deposits Account Settings Form */
  recurringDepositAccountSettingsForm!: UntypedFormGroup;
  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Lockin Period Frequency Type Data */
  lockinPeriodFrequencyTypeData: any;
  /** Period Frequency Type Data */
  periodFrequencyTypeData: any;
  /** Preclosure Penal Interest Type on Data */
  preClosurePenalInterestOnTypeData: any;
  /** Tax Group */
  taxGroup: any;
  currency: Currency | null = null;

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.createRecurringDepositAccountSettingsForm();
    // Keep the original controls and their validators when the meeting hides the manual schedule.
    const { expectedFirstDepositOnDate, recurringFrequency, recurringFrequencyType } =
      this.recurringDepositAccountSettingsForm.controls;
    this.manualSchedule = { expectedFirstDepositOnDate, recurringFrequency, recurringFrequencyType };
    this.buildDependencies();
  }

  /** A group account sets its own deposit dates: it is not offered to follow the meeting. */
  get isGroupAccount(): boolean {
    return isGroupDeposit(this.recurringDepositsAccountTemplate);
  }

  ngOnChanges() {
    const recurringDepositsAccount: any = this.isNew
      ? this.recurringDepositsAccountProductTemplate
      : this.recurringDepositsAccountTemplate;
    if (recurringDepositsAccount) {
      this.currency = recurringDepositsAccount.currency;
      // A product change also updates the manual fields when they are detached from the form.
      this.manualSchedule.expectedFirstDepositOnDate.setValue(
        recurringDepositsAccount.expectedFirstDepositOnDate &&
          this.dateUtils.parseDate(recurringDepositsAccount.expectedFirstDepositOnDate)
      );
      this.manualSchedule.recurringFrequency.setValue(recurringDepositsAccount.recurringFrequency);
      this.manualSchedule.recurringFrequencyType.setValue(recurringDepositsAccount.recurringFrequencyType?.id ?? '');
      this.recurringDepositAccountSettingsForm.patchValue({
        isMandatoryDeposit: recurringDepositsAccount.isMandatoryDeposit,
        adjustAdvanceTowardsFuturePayments: recurringDepositsAccount.adjustAdvanceTowardsFuturePayments,
        allowWithdrawal: recurringDepositsAccount.allowWithdrawal,
        lockinPeriodFrequency: recurringDepositsAccount.lockinPeriodFrequency,
        lockinPeriodFrequencyType: recurringDepositsAccount.lockinPeriodFrequencyType
          ? recurringDepositsAccount.lockinPeriodFrequencyType.id
          : '',
        minDepositTerm: recurringDepositsAccount.minDepositTerm,
        minDepositTermTypeId: recurringDepositsAccount.minDepositTermType
          ? recurringDepositsAccount.minDepositTermType.id
          : '',
        inMultiplesOfDepositTerm: recurringDepositsAccount.inMultiplesOfDepositTerm,
        inMultiplesOfDepositTermTypeId: recurringDepositsAccount.inMultiplesOfDepositTermType
          ? recurringDepositsAccount.inMultiplesOfDepositTermType.id
          : '',
        maxDepositTerm: recurringDepositsAccount.maxDepositTerm,
        maxDepositTermTypeId: recurringDepositsAccount.maxDepositTermType
          ? recurringDepositsAccount.maxDepositTermType.id
          : '',
        preClosurePenalApplicable: recurringDepositsAccount.preClosurePenalApplicable,
        preClosurePenalInterest: recurringDepositsAccount.preClosurePenalInterest,
        preClosurePenalInterestOnTypeId: recurringDepositsAccount.preClosurePenalInterestOnType
          ? recurringDepositsAccount.preClosurePenalInterestOnType.id
          : '',
        minBalanceForInterestCalculation: recurringDepositsAccount.minBalanceForInterestCalculation,
        // A new application starts at the product's minimum term; an existing account keeps its own term.
        depositPeriod: this.isNew ? recurringDepositsAccount.minDepositTerm : recurringDepositsAccount.depositPeriod,
        depositPeriodFrequencyId: this.isNew
          ? recurringDepositsAccount.minDepositTermType?.id
          : recurringDepositsAccount.depositPeriodFrequency?.id
      });
      // The product has no meeting, so choosing one keeps what the user ticked for a new account
      if (!this.isNew) {
        this.recurringDepositAccountSettingsForm.patchValue({
          isCalendarInherited: !!recurringDepositsAccount.isCalendarInherited
        });
      }
      // The page shows the tax box when there is a tax group, even if the tax is off
      if (recurringDepositsAccount.taxGroup) {
        this.recurringDepositAccountSettingsForm.addControl('withHoldTax', new UntypedFormControl(false));
        this.recurringDepositAccountSettingsForm.get('withHoldTax')!.valueChanges.subscribe((value: boolean) => {
          if (value) {
            this.recurringDepositAccountSettingsForm.addControl(
              'taxGroupId',
              new UntypedFormControl({ value: '', disabled: true })
            );
            this.recurringDepositAccountSettingsForm
              .get('taxGroupId')!
              .patchValue(recurringDepositsAccount.taxGroup && recurringDepositsAccount.taxGroup.name);
          } else {
            this.recurringDepositAccountSettingsForm.removeControl('taxGroupId');
          }
        });
        // A new account takes the tax from the product, a saved account keeps its own value
        this.recurringDepositAccountSettingsForm.get('withHoldTax')!.patchValue(recurringDepositsAccount.withHoldTax);
      } else {
        this.recurringDepositAccountSettingsForm.removeControl('withHoldTax');
      }
      this.taxGroup = recurringDepositsAccount.taxGroup;
      this.setOptions(recurringDepositsAccount);
    }
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    if (this.recurringDepositsAccountTemplate) {
      this.recurringDepositAccountSettingsForm.patchValue({
        lockinPeriodFrequency: this.recurringDepositsAccountTemplate.lockinPeriodFrequency,
        lockinPeriodFrequencyType:
          this.recurringDepositsAccountTemplate.lockinPeriodFrequencyType &&
          this.recurringDepositsAccountTemplate.lockinPeriodFrequencyType.id,
        mandatoryRecommendedDepositAmount: this.recurringDepositsAccountTemplate.mandatoryRecommendedDepositAmount
      });
    }
  }

  /**
   * Creates recurring deposits account terms form.
   */
  createRecurringDepositAccountSettingsForm() {
    this.recurringDepositAccountSettingsForm = this.formBuilder.group({
      isMandatoryDeposit: [''],
      adjustAdvanceTowardsFuturePayments: [''],
      allowWithdrawal: [''],
      lockinPeriodFrequency: [''],
      lockinPeriodFrequencyType: [''],
      mandatoryRecommendedDepositAmount: [
        '',
        Validators.required
      ],
      depositPeriod: [
        '',
        Validators.required
      ],
      depositPeriodFrequencyId: [
        '',
        Validators.required
      ],
      isCalendarInherited: [false],
      expectedFirstDepositOnDate: [''],
      recurringFrequency: [
        '',
        Validators.required
      ],
      recurringFrequencyType: [
        '',
        Validators.required
      ],
      minDepositTerm: [{ value: '', disabled: true }],
      minDepositTermTypeId: [{ value: '', disabled: true }],
      inMultiplesOfDepositTerm: [{ value: '', disabled: true }],
      inMultiplesOfDepositTermTypeId: [{ value: '', disabled: true }],
      maxDepositTerm: [{ value: '', disabled: true }],
      maxDepositTermTypeId: [{ value: '', disabled: true }],
      preClosurePenalApplicable: [{ value: '', disabled: true }],
      preClosurePenalInterest: [{ value: '', disabled: true }],
      preClosurePenalInterestOnTypeId: [{ value: '', disabled: true }],
      minBalanceForInterestCalculation: [{ value: '', disabled: true }]
    });
  }

  /**
   * Sets all select dropdown options.
   */
  setOptions(recurringDepositsAccount: any) {
    this.lockinPeriodFrequencyTypeData = recurringDepositsAccount.lockinPeriodFrequencyTypeOptions;
    this.periodFrequencyTypeData = recurringDepositsAccount.periodFrequencyTypeOptions;
    this.preClosurePenalInterestOnTypeData = recurringDepositsAccount.preClosurePenalInterestOnTypeOptions;
  }

  /**
   * Subscribes to value changes and sets new form controls accordingly.
   */
  buildDependencies() {
    const form = this.recurringDepositAccountSettingsForm;
    form.get('isCalendarInherited')!.valueChanges.subscribe((inherited: boolean) => {
      for (const name of Object.keys(this.manualSchedule)) {
        if (inherited) {
          form.removeControl(name);
        } else {
          form.addControl(name, this.manualSchedule[name]);
        }
      }
    });
  }

  /**
   * Returns recurring deposits account settings form value.
   */
  get recurringDepositAccountSettings() {
    const recurringDepositAccountSettings = this.recurringDepositAccountSettingsForm.value;
    // The amount input gives the typed text. Fineract reads text with the user's locale, so in German
    // "50.25" was saved as 5025. A number is read as it is.
    const amount = recurringDepositAccountSettings.mandatoryRecommendedDepositAmount;
    if (typeof amount === 'string' && amount !== '') {
      recurringDepositAccountSettings.mandatoryRecommendedDepositAmount = Number(amount);
    }
    return recurringDepositAccountSettings;
  }
}
