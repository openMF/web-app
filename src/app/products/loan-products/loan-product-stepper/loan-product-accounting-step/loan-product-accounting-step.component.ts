/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  SimpleChanges,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  UntypedFormArray,
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';

import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

import { TranslateService } from '@ngx-translate/core';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import {
  ChargeOffReasonToExpenseAccountMapping,
  ClassificationToIncomeAccountMapping
} from 'app/shared/models/general.model';
import { DeferredIncomeRecognition } from '../loan-product-payment-strategy-step/payment-allocation-model';
import { MatRadioGroup, MatRadioButton } from '@angular/material/radio';
import { MatDivider } from '@angular/material/divider';
import { MatCheckbox } from '@angular/material/checkbox';
import { GlAccountSelectorComponent } from '../../../../shared/accounting/gl-account-selector/gl-account-selector.component';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatStepperPrevious, MatStepperNext } from '@angular/material/stepper';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AdvancedAccountingMappingRuleComponent } from './advanced-accounting-mapping-rule/advanced-accounting-mapping-rule.component';
import { AccountingMappingDTO, AdvancedMappingDTO } from '../../models/loan-product.model';
import { LoanProductBaseComponent } from '../../common/loan-product-base.component';

const CASH_BASED_ACCOUNTING_RULE = 2;

