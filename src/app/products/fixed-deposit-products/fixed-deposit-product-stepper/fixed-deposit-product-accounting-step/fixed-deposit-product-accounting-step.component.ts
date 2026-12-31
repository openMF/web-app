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
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import {
  UntypedFormArray,
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
  ReactiveFormsModule
} from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';

import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';

import { TranslateService } from '@ngx-translate/core';
import { Accounting } from 'app/core/utils/accounting';
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import { MatRadioGroup, MatRadioButton } from '@angular/material/radio';
import { MatDivider } from '@angular/material/divider';
import { GlAccountSelectorComponent } from '../../../../shared/accounting/gl-account-selector/gl-account-selector.component';
import { MatCheckbox } from '@angular/material/checkbox';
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
import { FindPipe } from '../../../../pipes/find.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-fixed-deposit-product-accounting-step',
  templateUrl: './fixed-deposit-product-accounting-step.component.html',
  styleUrls: ['./fixed-deposit-product-accounting-step.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatRadioGroup,
    MatRadioButton,
    MatDivider,
    GlAccountSelectorComponent,
    MatCheckbox,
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
    FindPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FixedDepositProductAccountingStepComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  dialog = inject(MatDialog);
  private accounting = inject(Accounting);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  private advancedAccountingRulesSub?: Subscription;

  @Input() fixedDepositProductsTemplate: any;
  @Input() accountingRuleData: any;
  @Input() fixedDepositProductFormValid: boolean;

  fixedDepositProductAccountingForm: UntypedFormGroup;

  chargeData: any;
  penaltyData: any;
  paymentTypeData: any;
  assetAccountData: any;
  incomeAccountData: any;
  expenseAccountData: any;
  liabilityAccountData: any;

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

  constructor() {
    this.createfixedDepositProductAccountingForm();
    this.setConditionalControls();
  }

  ngOnInit() {
    this.chargeData = this.fixedDepositProductsTemplate?.chargeOptions || [];
    this.penaltyData = this.fixedDepositProductsTemplate?.penaltyOptions || [];
    this.paymentTypeData = this.fixedDepositProductsTemplate?.paymentTypeOptions || [];
    this.assetAccountData = this.fixedDepositProductsTemplate?.accountingMappingOptions?.assetAccountOptions || [];
    this.incomeAccountData = this.fixedDepositProductsTemplate?.accountingMappingOptions?.incomeAccountOptions || [];
    this.expenseAccountData = this.fixedDepositProductsTemplate?.accountingMappingOptions?.expenseAccountOptions || [];
    this.liabilityAccountData =
      this.fixedDepositProductsTemplate?.accountingMappingOptions?.liabilityAccountOptions || [];
    if (this.fixedDepositProductsTemplate?.id) {
      this.assignAccountingStepData();
    }
  }

  assignAccountingStepData() {
    this.fixedDepositProductAccountingForm.patchValue({
      accountingRule: this.fixedDepositProductsTemplate.accountingRule?.id ?? 1
    });
    if (this.isCashOrAccrualAccounting()) {
      const mappings = this.fixedDepositProductsTemplate.accountingMappings || {};
      this.fixedDepositProductAccountingForm.patchValue({
        savingsReferenceAccountId: mappings.savingsReferenceAccount?.id ?? '',
        savingsControlAccountId: mappings.savingsControlAccount?.id ?? '',
        transfersInSuspenseAccountId: mappings.transfersInSuspenseAccount?.id ?? '',
        incomeFromFeeAccountId: mappings.incomeFromFeeAccount?.id ?? '',
        incomeFromPenaltyAccountId: mappings.incomeFromPenaltyAccount?.id ?? '',
        interestOnSavingsAccountId: mappings.interestOnSavingsAccount?.id ?? ''
      });

      if (this.isAccrualAccounting()) {
        this.fixedDepositProductAccountingForm.patchValue({
          feesReceivableAccountId: mappings.feeReceivableAccount?.id ?? '',
          penaltiesReceivableAccountId: mappings.penaltyReceivableAccount?.id ?? '',
          interestPayableAccountId: mappings.interestPayableAccount?.id ?? ''
        });
      }

      const paymentChannelMappings = this.fixedDepositProductsTemplate.paymentChannelToFundSourceMappings || [];
      const feeMappings = this.fixedDepositProductsTemplate.feeToIncomeAccountMappings || [];
      const penaltyMappings = this.fixedDepositProductsTemplate.penaltyToIncomeAccountMappings || [];

      if (paymentChannelMappings.length > 0 || feeMappings.length > 0 || penaltyMappings.length > 0) {
        this.fixedDepositProductAccountingForm.patchValue({
          advancedAccountingRules: true
        });
      }
      if (paymentChannelMappings.length > 0) {
        const formArray = this.paymentChannelToFundSourceMappings;
        paymentChannelMappings.forEach((paymentChannelToFundSourceMapping: any) => {
          const paymentChannelToFundSourceMappingData = this.formBuilder.group({
            paymentTypeId: [
              paymentChannelToFundSourceMapping.paymentType?.id,
              Validators.required
            ],
            fundSourceAccountId: [
              paymentChannelToFundSourceMapping.fundSourceAccount?.id,
              Validators.required
            ]
          });
          formArray?.push(paymentChannelToFundSourceMappingData);
        });
      }
      if (feeMappings.length > 0) {
        const formArray = this.feeToIncomeAccountMappings;
        feeMappings.forEach((feeToIncomeAccountMapping: any) => {
          const feeToIncomeAccountMappingData = this.formBuilder.group({
            chargeId: [
              feeToIncomeAccountMapping.charge?.id,
              Validators.required
            ],
            incomeAccountId: [
              feeToIncomeAccountMapping.incomeAccount?.id,
              Validators.required
            ]
          });
          formArray?.push(feeToIncomeAccountMappingData);
        });
      }
      if (penaltyMappings.length > 0) {
        const formArray = this.penaltyToIncomeAccountMappings;
        penaltyMappings.forEach((penaltyToIncomeAccountMapping: any) => {
          const penaltyToIncomeAccountMappingData = this.formBuilder.group({
            chargeId: [
              penaltyToIncomeAccountMapping.charge?.id,
              Validators.required
            ],
            incomeAccountId: [
              penaltyToIncomeAccountMapping.incomeAccount?.id,
              Validators.required
            ]
          });
          formArray?.push(penaltyToIncomeAccountMappingData);
        });
      }
    }
  }

  createfixedDepositProductAccountingForm() {
    this.fixedDepositProductAccountingForm = this.formBuilder.group({
      accountingRule: [1]
    });
  }

  existCharges(): boolean {
    return this.chargeData.length > 0;
  }

  private ensureControl(controlName: string, control: UntypedFormControl | UntypedFormArray) {
    if (!this.fixedDepositProductAccountingForm.contains(controlName)) {
      this.fixedDepositProductAccountingForm.addControl(controlName, control);
    }
  }

  private removeControls(controlNames: string[]) {
    controlNames.forEach((controlName) => {
      if (this.fixedDepositProductAccountingForm.contains(controlName)) {
        this.fixedDepositProductAccountingForm.removeControl(controlName);
      }
    });
  }

  private removeAdvancedAccountingMappings() {
    this.removeControls([
      'paymentChannelToFundSourceMappings',
      'feeToIncomeAccountMappings',
      'penaltyToIncomeAccountMappings'
    ]);
  }

  setConditionalControls() {
    this.fixedDepositProductAccountingForm
      .get('accountingRule')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((accountingRule: any) => {
        if (accountingRule === 2 || accountingRule === 3) {
          this.ensureControl('savingsReferenceAccountId', new UntypedFormControl('', Validators.required));
          this.ensureControl('savingsControlAccountId', new UntypedFormControl('', Validators.required));
          this.ensureControl('transfersInSuspenseAccountId', new UntypedFormControl('', Validators.required));
          this.ensureControl('interestOnSavingsAccountId', new UntypedFormControl('', Validators.required));
          this.ensureControl('incomeFromFeeAccountId', new UntypedFormControl('', Validators.required));
          this.ensureControl('incomeFromPenaltyAccountId', new UntypedFormControl('', Validators.required));
          this.ensureControl('advancedAccountingRules', new UntypedFormControl(false));

          if (accountingRule === 3) {
            this.ensureControl('feesReceivableAccountId', new UntypedFormControl('', Validators.required));
            this.ensureControl('penaltiesReceivableAccountId', new UntypedFormControl('', Validators.required));
            this.ensureControl('interestPayableAccountId', new UntypedFormControl('', Validators.required));
          } else {
            this.removeControls([
              'feesReceivableAccountId',
              'penaltiesReceivableAccountId',
              'interestPayableAccountId'
            ]);
          }

          this.advancedAccountingRulesSub?.unsubscribe();
          this.advancedAccountingRulesSub = this.fixedDepositProductAccountingForm
            .get('advancedAccountingRules')
            .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((advancedAccountingRules: boolean) => {
              if (advancedAccountingRules) {
                this.ensureControl('paymentChannelToFundSourceMappings', this.formBuilder.array([]));
                this.ensureControl('feeToIncomeAccountMappings', this.formBuilder.array([]));
                this.ensureControl('penaltyToIncomeAccountMappings', this.formBuilder.array([]));
              } else {
                this.removeAdvancedAccountingMappings();
              }
            });
        } else {
          this.advancedAccountingRulesSub?.unsubscribe();
          this.advancedAccountingRulesSub = undefined;
          this.removeControls([
            'savingsReferenceAccountId',
            'overdraftPortfolioControlId',
            'savingsControlAccountId',
            'transfersInSuspenseAccountId',
            'interestOnSavingsAccountId',
            'writeOffAccountId',
            'incomeFromFeeAccountId',
            'incomeFromPenaltyAccountId',
            'incomeFromInterestId',
            'advancedAccountingRules',
            'escheatLiabilityId',
            'feesReceivableAccountId',
            'penaltiesReceivableAccountId',
            'interestPayableAccountId'
          ]);
          this.removeAdvancedAccountingMappings();
        }
      });
  }

  get paymentChannelToFundSourceMappings(): UntypedFormArray {
    return this.fixedDepositProductAccountingForm.get('paymentChannelToFundSourceMappings') as UntypedFormArray;
  }

  get feeToIncomeAccountMappings(): UntypedFormArray {
    return this.fixedDepositProductAccountingForm.get('feeToIncomeAccountMappings') as UntypedFormArray;
  }

  get penaltyToIncomeAccountMappings(): UntypedFormArray {
    return this.fixedDepositProductAccountingForm.get('penaltyToIncomeAccountMappings') as UntypedFormArray;
  }

  add(formType: string, formArray: UntypedFormArray) {
    const data = { ...this.getData(formType), pristine: false };
    const dialogRef = this.dialog.open(FormDialogComponent, { data });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        formArray.push(response.data);
        this.cdr.markForCheck();
      }
    });
  }

  edit(formType: string, formArray: UntypedFormArray, index: number) {
    const data = { ...this.getData(formType, formArray.at(index).value), layout: { addButtonText: 'Edit' } };
    const dialogRef = this.dialog.open(FormDialogComponent, { data });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        formArray.at(index).patchValue(response.data.value);
        this.cdr.markForCheck();
      }
    });
  }

  delete(formArray: UntypedFormArray, index: number) {
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: this.translateService.instant('labels.text.this') }
    });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        formArray.removeAt(index);
        this.cdr.markForCheck();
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
        value: values ? values.incomeAccountId : (this.incomeAccountData?.[0]?.id ?? ''),
        options: { label: 'name', value: 'id', data: this.incomeAccountData },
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

  get fixedDepositProductAccounting() {
    return this.fixedDepositProductAccountingForm.value;
  }

  isCashOrAccrualAccounting(): boolean {
    return this.accounting.isCashOrAccrualAccountingRuleId(this.fixedDepositProductAccountingForm.value.accountingRule);
  }

  isAccrualAccounting(): boolean {
    return this.accounting.isAccrualAccountingRuleId(this.fixedDepositProductAccountingForm.value.accountingRule);
  }
}
