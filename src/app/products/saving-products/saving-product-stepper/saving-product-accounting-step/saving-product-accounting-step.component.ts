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
  OnInit,
  Input,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  UntypedFormGroup,
  UntypedFormBuilder,
  UntypedFormArray,
  Validators,
  UntypedFormControl,
  ReactiveFormsModule
} from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';

import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';

import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { SelectBase } from 'app/shared/form-dialog/formfield/model/select-base';
import { TranslateService } from '@ngx-translate/core';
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
  selector: 'mifosx-saving-product-accounting-step',
  templateUrl: './saving-product-accounting-step.component.html',
  styleUrls: ['./saving-product-accounting-step.component.scss'],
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
export class SavingProductAccountingStepComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  private static readonly BASE_ACCOUNTING_CONTROLS = [
    'savingsReferenceAccountId',
    'overdraftPortfolioControlId',
    'savingsControlAccountId',
    'transfersInSuspenseAccountId',
    'interestOnSavingsAccountId',
    'writeOffAccountId',
    'incomeFromFeeAccountId',
    'incomeFromPenaltyAccountId',
    'incomeFromInterestId'
  ] as const;

  private static readonly ACCRUAL_ACCOUNTING_CONTROLS = [
    'feesReceivableAccountId',
    'penaltiesReceivableAccountId',
    'interestReceivableAccountId',
    'interestPayableAccountId'
  ] as const;

  private static readonly ADVANCED_MAPPING_CONTROLS = [
    'paymentChannelToFundSourceMappings',
    'feeToIncomeAccountMappings',
    'penaltyToIncomeAccountMappings'
  ] as const;

  @Input() embedded = false;
  @Input() savingProductsTemplate: any;
  @Input() accountingRuleData: any;
  @Input() isDormancyTrackingActive: UntypedFormControl;
  @Input() savingProductFormValid: boolean;
  @Input() allowOverdraft: UntypedFormControl;

  savingProductAccountingForm: UntypedFormGroup;

  chargeData: any;
  penaltyData: any;
  paymentTypeData: any;
  assetAccountData: any;
  incomeAccountData: any;
  expenseAccountData: any;
  liabilityAccountData: any;
  incomeAndLiabilityAccountData: any;
  combinedAccountData: any[];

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
    this.createsavingProductAccountingForm();
    this.setConditionalControls();
  }

  ngOnInit() {
    this.registerInputSubscriptions();
    this.chargeData = this.savingProductsTemplate?.chargeOptions || [];
    this.penaltyData = this.savingProductsTemplate?.penaltyOptions || [];
    this.paymentTypeData = this.savingProductsTemplate?.paymentTypeOptions || [];
    const mappingOptions = this.savingProductsTemplate?.accountingMappingOptions || {};
    this.assetAccountData = mappingOptions.assetAccountOptions || [];
    this.incomeAccountData = mappingOptions.incomeAccountOptions || [];
    this.expenseAccountData = mappingOptions.expenseAccountOptions || [];
    this.liabilityAccountData = mappingOptions.liabilityAccountOptions || [];
    this.combinedAccountData = [
      ...this.assetAccountData,
      ...this.incomeAccountData,
      ...this.expenseAccountData,
      ...this.liabilityAccountData
    ];
    this.combinedAccountData.sort((a, b) => {
      const valueA = a.name.toLowerCase();
      const valueB = b.name.toLowerCase();
      if (valueA < valueB) {
        return -1;
      }
      if (valueA > valueB) {
        return 1;
      }
      return 0;
    });

    this.savingProductAccountingForm.patchValue({
      accountingRule: this.savingProductsTemplate?.accountingRule?.id ?? 1
    });

    if (this.isCashOrAccrualAccounting()) {
      const mappings = this.savingProductsTemplate?.accountingMappings || {};
      const hasAdvancedAccountingRules = Boolean(
        this.savingProductsTemplate?.paymentChannelToFundSourceMappings?.length ||
        this.savingProductsTemplate?.feeToIncomeAccountMappings?.length ||
        this.savingProductsTemplate?.penaltyToIncomeAccountMappings?.length ||
        this.savingProductsTemplate?.accrualCharges?.length
      );

      this.savingProductAccountingForm.patchValue({
        savingsReferenceAccountId: mappings.savingsReferenceAccount?.id ?? '',
        overdraftPortfolioControlId: mappings.overdraftPortfolioControl?.id ?? '',
        savingsControlAccountId: mappings.savingsControlAccount?.id ?? '',
        transfersInSuspenseAccountId: mappings.transfersInSuspenseAccount?.id ?? '',
        interestOnSavingsAccountId: mappings.interestOnSavingsAccount?.id ?? '',
        writeOffAccountId: mappings.writeOffAccount?.id ?? '',
        incomeFromFeeAccountId: mappings.incomeFromFeeAccount?.id ?? '',
        incomeFromPenaltyAccountId: mappings.incomeFromPenaltyAccount?.id ?? '',
        incomeFromInterestId: mappings.incomeFromInterest?.id ?? '',
        advancedAccountingRules: hasAdvancedAccountingRules
      });

      if (this.isAccrualAccounting()) {
        this.savingProductAccountingForm.patchValue({
          feesReceivableAccountId: mappings.feeReceivableAccount?.id ?? '',
          penaltiesReceivableAccountId: mappings.penaltyReceivableAccount?.id ?? '',
          interestReceivableAccountId: mappings.interestReceivableAccount?.id ?? '',
          interestPayableAccountId: mappings.interestPayableAccount?.id ?? ''
        });
      }

      if (this.isDormancyTrackingActive?.value) {
        this.savingProductAccountingForm.patchValue({
          escheatLiabilityId: mappings.escheatLiabilityAccount?.id ?? ''
        });
      }

      if (hasAdvancedAccountingRules) {
        this.savingProductAccountingForm.setControl(
          'paymentChannelToFundSourceMappings',
          this.formBuilder.array(
            (this.savingProductsTemplate.paymentChannelToFundSourceMappings || []).map((paymentFundSource: any) =>
              this.formBuilder.group({
                paymentTypeId: paymentFundSource.paymentType?.id,
                fundSourceAccountId: paymentFundSource.fundSourceAccount?.id
              })
            )
          )
        );
        this.savingProductAccountingForm.setControl(
          'feeToIncomeAccountMappings',
          this.formBuilder.array(
            (this.savingProductsTemplate.feeToIncomeAccountMappings || []).map((feesIncome: any) =>
              this.formBuilder.group({
                chargeId: feesIncome.charge?.id,
                incomeAccountId: feesIncome.incomeAccount?.id
              })
            )
          )
        );
        this.savingProductAccountingForm.setControl(
          'penaltyToIncomeAccountMappings',
          this.formBuilder.array(
            (this.savingProductsTemplate.penaltyToIncomeAccountMappings || []).map((penaltyIncome: any) =>
              this.formBuilder.group({
                chargeId: penaltyIncome.charge?.id,
                incomeAccountId: penaltyIncome.incomeAccount?.id
              })
            )
          )
        );
      }
    }
    this.changeDetectorRef.markForCheck();
  }

  createsavingProductAccountingForm() {
    this.savingProductAccountingForm = this.formBuilder.group({
      accountingRule: [1]
    });
  }

  private ensureControl(name: string, control: AbstractControl): boolean {
    if (this.savingProductAccountingForm.contains(name)) {
      return false;
    }
    this.savingProductAccountingForm.addControl(name, control);
    return true;
  }

  private removeControls(names: readonly string[]): void {
    for (const name of names) {
      if (this.savingProductAccountingForm.contains(name)) {
        this.savingProductAccountingForm.removeControl(name);
      }
    }
  }

  setConditionalControls() {
    this.savingProductAccountingForm
      .get('accountingRule')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((accountingRule: any) => {
        if (accountingRule === 2 || accountingRule === 3) {
          for (const controlName of SavingProductAccountingStepComponent.BASE_ACCOUNTING_CONTROLS) {
            this.ensureControl(controlName, new UntypedFormControl('', Validators.required));
          }
          if (this.ensureControl('advancedAccountingRules', new UntypedFormControl(false))) {
            this.savingProductAccountingForm
              .get('advancedAccountingRules')
              .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe((advancedAccountingRules: boolean) => {
                if (advancedAccountingRules) {
                  for (const arrayName of SavingProductAccountingStepComponent.ADVANCED_MAPPING_CONTROLS) {
                    this.ensureControl(arrayName, this.formBuilder.array([]));
                  }
                } else {
                  this.removeControls(SavingProductAccountingStepComponent.ADVANCED_MAPPING_CONTROLS);
                }
                this.changeDetectorRef.markForCheck();
              });
          }

          if (accountingRule === 3) {
            this.ensureControl('feesReceivableAccountId', new UntypedFormControl('', Validators.required));
            this.ensureControl('penaltiesReceivableAccountId', new UntypedFormControl('', Validators.required));
            this.ensureControl('interestPayableAccountId', new UntypedFormControl('', Validators.required));
            if (this.allowOverdraft?.value) {
              this.ensureControl('interestReceivableAccountId', new UntypedFormControl(''));
            }
          } else {
            this.removeControls(SavingProductAccountingStepComponent.ACCRUAL_ACCOUNTING_CONTROLS);
          }

          if (this.isDormancyTrackingActive?.value) {
            this.ensureControl('escheatLiabilityId', new UntypedFormControl('', Validators.required));
          }
        } else {
          this.removeControls([
            ...SavingProductAccountingStepComponent.BASE_ACCOUNTING_CONTROLS,
            'advancedAccountingRules',
            'escheatLiabilityId',
            ...SavingProductAccountingStepComponent.ACCRUAL_ACCOUNTING_CONTROLS,
            ...SavingProductAccountingStepComponent.ADVANCED_MAPPING_CONTROLS
          ]);
        }
        this.changeDetectorRef.markForCheck();
      });
  }

  private registerInputSubscriptions(): void {
    this.allowOverdraft?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((allowOverdraft: boolean) => {
      if (allowOverdraft && this.isAccrualAccounting()) {
        this.ensureControl('interestReceivableAccountId', new UntypedFormControl(''));
      } else {
        this.removeControls(['interestReceivableAccountId']);
      }
      this.changeDetectorRef.markForCheck();
    });

    this.isDormancyTrackingActive?.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((isDormancyTrackingActive: boolean) => {
        if (isDormancyTrackingActive && this.isCashOrAccrualAccounting()) {
          this.ensureControl('escheatLiabilityId', new UntypedFormControl('', Validators.required));
        } else {
          this.removeControls(['escheatLiabilityId']);
        }
        this.changeDetectorRef.markForCheck();
      });
  }

  get paymentChannelToFundSourceMappings(): UntypedFormArray {
    return this.savingProductAccountingForm.get('paymentChannelToFundSourceMappings') as UntypedFormArray;
  }

  get feeToIncomeAccountMappings(): UntypedFormArray {
    return this.savingProductAccountingForm.get('feeToIncomeAccountMappings') as UntypedFormArray;
  }

  get penaltyToIncomeAccountMappings(): UntypedFormArray {
    return this.savingProductAccountingForm.get('penaltyToIncomeAccountMappings') as UntypedFormArray;
  }

  setSavingProductAccountingFormDirty() {
    if (this.savingProductAccountingForm.pristine) {
      this.savingProductAccountingForm.markAsDirty();
    }
  }

  existCharges(): boolean {
    return this.chargeData.length > 0;
  }

  add(formType: string, formArray: UntypedFormArray) {
    const data = { ...this.getData(formType), pristine: false };
    const dialogRef = this.dialog.open(FormDialogComponent, { data, width: '20rem' });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        formArray.push(response.data);
        this.setSavingProductAccountingFormDirty();
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  edit(formType: string, formArray: UntypedFormArray, index: number) {
    const data = { ...this.getData(formType, formArray.at(index).value), layout: { addButtonText: 'Edit' } };
    const dialogRef = this.dialog.open(FormDialogComponent, { data });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        formArray.at(index).patchValue(response.data.value);
        this.setSavingProductAccountingFormDirty();
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  delete(formArray: UntypedFormArray, index: number) {
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `this` }
    });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        formArray.removeAt(index);
        this.setSavingProductAccountingFormDirty();
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  getData(formType: string, values?: any) {
    switch (formType) {
      case 'PaymentFundSource':
        return {
          title: this.translateService.instant('labels.heading.Configure Fund Sources for Payment Channels'),
          formfields: this.getPaymentFundSourceFormfields(values)
        };
      case 'FeesIncome':
        return {
          title: this.translateService.instant('labels.heading.Map Fees to Specific Income Accounts'),
          formfields: this.getFeesIncomeFormfields(values)
        };
      case 'PenaltyIncome':
        return {
          title: this.translateService.instant('labels.heading.Map Penalties to Specific Income Accounts'),
          formfields: this.getPenaltyIncomeFormfields(values)
        };
    }
  }

  getPaymentFundSourceFormfields(values?: any) {
    const formfields: FormfieldBase[] = [
      new SelectBase({
        controlName: 'paymentTypeId',
        label: this.translateService.instant('labels.inputs.Payment Type'),
        value: values ? values.paymentTypeId : this.paymentTypeData?.[0]?.id,
        options: { label: 'name', value: 'id', data: this.paymentTypeData },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'fundSourceAccountId',
        label: this.translateService.instant('labels.inputs.Fund Source'),
        value: values ? values.fundSourceAccountId : this.combinedAccountData?.[0]?.id,
        options: { label: 'name', value: 'id', data: this.combinedAccountData },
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
        label: this.translateService.instant('labels.inputs.Fees'),
        value: values ? values.chargeId : this.chargeData?.[0]?.id,
        options: { label: 'name', value: 'id', data: this.chargeData },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'incomeAccountId',
        label: this.translateService.instant('labels.inputs.Income Account'),
        value: values ? values.incomeAccountId : this.incomeAccountData?.[0]?.id,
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
        label: this.translateService.instant('labels.inputs.Penalty'),
        value: values ? values.chargeId : this.penaltyData?.[0]?.id,
        options: { label: 'name', value: 'id', data: this.penaltyData },
        required: true,
        order: 1
      }),
      new SelectBase({
        controlName: 'incomeAccountId',
        label: this.translateService.instant('labels.inputs.Income Account'),
        value: values ? values.incomeAccountId : this.incomeAccountData?.[0]?.id,
        options: { label: 'name', value: 'id', data: this.incomeAccountData },
        required: true,
        order: 2
      })
    ];
    return formfields;
  }

  get savingProductAccounting() {
    return this.savingProductAccountingForm.value;
  }

  isCashOrAccrualAccounting(): boolean {
    return (
      this.savingProductAccountingForm.value.accountingRule === 2 ||
      this.savingProductAccountingForm.value.accountingRule === 3
    );
  }

  isAccrualAccounting(): boolean {
    return this.savingProductAccountingForm.value.accountingRule === 3;
  }
}
