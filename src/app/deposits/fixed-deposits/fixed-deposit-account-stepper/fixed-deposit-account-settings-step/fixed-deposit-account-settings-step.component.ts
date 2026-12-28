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
  UntypedFormGroup,
  UntypedFormBuilder,
  UntypedFormControl,
  Validators,
  ReactiveFormsModule
} from '@angular/forms';
import { SettingsService } from 'app/settings/settings.service';
import { OptionData } from 'app/shared/models/option-data.model';
import { MatDivider } from '@angular/material/divider';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PositiveIntegerDirective } from 'app/directives/positive-integer.directive';

/**
 * Fixed Deposits Account Settings Step
 */
@Component({
  selector: 'mifosx-fixed-deposit-account-settings-step',
  templateUrl: './fixed-deposit-account-settings-step.component.html',
  styleUrls: ['./fixed-deposit-account-settings-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDivider,
    MatCheckbox,
    MatStepperPrevious,
    FaIconComponent,
    MatStepperNext,
    PositiveIntegerDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FixedDepositAccountSettingsStepComponent implements OnInit, OnChanges {
  private formBuilder = inject(UntypedFormBuilder);
  private settingsService = inject(SettingsService);

  /** Fixed deposits account template */
  @Input() fixedDepositsAccountTemplate: any;
  /** Fixed deposits account and product template */
  @Input() fixedDepositsAccountProductTemplate: any;

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Fixed Deposits Account Settings Form */
  fixedDepositAccountSettingsForm!: UntypedFormGroup;
  /** Lockin Period Frequency Type Data */
  lockinPeriodFrequencyTypeData: any;
  /** Period Frequency Type Data */
  periodFrequencyTypeData: any;
  /** Pre Closure Penal Data */
  preClosurePenalInterestOnTypeData: any;
  /** Savings Accounts Data */
  savingsAccountsData: any;

  maturityInstructionOptions!: OptionData[];

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.createFixedDepositAccountSettingsForm();
    this.buildDependencies();
  }

  ngOnChanges() {
    if (this.fixedDepositsAccountProductTemplate) {
      this.fixedDepositAccountSettingsForm.patchValue({
        minDepositTerm: this.fixedDepositsAccountProductTemplate.minDepositTerm,
        minDepositTermTypeId: this.fixedDepositsAccountProductTemplate.minDepositTermType
          ? this.fixedDepositsAccountProductTemplate.minDepositTermType.id
          : '',
        inMultiplesOfDepositTerm: this.fixedDepositsAccountProductTemplate.inMultiplesOfDepositTerm,
        inMultiplesOfDepositTermTypeId: this.fixedDepositsAccountProductTemplate.inMultiplesOfDepositTermType
          ? this.fixedDepositsAccountProductTemplate.inMultiplesOfDepositTermType.id
          : '',
        maxDepositTerm: this.fixedDepositsAccountProductTemplate.maxDepositTerm,
        maxDepositTermTypeId: this.fixedDepositsAccountProductTemplate.maxDepositTermType
          ? this.fixedDepositsAccountProductTemplate.maxDepositTermType.id
          : '',
        preClosurePenalApplicable: this.fixedDepositsAccountProductTemplate.preClosurePenalApplicable,
        preClosurePenalInterest: this.fixedDepositsAccountProductTemplate.preClosurePenalInterest,
        preClosurePenalInterestOnTypeId: this.fixedDepositsAccountProductTemplate.preClosurePenalInterestOnType
          ? this.fixedDepositsAccountProductTemplate.preClosurePenalInterestOnType.id
          : '',
        // On Modify Application the account has its own maturity instruction (onAccountClosure). Without it the
        // field is empty, and Fineract removes the instruction and the savings account when the form is saved.
        maturityInstructionId:
          this.fixedDepositsAccountTemplate?.onAccountClosure?.id ??
          this.fixedDepositsAccountProductTemplate.maturityInstructionId
      });
      if (this.fixedDepositsAccountProductTemplate.withHoldTax) {
        this.fixedDepositAccountSettingsForm.addControl('withHoldTax', new UntypedFormControl(false));
        this.fixedDepositAccountSettingsForm.get('withHoldTax')!.valueChanges.subscribe((value: boolean) => {
          if (value) {
            this.fixedDepositAccountSettingsForm.addControl(
              'taxGroupId',
              new UntypedFormControl({ value: '', disabled: true })
            );
            this.fixedDepositAccountSettingsForm
              .get('taxGroupId')!
              .patchValue(
                this.fixedDepositsAccountProductTemplate.taxGroup &&
                  this.fixedDepositsAccountProductTemplate.taxGroup.name
              );
          } else {
            this.fixedDepositAccountSettingsForm.removeControl('taxGroupId');
          }
        });
        // A new account takes the tax from the product, a saved account keeps its own value
        const withHoldTax = this.fixedDepositsAccountTemplate.id
          ? this.fixedDepositsAccountTemplate.withHoldTax
          : this.fixedDepositsAccountProductTemplate.withHoldTax;
        this.fixedDepositAccountSettingsForm.get('withHoldTax')!.patchValue(withHoldTax);
      } else {
        this.fixedDepositAccountSettingsForm.removeControl('withHoldTax');
      }
      this.setOptions();
    }
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    if (this.fixedDepositsAccountTemplate) {
      this.fixedDepositAccountSettingsForm.patchValue({
        lockinPeriodFrequency: this.fixedDepositsAccountTemplate.lockinPeriodFrequency,
        lockinPeriodFrequencyType:
          this.fixedDepositsAccountTemplate.lockinPeriodFrequencyType &&
          this.fixedDepositsAccountTemplate.lockinPeriodFrequencyType.id,
        transferInterestToSavings: this.fixedDepositsAccountTemplate.transferInterestToSavings
      });
    }
  }

  /**
   * Creates fixed deposits account terms form.
   */
  createFixedDepositAccountSettingsForm() {
    this.fixedDepositAccountSettingsForm = this.formBuilder.group({
      lockinPeriodFrequency: [''],
      lockinPeriodFrequencyType: [''],
      minDepositTerm: [{ value: '', disabled: true }],
      minDepositTermTypeId: [{ value: '', disabled: true }],
      inMultiplesOfDepositTerm: [{ value: '', disabled: true }],
      inMultiplesOfDepositTermTypeId: [{ value: '', disabled: true }],
      maxDepositTerm: [{ value: '', disabled: true }],
      maxDepositTermTypeId: [{ value: '', disabled: true }],
      transferInterestToSavings: [false],
      preClosurePenalApplicable: [{ value: '', disabled: true }],
      preClosurePenalInterest: [{ value: '', disabled: true }],
      preClosurePenalInterestOnTypeId: [{ value: '', disabled: true }],
      maturityInstructionId: ['']
    });
  }

  /**
   * Subscribes to value changes and sets new form controls accordingly.
   */
  buildDependencies() {
    this.fixedDepositAccountSettingsForm.get('transferInterestToSavings')!.valueChanges.subscribe((value: boolean) => {
      if (value) {
        this.fixedDepositAccountSettingsForm.addControl(
          'linkAccountId',
          new UntypedFormControl('', Validators.required)
        );
        this.fixedDepositAccountSettingsForm
          .get('linkAccountId')!
          .patchValue(
            this.fixedDepositsAccountTemplate.linkedAccount && this.fixedDepositsAccountTemplate.linkedAccount.id
          );
      } else {
        this.fixedDepositAccountSettingsForm.removeControl('linkAccountId');
      }
    });
    this.fixedDepositAccountSettingsForm.get('maturityInstructionId')!.valueChanges.subscribe((value: number) => {
      if (value > 100) {
        // Set the saved account only when the field appears, so an account the user picked stays when the
        // instruction changes between 200, 300 and 400.
        this.fixedDepositAccountSettingsForm.addControl(
          'transferToSavingsId',
          new UntypedFormControl(this.fixedDepositsAccountTemplate?.transferToSavingsId ?? '')
        );
        // Fineract needs the savings account only for Transfer to Savings (200).
        const transferToSavingsId = this.fixedDepositAccountSettingsForm.get('transferToSavingsId')!;
        transferToSavingsId.setValidators(value === 200 ? Validators.required : null);
        transferToSavingsId.updateValueAndValidity();
      } else {
        this.fixedDepositAccountSettingsForm.removeControl('transferToSavingsId');
      }
    });
  }

  /**
   * Sets all select dropdown options.
   */
  setOptions() {
    this.lockinPeriodFrequencyTypeData = this.fixedDepositsAccountProductTemplate.lockinPeriodFrequencyTypeOptions;
    this.periodFrequencyTypeData = this.fixedDepositsAccountProductTemplate.periodFrequencyTypeOptions;
    this.savingsAccountsData = this.fixedDepositsAccountProductTemplate.savingsAccounts;
    this.preClosurePenalInterestOnTypeData =
      this.fixedDepositsAccountProductTemplate.preClosurePenalInterestOnTypeOptions;
    this.maturityInstructionOptions = this.fixedDepositsAccountProductTemplate.maturityInstructionOptions;
  }

  /**
   * Returns fixed deposits account settings form value.
   */
  get fixedDepositAccountSettings() {
    const fixedDepositAccountSettings = this.fixedDepositAccountSettingsForm.getRawValue();
    for (const key in fixedDepositAccountSettings) {
      if (fixedDepositAccountSettings[key] === '' || key === 'taxGroupId') {
        delete fixedDepositAccountSettings[key];
      }
    }
    // Fineract removes the linked account of a saved account only when it is sent as null.
    const transferInterest = this.fixedDepositAccountSettingsForm.get('transferInterestToSavings')!;
    if (this.fixedDepositsAccountTemplate?.id && transferInterest.dirty && !transferInterest.value) {
      fixedDepositAccountSettings.linkAccountId = null;
    }
    return fixedDepositAccountSettings;
  }
}