@Component({
  selector: 'mifosx-loan-product-accounting-step',
  templateUrl: './loan-product-accounting-step.component.html',
  styleUrls: ['./loan-product-accounting-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatRadioGroup,
    MatRadioButton,
    MatDivider,
    MatCheckbox,
    GlAccountSelectorComponent,
    FaIconComponent,
    MatStepperPrevious,
    MatStepperNext,
    AdvancedAccountingMappingRuleComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanProductAccountingStepComponent extends LoanProductBaseComponent implements OnInit, OnChanges {
  private formBuilder = inject(UntypedFormBuilder);
  dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private advancedRulesSubscription?: Subscription;

  private static readonly ADVANCED_MAPPING_CONTROLS = [
    'paymentChannelToFundSourceMappings',
    'feeToIncomeAccountMappings',
    'penaltyToIncomeAccountMappings',
    'chargeOffReasonToExpenseAccountMappings',
    'buydownfeeClassificationToIncomeAccountMappings',
    'capitalizedIncomeClassificationToIncomeAccountMappings',
    'writeOffReasonsToExpenseMappings'
  ] as const;

  @Input() loanProductsTemplate: any;
  @Input() accountingRuleData: any;
  @Input() loanProductFormValid: boolean;
  @Input() deferredIncomeRecognition: DeferredIncomeRecognition;

  loanProductAccountingForm: UntypedFormGroup;

  chargeData: any;
  penaltyData: any;
  paymentTypeData: any;
  assetAccountData: any;
  incomeAccountData: any;
  expenseAccountData: any;
  liabilityAccountData: any;
  incomeAndLiabilityAccountData: any;
  assetAndLiabilityAccountData: any;
  chargeOffReasonOptions: any;
  capitalizedIncomeClassificationOptions: any[] = [];
  buydownFeeClassificationOptions: any[] = [];
  writeOffReasonOptions: any[] = [];

  currentFormValues: any[] = [];
  allowAddChargeOffReasonExpense = true;

  paymentFundSourceDisplayedColumns: string[] = [
    'paymentTypeId',
    'fundSourceAccountId',
    'actions'
  ];
  feesPenaltyIncomeDisplayedColumns: string[] = [
    'chargeId',
    'incomeAccountId',
    'actions'
  ];
  chargeOffReasonExpenseDisplayedColumns: string[] = [
    'chargeOffReasonCodeValueId',
    'expenseAccountId',
    'actions'
  ];

  constructor() {
    super();
    this.createLoanProductAccountingForm();
    this.setConditionalControls();
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.setDeferredIncomeRecognitionControls();
    this.loanProductAccountingForm.get('accountingRule').updateValueAndValidity({ emitEvent: false });
  }

  ngOnInit() {
    this.chargeData = this.loanProductsTemplate.chargeOptions || [];
    this.penaltyData = this.loanProductsTemplate.penaltyOptions || [];
    this.paymentTypeData = this.loanProductsTemplate.paymentTypeOptions || [];

    this.assetAccountData = this.loanProductsTemplate.accountingMappingOptions.assetAccountOptions || [];
    this.incomeAccountData = this.loanProductsTemplate.accountingMappingOptions.incomeAccountOptions || [];
    this.expenseAccountData = this.loanProductsTemplate.accountingMappingOptions.expenseAccountOptions || [];
    this.liabilityAccountData = this.loanProductsTemplate.accountingMappingOptions.liabilityAccountOptions || [];
    this.incomeAndLiabilityAccountData = this.incomeAccountData.concat(this.liabilityAccountData);
    this.assetAndLiabilityAccountData =
      this.loanProductsTemplate.accountingMappingOptions.assetAndLiabilityAccountOptions ||
      this.assetAccountData.concat(this.liabilityAccountData);

    this.chargeOffReasonOptions = this.loanProductsTemplate.chargeOffReasonOptions || [];
    this.writeOffReasonOptions = this.loanProductsTemplate.writeOffReasonOptions || [];

    if (this.loanProductService.isLoanProduct) {
      this.capitalizedIncomeClassificationOptions =
        this.loanProductsTemplate.capitalizedIncomeClassificationOptions || [];
      this.buydownFeeClassificationOptions = this.loanProductsTemplate.buydownFeeClassificationOptions || [];
    }

    const accountingRuleId = this.loanProductService.isLoanProduct
      ? this.loanProductsTemplate.accountingRule?.id
      : (this.loanProductsTemplate.accountingRule?.id ??
        this.loanProductsTemplate.accountingRule ??
        this.loanProductsTemplate.accountingRuleOptions?.[0]?.id ??
        'NONE');

    this.loanProductAccountingForm.patchValue({
      accountingRule: accountingRuleId
    });

    const accountingMappings = this.loanProductService.isLoanProduct
      ? this.loanProductsTemplate.accountingMappings
      : this.loanProductsTemplate.accountingMappings || this.loanProductsTemplate.accountingMappingOptions;

    this.setDeferredIncomeRecognitionControls();
    if (this.loanProductService.isLoanProduct) {
      switch (accountingRuleId) {
        case 3:
        case 4:
          this.loanProductAccountingForm.patchValue({
            receivableInterestAccountId: accountingMappings.receivableInterestAccount.id,
            receivableFeeAccountId: accountingMappings.receivableFeeAccount.id,
            receivablePenaltyAccountId: accountingMappings.receivablePenaltyAccount.id
          });
          this.loanProductAccountingForm.patchValue({
            enableAccrualActivityPosting: this.loanProductsTemplate.enableAccrualActivityPosting
          });
          if (this.deferredIncomeRecognition) {
            if (this.deferredIncomeRecognition.capitalizedIncome?.enableIncomeCapitalization) {
              this.loanProductAccountingForm.patchValue({
                deferredIncomeLiabilityAccountId: accountingMappings.deferredIncomeLiabilityAccount.id,
                incomeFromCapitalizationAccountId: accountingMappings.incomeFromCapitalizationAccount.id
              });
            }
            if (this.deferredIncomeRecognition.buyDownFee?.enableBuyDownFee) {
              this.loanProductAccountingForm.patchValue({
                deferredIncomeLiabilityAccountId: accountingMappings.deferredIncomeLiabilityAccount.id,
                incomeFromBuyDownAccountId: accountingMappings.incomeFromBuyDownAccount.id
              });
              if (this.deferredIncomeRecognition.buyDownFee?.merchantBuyDownFee) {
                this.loanProductAccountingForm.patchValue({
                  buyDownExpenseAccountId: accountingMappings.buyDownExpenseAccount?.id
                });
              }
            }
            if (this.deferredIncomeRecognition.chargeAmortization?.enableChargeAmortization) {
              this.loanProductAccountingForm.patchValue({
                deferredIncomeLiabilityAccountId: accountingMappings.deferredIncomeLiabilityAccount?.id
              });
            }
          }
        /* falls through */
        case 2:
          this.loanProductAccountingForm.patchValue({
            fundSourceAccountId: accountingMappings.fundSourceAccount.id,
            loanPortfolioAccountId: accountingMappings.loanPortfolioAccount.id,
            transfersInSuspenseAccountId: accountingMappings.transfersInSuspenseAccount.id,
            interestOnLoanAccountId: accountingMappings.interestOnLoanAccount.id,
            incomeFromFeeAccountId: accountingMappings.incomeFromFeeAccount.id,
            incomeFromPenaltyAccountId: accountingMappings.incomeFromPenaltyAccount.id,
            incomeFromRecoveryAccountId: accountingMappings.incomeFromRecoveryAccount.id,
            writeOffAccountId: accountingMappings.writeOffAccount.id,
            goodwillCreditAccountId: accountingMappings.goodwillCreditAccount?.id || null,
            overpaymentLiabilityAccountId: accountingMappings.overpaymentLiabilityAccount.id,
            chargeOffFraudExpenseAccountId: accountingMappings.chargeOffFraudExpenseAccount
              ? accountingMappings.chargeOffFraudExpenseAccount.id
              : '',
            chargeOffExpenseAccountId: accountingMappings.chargeOffExpenseAccount
              ? accountingMappings.chargeOffExpenseAccount.id
              : '',
            incomeFromChargeOffPenaltyAccountId: accountingMappings.incomeFromChargeOffPenaltyAccount
              ? accountingMappings.incomeFromChargeOffPenaltyAccount.id
              : '',
            incomeFromChargeOffFeesAccountId: accountingMappings.incomeFromChargeOffFeesAccount
              ? accountingMappings.incomeFromChargeOffFeesAccount.id
              : '',
            incomeFromChargeOffInterestAccountId: accountingMappings.incomeFromChargeOffInterestAccount
              ? accountingMappings.incomeFromChargeOffInterestAccount.id
              : '',
            incomeFromGoodwillCreditInterestAccountId: accountingMappings.incomeFromGoodwillCreditInterestAccount
              ? accountingMappings.incomeFromGoodwillCreditInterestAccount.id
              : '',
            incomeFromGoodwillCreditFeesAccountId: accountingMappings.incomeFromGoodwillCreditFeesAccount
              ? accountingMappings.incomeFromGoodwillCreditFeesAccount.id
              : '',
            incomeFromGoodwillCreditPenaltyAccountId: accountingMappings.incomeFromGoodwillCreditPenaltyAccount
              ? accountingMappings.incomeFromGoodwillCreditPenaltyAccount.id
              : '',
            advancedAccountingRules:
              (this.loanProductsTemplate.paymentChannelToFundSourceMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.feeToIncomeAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.penaltyToIncomeAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.chargeOffReasonToExpenseAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.buydownFeeClassificationToIncomeAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.capitalizedIncomeClassificationToIncomeAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.writeOffReasonsToExpenseMappings?.length ?? 0) > 0
                ? true
                : false
          });

          this.loanProductAccountingForm.setControl(
            'paymentChannelToFundSourceMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.paymentChannelToFundSourceMappings || []).map((paymentFundSource: any) => ({
                value: paymentFundSource.paymentType,
                glAccount: paymentFundSource.fundSourceAccount
              }))
            )
          );
          this.loanProductAccountingForm.setControl(
            'feeToIncomeAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.feeToIncomeAccountMappings || []).map((feesIncome: any) => ({
                value: feesIncome.charge,
                glAccount: feesIncome.incomeAccount
              }))
            )
          );
          this.loanProductAccountingForm.setControl(
            'penaltyToIncomeAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.penaltyToIncomeAccountMappings || []).map((penaltyIncome: any) => ({
                value: penaltyIncome.charge,
                glAccount: penaltyIncome.incomeAccount
              }))
            )
          );
          this.loanProductAccountingForm.setControl(
            'chargeOffReasonToExpenseAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.chargeOffReasonToExpenseAccountMappings || []).map(
                (m: ChargeOffReasonToExpenseAccountMapping) => ({
                  value: m.reasonCodeValue,
                  glAccount: m.expenseAccount
                })
              )
            )
          );
          this.loanProductAccountingForm.setControl(
            'buydownfeeClassificationToIncomeAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.buydownFeeClassificationToIncomeAccountMappings || []).map(
                (m: ClassificationToIncomeAccountMapping) => ({
                  value: m.classificationCodeValue,
                  glAccount: m.incomeAccount
                })
              )
            )
          );
          this.loanProductAccountingForm.setControl(
            'capitalizedIncomeClassificationToIncomeAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.capitalizedIncomeClassificationToIncomeAccountMappings || []).map(
                (m: ClassificationToIncomeAccountMapping) => ({
                  value: m.classificationCodeValue,
                  glAccount: m.incomeAccount
                })
              )
            )
          );
          this.loanProductAccountingForm.setControl(
            'writeOffReasonsToExpenseMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.writeOffReasonsToExpenseMappings || []).map(
                (m: ChargeOffReasonToExpenseAccountMapping) => ({
                  value: m.reasonCodeValue,
                  glAccount: m.expenseAccount
                })
              )
            )
          );
      }
    } else if (this.loanProductService.isWorkingCapital) {
      switch (accountingRuleId) {
        case 'ACC_DEF_REV_AM':
          this.loanProductAccountingForm.patchValue({
            fundSourceAccountId: accountingMappings.fundSourceAccount.id,
            loanPortfolioAccountId: accountingMappings.loanPortfolioAccount.id,
            transfersInSuspenseAccountId: accountingMappings.transfersInSuspenseAccount.id,
            incomeFromDiscountFeeAccountId: accountingMappings.incomeFromDiscountFeeAccount.id,
            incomeFromFeeAccountId: accountingMappings.incomeFromFeeAccount.id,
            incomeFromPenaltyAccountId: accountingMappings.incomeFromPenaltyAccount.id,
            incomeFromRecoveryAccountId: accountingMappings.incomeFromRecoveryAccount.id,
            incomeFromChargeOffPenaltyAccountId: accountingMappings.incomeFromChargeOffPenaltyAccount
              ? accountingMappings.incomeFromChargeOffPenaltyAccount.id
              : '',
            incomeFromChargeOffFeesAccountId: accountingMappings.incomeFromChargeOffFeesAccount
              ? accountingMappings.incomeFromChargeOffFeesAccount.id
              : '',
            incomeFromGoodwillCreditFeesAccountId: accountingMappings.incomeFromGoodwillCreditFeesAccount
              ? accountingMappings.incomeFromGoodwillCreditFeesAccount.id
              : '',
            incomeFromGoodwillCreditPenaltyAccountId: accountingMappings.incomeFromGoodwillCreditPenaltyAccount
              ? accountingMappings.incomeFromGoodwillCreditPenaltyAccount.id
              : '',
            writeOffAccountId: accountingMappings.writeOffAccount.id,
            goodwillCreditAccountId: accountingMappings.goodwillCreditAccount?.id || null,
            chargeOffFraudExpenseAccountId: accountingMappings.chargeOffFraudExpenseAccount
              ? accountingMappings.chargeOffFraudExpenseAccount.id
              : '',
            chargeOffExpenseAccountId: accountingMappings.chargeOffExpenseAccount
              ? accountingMappings.chargeOffExpenseAccount.id
              : '',
            overpaymentLiabilityAccountId: accountingMappings.overpaymentLiabilityAccount.id,
            deferredIncomeLiabilityAccountId: accountingMappings.deferredIncomeLiabilityAccount.id,
            receivableFeeAccountId: accountingMappings.receivableFeeAccount.id,
            receivablePenaltyAccountId: accountingMappings.receivablePenaltyAccount.id,
            advancedAccountingRules:
              (this.loanProductsTemplate.paymentChannelToFundSourceMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.feeToIncomeAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.penaltyToIncomeAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.chargeOffReasonToExpenseAccountMappings?.length ?? 0) > 0 ||
              (this.loanProductsTemplate.writeOffReasonsToExpenseMappings?.length ?? 0) > 0
                ? true
                : false
          });
          this.loanProductAccountingForm.setControl(
            'paymentChannelToFundSourceMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.paymentChannelToFundSourceMappings || []).map((paymentFundSource: any) => ({
                value: paymentFundSource.paymentType,
                glAccount: paymentFundSource.fundSourceAccount
              }))
            )
          );
          this.loanProductAccountingForm.setControl(
            'feeToIncomeAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.feeToIncomeAccountMappings || []).map((feesIncome: any) => ({
                value: feesIncome.charge,
                glAccount: feesIncome.incomeAccount
              }))
            )
          );
          this.loanProductAccountingForm.setControl(
            'penaltyToIncomeAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.penaltyToIncomeAccountMappings || []).map((penaltyIncome: any) => ({
                value: penaltyIncome.charge,
                glAccount: penaltyIncome.incomeAccount
              }))
            )
          );
          this.loanProductAccountingForm.setControl(
            'chargeOffReasonToExpenseAccountMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.chargeOffReasonToExpenseAccountMappings || []).map(
                (m: ChargeOffReasonToExpenseAccountMapping) => ({
                  value: m.reasonCodeValue,
                  glAccount: m.expenseAccount
                })
              )
            )
          );
          this.loanProductAccountingForm.setControl(
            'writeOffReasonsToExpenseMappings',
            this.formBuilder.array(
              (this.loanProductsTemplate.writeOffReasonsToExpenseMappings || []).map(
                (m: ChargeOffReasonToExpenseAccountMapping) => ({
                  value: m.reasonCodeValue,
                  glAccount: m.expenseAccount
                })
              )
            )
          );
          break;
      }
    }
  }

  createLoanProductAccountingForm() {
    if (this.loanProductService.isLoanProduct) {
      this.loanProductAccountingForm = this.formBuilder.group({
        accountingRule: [
          1,
          this.chargeAmortizationAccountingValidator
        ]
      });
    } else if (this.loanProductService.isWorkingCapital) {
      this.loanProductAccountingForm = this.formBuilder.group({
        accountingRule: 'NONE'
      });
    }
  }

  private bindAdvancedAccountingRulesListener() {
    this.advancedRulesSubscription?.unsubscribe();
    const control = this.loanProductAccountingForm.get('advancedAccountingRules');
    if (!control) {
      return;
    }
    this.advancedRulesSubscription = control.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((advancedAccountingRules: boolean) => {
        if (advancedAccountingRules) {
          for (const mappingControl of LoanProductAccountingStepComponent.ADVANCED_MAPPING_CONTROLS) {
            this.loanProductAccountingForm.addControl(mappingControl, this.formBuilder.array([]));
          }
        } else {
          for (const mappingControl of LoanProductAccountingStepComponent.ADVANCED_MAPPING_CONTROLS) {
            this.loanProductAccountingForm.setControl(mappingControl, this.formBuilder.array([]));
          }
        }
      });
  }

  private removeAdvancedAccountingRuleControls() {
    this.advancedRulesSubscription?.unsubscribe();
    this.advancedRulesSubscription = undefined;
    this.loanProductAccountingForm.removeControl('advancedAccountingRules');
    for (const mappingControl of LoanProductAccountingStepComponent.ADVANCED_MAPPING_CONTROLS) {
      this.loanProductAccountingForm.removeControl(mappingControl);
    }
  }

  setConditionalControls() {
    if (this.loanProductService.isLoanProduct) {
      this.loanProductAccountingForm
        .get('accountingRule')
        .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((accountingRule: any) => {
          if (accountingRule >= 2 && accountingRule <= 4) {
            this.loanProductAccountingForm.addControl(
              'fundSourceAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'loanPortfolioAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'transfersInSuspenseAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'interestOnLoanAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromFeeAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromPenaltyAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromRecoveryAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'writeOffAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'goodwillCreditAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'overpaymentLiabilityAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl('advancedAccountingRules', new UntypedFormControl(false));
            this.loanProductAccountingForm.addControl(
              'chargeOffFraudExpenseAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'chargeOffExpenseAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromChargeOffPenaltyAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromChargeOffFeesAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromChargeOffInterestAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromGoodwillCreditInterestAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromGoodwillCreditFeesAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromGoodwillCreditPenaltyAccountId',
              new UntypedFormControl('', Validators.required)
            );

            this.bindAdvancedAccountingRulesListener();
          } else {
            this.loanProductAccountingForm.removeControl('fundSourceAccountId');
            this.loanProductAccountingForm.removeControl('loanPortfolioAccountId');
            this.loanProductAccountingForm.removeControl('transfersInSuspenseAccountId');
            this.loanProductAccountingForm.removeControl('interestOnLoanAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromFeeAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromPenaltyAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromRecoveryAccountId');
            this.loanProductAccountingForm.removeControl('writeOffAccountId');
            this.loanProductAccountingForm.removeControl('goodwillCreditAccountId');
            this.loanProductAccountingForm.removeControl('overpaymentLiabilityAccountId');
            this.removeAdvancedAccountingRuleControls();
            this.loanProductAccountingForm.removeControl('chargeOffExpenseAccountId');
            this.loanProductAccountingForm.removeControl('chargeOffFraudExpenseAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromChargeOffPenaltyAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromChargeOffFeesAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromChargeOffInterestAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromGoodwillCreditInterestAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromGoodwillCreditFeesAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromGoodwillCreditPenaltyAccountId');
          }

          if (accountingRule === 3 || accountingRule === 4) {
            this.loanProductAccountingForm.addControl(
              'receivableInterestAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'receivableFeeAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'receivablePenaltyAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl('enableAccrualActivityPosting', new UntypedFormControl(false));
          } else {
            this.loanProductAccountingForm.removeControl('receivableInterestAccountId');
            this.loanProductAccountingForm.removeControl('receivableFeeAccountId');
            this.loanProductAccountingForm.removeControl('receivablePenaltyAccountId');
            this.loanProductAccountingForm.removeControl('enableAccrualActivityPosting');
          }
          this.setDeferredIncomeRecognitionControls();
        });
    } else if (this.loanProductService.isWorkingCapital) {
      this.loanProductAccountingForm
        .get('accountingRule')
        .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((accountingRule: any) => {
          if (accountingRule === 'NONE') {
            this.loanProductAccountingForm.removeControl('fundSourceAccountId');
            this.loanProductAccountingForm.removeControl('loanPortfolioAccountId');
            this.loanProductAccountingForm.removeControl('transfersInSuspenseAccountId');

            this.loanProductAccountingForm.removeControl('incomeFromDiscountFeeAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromFeeAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromPenaltyAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromRecoveryAccountId');

            this.loanProductAccountingForm.removeControl('incomeFromChargeOffFeesAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromChargeOffPenaltyAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromGoodwillCreditFeesAccountId');
            this.loanProductAccountingForm.removeControl('incomeFromGoodwillCreditPenaltyAccountId');

            this.loanProductAccountingForm.removeControl('writeOffAccountId');
            this.loanProductAccountingForm.removeControl('goodwillCreditAccountId');
            this.loanProductAccountingForm.removeControl('chargeOffExpenseAccountId');
            this.loanProductAccountingForm.removeControl('chargeOffFraudExpenseAccountId');

            this.loanProductAccountingForm.removeControl('overpaymentLiabilityAccountId');
            this.loanProductAccountingForm.removeControl('deferredIncomeLiabilityAccountId');
            this.loanProductAccountingForm.removeControl('receivableFeeAccountId');
            this.loanProductAccountingForm.removeControl('receivablePenaltyAccountId');

            this.loanProductAccountingForm.removeControl('advancedAccountingRules');
          } else if (accountingRule === 'ACC_DEF_REV_AM') {
            this.loanProductAccountingForm.addControl(
              'fundSourceAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'loanPortfolioAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'transfersInSuspenseAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromDiscountFeeAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromFeeAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromPenaltyAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromRecoveryAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl('incomeFromChargeOffFeesAccountId', new UntypedFormControl(''));
            this.loanProductAccountingForm.addControl(
              'incomeFromChargeOffPenaltyAccountId',
              new UntypedFormControl('')
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromGoodwillCreditFeesAccountId',
              new UntypedFormControl('')
            );
            this.loanProductAccountingForm.addControl(
              'incomeFromGoodwillCreditPenaltyAccountId',
              new UntypedFormControl('')
            );

            this.loanProductAccountingForm.addControl(
              'writeOffAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl('goodwillCreditAccountId', new UntypedFormControl(''));
            this.loanProductAccountingForm.addControl('chargeOffFraudExpenseAccountId', new UntypedFormControl(''));
            this.loanProductAccountingForm.addControl('chargeOffExpenseAccountId', new UntypedFormControl(''));

            this.loanProductAccountingForm.addControl(
              'overpaymentLiabilityAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'deferredIncomeLiabilityAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'receivableFeeAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl(
              'receivablePenaltyAccountId',
              new UntypedFormControl('', Validators.required)
            );
            this.loanProductAccountingForm.addControl('advancedAccountingRules', new UntypedFormControl(false));
            this.advancedRulesSubscription?.unsubscribe();
            this.advancedRulesSubscription = this.loanProductAccountingForm
              .get('advancedAccountingRules')
              ?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe(() => {});
          }
        });
    }
  }

  get paymentChannelToFundSourceMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get('paymentChannelToFundSourceMappings') as UntypedFormArray;
  }

  get feeToIncomeAccountMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get('feeToIncomeAccountMappings') as UntypedFormArray;
  }

  get penaltyToIncomeAccountMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get('penaltyToIncomeAccountMappings') as UntypedFormArray;
  }

  get chargeOffReasonToExpenseAccountMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get('chargeOffReasonToExpenseAccountMappings') as UntypedFormArray;
  }

  get buydownfeeClassificationToIncomeAccountMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get('buydownfeeClassificationToIncomeAccountMappings') as UntypedFormArray;
  }

  get capitalizedIncomeClassificationToIncomeAccountMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get(
      'capitalizedIncomeClassificationToIncomeAccountMappings'
    ) as UntypedFormArray;
  }

  get writeOffReasonsToExpenseMappings(): UntypedFormArray {
    return this.loanProductAccountingForm.get('writeOffReasonsToExpenseMappings') as UntypedFormArray;
  }

  setLoanProductAccountingFormDirty() {
    if (this.loanProductAccountingForm.pristine) {
      this.loanProductAccountingForm.markAsDirty();
    }
  }

  add(formType: string, formArray: UntypedFormArray) {
    this.currentFormValues = [];
    if (formType == 'ChargeOffReasonExpense') {
      this.allowAddChargeOffReasonExpense = true;
      formArray.value.forEach((item: any) => this.currentFormValues.push(item.chargeOffReasonCodeValueId));
      if (this.chargeOffReasonOptions.length == this.currentFormValues.length) {
        this.allowAddChargeOffReasonExpense = false;
        return;
      }
    }
    const data = { ...this.getData(formType), pristine: false };
    const dialogRef = this.dialog.open(FormDialogComponent, { data });
    dialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        if (response?.data) {
          formArray.push(response.data);
          if (formType == 'ChargeOffReasonExpense') {
            this.allowAddChargeOffReasonExpense = formArray.value.length < this.chargeOffReasonOptions.length;
          }

          this.setLoanProductAccountingFormDirty();
          this.changeDetectorRef.markForCheck();
        }
      });
  }

  edit(formType: string, formArray: UntypedFormArray, index: number) {
    const data = { ...this.getData(formType, formArray.at(index).value), layout: { addButtonText: 'Edit' } };
    const dialogRef = this.dialog.open(FormDialogComponent, { data });
    dialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        if (response?.data) {
          formArray.at(index).patchValue(response.data.value);
          this.setLoanProductAccountingFormDirty();
          this.changeDetectorRef.markForCheck();
        }
      });
  }

  delete(formType: string, formArray: UntypedFormArray, index: number) {
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.translateService.instant('labels.text.this') }
    });
    dialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        if (response?.delete) {
          formArray.removeAt(index);
          if (formType == 'ChargeOffReasonExpense') {
            this.allowAddChargeOffReasonExpense = formArray.value.length < this.chargeOffReasonOptions.length;
          }
          this.setLoanProductAccountingFormDirty();
          this.changeDetectorRef.markForCheck();
        }
      });
  }

  getData(formType: string, values?: any) {
    switch (formType) {
      case 'PaymentFundSource':
        return {
          title: 'Configure Fund Sources for Payment Channels',
          formfields: this.getPaymentFundSourceFormfields(values)
        };
      case 'FeesIncome':
        return { title: 'Map Fees to Income Accounts', formfields: this.getFeesIncomeFormfields(values) };
      case 'PenaltyIncome':
        return {
          title: 'Map Penalties to Specific Income Accounts',
          formfields: this.getPenaltyIncomeFormfields(values)
        };
      case 'ChargeOffReasonExpense':
        return {
          title: 'Map Charge-off reasons to Expense accounts',
          formfields: this.getChargeOffReasonExpenseFormfields(values)
        };
    }
  }

  getPaymentFundSourceFormfields(values?: any) {
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'paymentTypeId',
        label: 'Payment Type',
        value: values ? values.paymentTypeId : (this.paymentTypeData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.paymentTypeData },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'fundSourceAccountId',
        label: 'Fund Source',
        value: values ? values.fundSourceAccountId : (this.assetAccountData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.assetAccountData },
        required: true,
        order: 2
      })
    ];
    return formfields;
  }

  getFeesIncomeFormfields(values?: any) {
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'chargeId',
        label: 'Fees',
        value: values ? values.chargeId : (this.chargeData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.chargeData },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'incomeAccountId',
        label: 'Income Account',
        value: values ? values.incomeAccountId : (this.incomeAndLiabilityAccountData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.incomeAndLiabilityAccountData },
        required: true,
        order: 2
      })
    ];
    return formfields;
  }

  getPenaltyIncomeFormfields(values?: any) {
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'chargeId',
        label: 'Penalty',
        value: values ? values.chargeId : (this.penaltyData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.penaltyData },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'incomeAccountId',
        label: 'Income Account',
        value: values ? values.incomeAccountId : (this.incomeAccountData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.incomeAccountData },
        required: true,
        order: 2
      })
    ];
    return formfields;
  }

  getChargeOffReasonExpenseFormfields(values?: any) {
    const reasonOptions = (this.chargeOffReasonOptions || []).filter(
      (item: any) => !this.currentFormValues.includes(item.id)
    );
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'chargeOffReasonCodeValueId',
        label: 'Charge-off reason',
        value: values ? values.chargeOffReasonCodeValueId : (reasonOptions[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: reasonOptions },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'expenseAccountId',
        label: 'Expense Account',
        value: values ? values.expenseAccountId : (this.expenseAccountData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.expenseAccountData },
        required: true,
        order: 2
      })
    ];
    return formfields;
  }

  /** Capitalized income, buy down fees and charge amortization all post to the deferred income account. */
  get usesDeferredIncomeAccount(): boolean {
    return !!(
      this.deferredIncomeRecognition?.capitalizedIncome?.enableIncomeCapitalization ||
      this.deferredIncomeRecognition?.buyDownFee?.enableBuyDownFee ||
      this.deferredIncomeRecognition?.chargeAmortization?.enableChargeAmortization
    );
  }

  /** Fineract does not amortize charges with cash based accounting. */
  private readonly chargeAmortizationAccountingValidator = (control: AbstractControl): ValidationErrors | null =>
    this.loanProductService.isLoanProduct &&
    control.value === CASH_BASED_ACCOUNTING_RULE &&
    this.deferredIncomeRecognition?.chargeAmortization?.enableChargeAmortization
      ? { chargeAmortizationNotSupported: true }
      : null;

  get isAccountingAccrualBased(): boolean {
    const accountingRule = this.loanProductAccountingForm.value.accountingRule;
    if (this.loanProductService.isLoanProduct) {
      return accountingRule === 3 || accountingRule === 4;
    }
    return false;
  }

  get loanProductAccounting() {
    return this.loanProductAccountingForm.getRawValue();
  }

  setDeferredIncomeRecognitionControls() {
    if (!this.loanProductService.isLoanProduct) {
      return;
    }
    if (!this.isAccountingAccrualBased || !this.deferredIncomeRecognition) {
      this.loanProductAccountingForm.removeControl('deferredIncomeLiabilityAccountId');
      this.loanProductAccountingForm.removeControl('incomeFromCapitalizationAccountId');
      this.loanProductAccountingForm.removeControl('buyDownExpenseAccountId');
      this.loanProductAccountingForm.removeControl('incomeFromBuyDownAccountId');
      return;
    }

    if (this.usesDeferredIncomeAccount) {
      this.loanProductAccountingForm.addControl(
        'deferredIncomeLiabilityAccountId',
        new UntypedFormControl('', Validators.required)
      );
    } else {
      this.loanProductAccountingForm.removeControl('deferredIncomeLiabilityAccountId');
    }
    if (this.deferredIncomeRecognition.capitalizedIncome?.enableIncomeCapitalization) {
      this.loanProductAccountingForm.addControl(
        'incomeFromCapitalizationAccountId',
        new UntypedFormControl('', Validators.required)
      );
    } else {
      this.loanProductAccountingForm.removeControl('incomeFromCapitalizationAccountId');
    }
    if (this.deferredIncomeRecognition.buyDownFee?.enableBuyDownFee) {
      if (this.deferredIncomeRecognition.buyDownFee?.merchantBuyDownFee) {
        this.loanProductAccountingForm.addControl(
          'buyDownExpenseAccountId',
          new UntypedFormControl('', Validators.required)
        );
      } else {
        this.loanProductAccountingForm.removeControl('buyDownExpenseAccountId');
      }
      this.loanProductAccountingForm.addControl(
        'incomeFromBuyDownAccountId',
        new UntypedFormControl('', Validators.required)
      );
    } else {
      this.loanProductAccountingForm.removeControl('buyDownExpenseAccountId');
      this.loanProductAccountingForm.removeControl('incomeFromBuyDownAccountId');
    }
  }

  formChangeEvent(accountingData: AdvancedMappingDTO) {
    if (accountingData.formType === 'BuydownFeeClassificationToIncome') {
      this.loanProductAccountingForm.setControl(
        'buydownfeeClassificationToIncomeAccountMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            classificationCodeValueId: m.value.id,
            incomeAccountId: m.glAccount.id
          }))
        )
      );
    } else if (accountingData.formType === 'CapitalizedIncomeClassificationToIncome') {
      this.loanProductAccountingForm.setControl(
        'capitalizedIncomeClassificationToIncomeAccountMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            classificationCodeValueId: m.value.id,
            incomeAccountId: m.glAccount.id
          }))
        )
      );
    } else if (accountingData.formType === 'WriteOffReasonToExpense') {
      this.loanProductAccountingForm.setControl(
        'writeOffReasonsToExpenseMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            writeOffReasonCodeValueId: m.value.id,
            expenseAccountId: m.glAccount.id
          }))
        )
      );
    } else if (accountingData.formType === 'PaymentFundSource') {
      this.loanProductAccountingForm.setControl(
        'paymentChannelToFundSourceMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            paymentTypeId: m.value.id,
            fundSourceAccountId: m.glAccount.id
          }))
        )
      );
    } else if (accountingData.formType === 'FeesIncome') {
      this.loanProductAccountingForm.setControl(
        'feeToIncomeAccountMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            chargeId: m.value.id,
            incomeAccountId: m.glAccount.id
          }))
        )
      );
    } else if (accountingData.formType === 'PenaltyIncome') {
      this.loanProductAccountingForm.setControl(
        'penaltyToIncomeAccountMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            chargeId: m.value.id,
            incomeAccountId: m.glAccount.id
          }))
        )
      );
    } else if (accountingData.formType === 'ChargeOffReasonExpense') {
      this.loanProductAccountingForm.setControl(
        'chargeOffReasonToExpenseAccountMappings',
        this.formBuilder.array(
          (accountingData.values || []).map((m: AccountingMappingDTO) => ({
            chargeOffReasonCodeValueId: m.value.id,
            expenseAccountId: m.glAccount.id
          }))
        )
      );
    }
    this.setLoanProductAccountingFormDirty();
  }
}
