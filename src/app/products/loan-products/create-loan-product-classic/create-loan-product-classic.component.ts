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
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/** Custom Components */
import { LoanProductDetailsStepComponent } from '../loan-product-stepper/loan-product-details-step/loan-product-details-step.component';
import { LoanProductCurrencyStepComponent } from '../loan-product-stepper/loan-product-currency-step/loan-product-currency-step.component';
import { LoanProductTermsStepComponent } from '../loan-product-stepper/loan-product-terms-step/loan-product-terms-step.component';
import { LoanProductSettingsStepComponent } from '../loan-product-stepper/loan-product-settings-step/loan-product-settings-step.component';
import { LoanProductChargesStepComponent } from '../loan-product-stepper/loan-product-charges-step/loan-product-charges-step.component';
import { LoanProductAccountingStepComponent } from '../loan-product-stepper/loan-product-accounting-step/loan-product-accounting-step.component';
import { LoanProductInterestRefundStepComponent } from '../loan-product-stepper/loan-product-interest-refund-step/loan-product-interest-refund-step.component';

/** Custom Services */
import { ProductsService } from 'app/products/products.service';
import { LoanProducts } from '../loan-products';
import {
  AdvancedPaymentAllocation,
  AdvancedPaymentStrategy,
  BuyDownFee,
  CapitalizedIncome,
  DeferredIncomeRecognition,
  PaymentAllocation
} from '../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';
import { Accounting } from 'app/core/utils/accounting';
import { StringEnumOptionData } from '../../../shared/models/option-data.model';
import { LoanProductDeferredIncomeRecognitionStepComponent } from '../loan-product-stepper/loan-product-capitalized-income-step/loan-product-deferred-income-recognition-step.component';
import { UntypedFormGroup } from '@angular/forms';
import { MatStepper, MatStepperIcon, MatStep, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { LoanProductPaymentStrategyStepComponent } from '../loan-product-stepper/loan-product-payment-strategy-step/loan-product-payment-strategy-step.component';
import { StepperButtonsComponent } from '../../../shared/steppers/stepper-buttons/stepper-buttons.component';
import { LoanProductPreviewStepComponent } from '../loan-product-stepper/loan-product-preview-step/loan-product-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { chargeAmortizationFlagPayload, readChargeAmortization } from '../models/charge-amortization-flag';
import { LoanProductBaseComponent } from '../common/loan-product-base.component';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

@Component({
  selector: 'mifosx-create-loan-product-classic',
  templateUrl: './create-loan-product-classic.component.html',
  styleUrls: ['./create-loan-product-classic.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepper,
    MatStepperIcon,
    FaIconComponent,
    MatStep,
    MatStepLabel,
    LoanProductDetailsStepComponent,
    LoanProductCurrencyStepComponent,
    LoanProductSettingsStepComponent,
    LoanProductInterestRefundStepComponent,
    LoanProductPaymentStrategyStepComponent,
    StepperButtonsComponent,
    LoanProductTermsStepComponent,
    LoanProductChargesStepComponent,
    LoanProductDeferredIncomeRecognitionStepComponent,
    LoanProductAccountingStepComponent,
    LoanProductPreviewStepComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateLoanProductClassicComponent extends LoanProductBaseComponent implements OnInit, AfterViewInit {
  private pendingApproval = inject(PendingApprovalService);
  private route = inject(ActivatedRoute);
  private productsService = inject(ProductsService);
  private loanProducts = inject(LoanProducts);
  private accounting = inject(Accounting);
  private advancedPaymentStrategy = inject(AdvancedPaymentStrategy);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild(LoanProductDetailsStepComponent, { static: true }) loanProductDetailsStep: LoanProductDetailsStepComponent;
  @ViewChild(LoanProductCurrencyStepComponent, { static: true })
  loanProductCurrencyStep: LoanProductCurrencyStepComponent;
  @ViewChild(LoanProductInterestRefundStepComponent, { static: false })
  loanProductInterestRefundStep: LoanProductInterestRefundStepComponent;
  @ViewChild(LoanProductDeferredIncomeRecognitionStepComponent, { static: false })
  loanProductDeferredIncomeRecognitionStep: LoanProductDeferredIncomeRecognitionStepComponent;
  @ViewChild(LoanProductTermsStepComponent, { static: true }) loanProductTermsStep: LoanProductTermsStepComponent;
  @ViewChild(LoanProductSettingsStepComponent, { static: true })
  loanProductSettingsStep: LoanProductSettingsStepComponent;
  @ViewChild(LoanProductChargesStepComponent, { static: false })
  loanProductChargesStep: LoanProductChargesStepComponent;
  @ViewChild(LoanProductAccountingStepComponent, { static: true })
  loanProductAccountingStep: LoanProductAccountingStepComponent;

  loanProductsTemplate: any;
  accountingRuleData: string[] = [];
  itemsByDefault: any[] = [];

  isAdvancedPaymentStrategy = false;
  paymentAllocation: PaymentAllocation[] = [];
  creditAllocation: PaymentAllocation[] = [];
  supportedInterestRefundTypes: StringEnumOptionData[] = [];
  supportedFeeRefundTypes: StringEnumOptionData[] = [];
  advancedPaymentAllocations: AdvancedPaymentAllocation[] = [];
  advancedCreditAllocations: AdvancedPaymentAllocation[] = [];

  deferredIncomeRecognition: DeferredIncomeRecognition | null = null;
  loanIncomeCapitalizationForm: UntypedFormGroup | null = null;

  constructor() {
    super();
    const loanProducts = this.loanProducts;

    const productType = this.route.snapshot.queryParamMap.get('productType') || 'loan';
    this.loanProductService.initialize(productType);

    this.route.data.subscribe((data: { loanProductsTemplate: any; configurations: any }) => {
      this.loanProductsTemplate = data.loanProductsTemplate;

      if (this.loanProductService.isLoanProduct) {
        const assetAccountData = this.loanProductsTemplate.accountingMappingOptions.assetAccountOptions || [];
        const liabilityAccountData = this.loanProductsTemplate.accountingMappingOptions.liabilityAccountOptions || [];
        this.loanProductsTemplate.accountingMappingOptions.assetAndLiabilityAccountOptions =
          assetAccountData.concat(liabilityAccountData);
      }

      this.itemsByDefault = loanProducts.setItemsByDefault(data.configurations);
      this.loanProductsTemplate['itemsByDefault'] = this.itemsByDefault;
      this.loanProductsTemplate = loanProducts.updateLoanProductDefaults(this.loanProductsTemplate, false);
    });
  }

  ngOnInit() {
    this.accountingRuleData = this.accounting.getAccountingRulesForLoans(this.loanProductService.isLoanProduct);
    this.buildAdvancedPaymentAllocation();
    if (this.loanProductService.isWorkingCapital) {
      this.loanProductsTemplate['creditAllocationTransactionTypes'] = [];
    }
  }

  ngAfterViewInit() {
    this.cdr.detectChanges();
  }

  get loanProductDetailsForm() {
    return this.loanProductDetailsStep.loanProductDetailsForm;
  }

  get loanProductCurrencyForm() {
    if (this.loanProductCurrencyStep != null) {
      return this.loanProductCurrencyStep.loanProductCurrencyForm;
    }
  }

  get loanProductInterestRefundForm() {
    if (this.loanProductInterestRefundStep != null) {
      return this.loanProductInterestRefundStep.loanProductInterestRefundForm;
    }
  }

  get loanProductTermsForm() {
    return this.loanProductTermsStep.loanProductTermsForm;
  }

  advancePaymentStrategy(value: string) {
    this.isAdvancedPaymentStrategy = LoanProducts.isAdvancedPaymentAllocationStrategy(value);
    if (this.isAdvancedPaymentStrategy) {
      if (this.deferredIncomeRecognition == null) {
        this.deferredIncomeRecognition = {};
      }
      if (this.loanProductsTemplate.enableIncomeCapitalization) {
        this.deferredIncomeRecognition.capitalizedIncome = {
          enableIncomeCapitalization: true,
          capitalizedIncomeCalculationType: this.loanProductsTemplate.capitalizedIncomeCalculationTypeOptions[0],
          capitalizedIncomeStrategy: this.loanProductsTemplate.capitalizedIncomeStrategyOptions[0],
          capitalizedIncomeType: this.loanProductsTemplate.capitalizedIncomeTypeOptions[0]
        };
      } else {
        this.deferredIncomeRecognition.capitalizedIncome = {
          enableIncomeCapitalization: false
        };
      }
      if (this.loanProductsTemplate.enableBuyDownFee) {
        this.deferredIncomeRecognition.buyDownFee = {
          enableBuyDownFee: true,
          buyDownFeeCalculationType: this.loanProductsTemplate.buyDownFeeCalculationTypeOptions[0],
          buyDownFeeStrategy: this.loanProductsTemplate.buyDownFeeStrategyOptions[0],
          buyDownFeeIncomeType: this.loanProductsTemplate.buyDownFeeIncomeTypeOptions[0],
          merchantBuyDownFee: true
        };
      } else {
        this.deferredIncomeRecognition.buyDownFee = {
          enableBuyDownFee: false
        };
      }
      Object.assign(this.deferredIncomeRecognition, readChargeAmortization(this.loanProductsTemplate));
    } else {
      // Only progressive loans defer income, so the accounting step must stop asking for its accounts.
      this.deferredIncomeRecognition = {};
    }
  }

  buildAdvancedPaymentAllocation(): void {
    this.advancedPaymentAllocations = this.advancedPaymentStrategy.buildAdvancedPaymentAllocationList(
      this.loanProductsTemplate,
      this.loanProductService.isLoanProduct
    );
  }

  setPaymentAllocation(paymentAllocation: PaymentAllocation[]): void {
    this.paymentAllocation = paymentAllocation;
  }

  setCreditAllocation(paymentAllocation: PaymentAllocation[]): void {
    this.creditAllocation = paymentAllocation;
  }

  setSupportedInterestRefundTypes(supportedInterestRefundTypes: StringEnumOptionData[]): void {
    this.supportedInterestRefundTypes = supportedInterestRefundTypes;
  }

  setSupportedFeeRefundTypes(supportedFeeRefundTypes: StringEnumOptionData[]): void {
    this.supportedFeeRefundTypes = supportedFeeRefundTypes;
  }

  setDeferredIncomeRecognition(deferredIncomeRecognition: DeferredIncomeRecognition): void {
    if (this.isAdvancedPaymentStrategy) {
      this.deferredIncomeRecognition = deferredIncomeRecognition;
    }
  }

  setViewChildForm(viewChildForm: UntypedFormGroup): void {
    const formValues: any = viewChildForm.getRawValue();
    this.loanIncomeCapitalizationForm = viewChildForm;
    const capitalizedIncome: CapitalizedIncome = formValues.enableIncomeCapitalization
      ? {
          enableIncomeCapitalization: true,
          capitalizedIncomeCalculationType: formValues.capitalizedIncomeCalculationType,
          capitalizedIncomeStrategy: formValues.capitalizedIncomeStrategy,
          capitalizedIncomeType: formValues.capitalizedIncomeType
        }
      : { enableIncomeCapitalization: false };
    const buyDownFee: BuyDownFee = formValues.enableBuyDownFee
      ? {
          enableBuyDownFee: true,
          buyDownFeeCalculationType: formValues.buyDownFeeCalculationType,
          buyDownFeeStrategy: formValues.buyDownFeeStrategy,
          buyDownFeeIncomeType: formValues.buyDownFeeIncomeType,
          merchantBuyDownFee: formValues.merchantBuyDownFee
        }
      : { enableBuyDownFee: false };
    this.setDeferredIncomeRecognition({
      capitalizedIncome: capitalizedIncome,
      buyDownFee: buyDownFee,
      ...readChargeAmortization(formValues)
    });
  }

  get loanProductSettingsForm() {
    return this.loanProductSettingsStep.loanProductSettingsForm;
  }

  get loanProductAccountingForm() {
    return this.loanProductAccountingStep?.loanProductAccountingForm;
  }

  get loanProductFormValid() {
    if (this.loanProductService.isLoanProduct) {
      if (this.isAdvancedPaymentStrategy) {
        return (
          this.loanProductDetailsForm.valid &&
          this.loanProductCurrencyForm.valid &&
          this.loanProductTermsForm.valid &&
          this.loanProductSettingsForm.valid &&
          this.loanIncomeCapitalizationForm != null &&
          this.loanIncomeCapitalizationForm.valid &&
          this.loanProductAccountingForm?.valid
        );
      } else {
        return (
          this.loanProductDetailsForm.valid &&
          this.loanProductCurrencyForm.valid &&
          this.loanProductTermsForm.valid &&
          this.loanProductSettingsForm.valid &&
          this.loanProductAccountingForm?.valid
        );
      }
    } else {
      return (
        this.loanProductDetailsForm.valid &&
        this.loanProductCurrencyForm.valid &&
        this.loanProductTermsForm.valid &&
        this.loanProductSettingsForm.valid &&
        this.loanProductAccountingForm?.valid
      );
    }
  }

  get loanProduct() {
    if (this.loanProductService.isLoanProduct) {
      const loanProduct = {
        ...this.loanProductDetailsStep.loanProductDetails,
        ...this.loanProductCurrencyStep.loanProductCurrency,
        ...this.loanProductTermsStep.loanProductTerms,
        ...this.loanProductSettingsStep.loanProductSettings,
        ...this.loanProductChargesStep.loanProductCharges,
        ...this.loanProductAccountingStep.loanProductAccounting
      };
      if (this.isAdvancedPaymentStrategy) {
        loanProduct['paymentAllocation'] = this.paymentAllocation;
        loanProduct['creditAllocation'] = this.creditAllocation;
        loanProduct['supportedInterestRefundTypes'] = this.supportedInterestRefundTypes;
        loanProduct['supportedFeeRefundTypes'] = this.supportedFeeRefundTypes;
        if (this.deferredIncomeRecognition.capitalizedIncome != null) {
          loanProduct['enableIncomeCapitalization'] =
            this.deferredIncomeRecognition.capitalizedIncome.enableIncomeCapitalization;
          if (this.deferredIncomeRecognition.capitalizedIncome.enableIncomeCapitalization) {
            loanProduct['capitalizedIncomeCalculationType'] =
              this.deferredIncomeRecognition.capitalizedIncome.capitalizedIncomeCalculationType;
            loanProduct['capitalizedIncomeStrategy'] =
              this.deferredIncomeRecognition.capitalizedIncome.capitalizedIncomeStrategy;
            loanProduct['capitalizedIncomeType'] =
              this.deferredIncomeRecognition.capitalizedIncome.capitalizedIncomeType;
          }
        }
        if (this.deferredIncomeRecognition.buyDownFee != null) {
          loanProduct['enableBuyDownFee'] = this.deferredIncomeRecognition.buyDownFee.enableBuyDownFee;
          if (this.deferredIncomeRecognition.buyDownFee.enableBuyDownFee) {
            loanProduct['buyDownFeeCalculationType'] =
              this.deferredIncomeRecognition.buyDownFee.buyDownFeeCalculationType;
            loanProduct['buyDownFeeStrategy'] = this.deferredIncomeRecognition.buyDownFee.buyDownFeeStrategy;
            loanProduct['buyDownFeeIncomeType'] = this.deferredIncomeRecognition.buyDownFee.buyDownFeeIncomeType;
            loanProduct['merchantBuyDownFee'] = this.deferredIncomeRecognition.buyDownFee.merchantBuyDownFee;
          }
        }
        Object.assign(loanProduct, chargeAmortizationFlagPayload(this.deferredIncomeRecognition));
      }
      return loanProduct;
    } else {
      const loanProduct = {
        ...this.loanProductDetailsStep.loanProductDetails,
        ...this.loanProductCurrencyStep.loanProductCurrency,
        ...this.loanProductTermsStep.loanProductTerms,
        ...this.loanProductSettingsStep.loanProductSettings,
        ...this.loanProductAccountingStep.loanProductAccounting
      };
      loanProduct['paymentAllocation'] = this.paymentAllocation;
      return loanProduct;
    }
  }

  submit() {
    this.loanProductService.isLoanProduct ? this.submitLoanProduct() : this.submitWCProduct();
  }

  submitLoanProduct(): void {
    const loanProduct = this.loanProducts.buildPayload(this.loanProduct, this.itemsByDefault);
    if (loanProduct['useDueForRepaymentsConfigurations'] === true) {
      loanProduct['dueDaysForRepaymentEvent'] = null;
      loanProduct['overDueDaysForRepaymentEvent'] = null;
    }
    if (this.isAdvancedPaymentStrategy) {
      loanProduct['supportedInterestRefundTypes'] = this.mapStringEnumOptionToIdList(
        loanProduct['supportedInterestRefundTypes']
      );
      loanProduct['supportedFeeRefundTypes'] = this.mapStringEnumOptionToIdList(loanProduct['supportedFeeRefundTypes']);
    } else {
      delete loanProduct['supportedInterestRefundTypes'];
      delete loanProduct['supportedFeeRefundTypes'];
      delete loanProduct['daysInYearCustomStrategy'];
    }
    delete loanProduct['useDueForRepaymentsConfigurations'];

    this.productsService
      .createLoanProduct(this.loanProductService.loanProductPath, loanProduct)
      .subscribe((response: any) => {
        if (
          this.pendingApproval.handle(response, ['/products/loan-products'], {
            queryParams: { productType: this.loanProductService.productType.value }
          })
        ) {
          return;
        }
        this.router.navigate(
          [
            '/',
            'products',
            'loan-products',
            response.resourceId
          ],
          {
            queryParams: {
              productType: this.loanProductService.productType.value
            }
          }
        );
      });
  }

  submitWCProduct(): void {
    const loanProduct = this.loanProducts.buildPayload(this.loanProduct, this.itemsByDefault);

    this.productsService
      .createLoanProduct(this.loanProductService.loanProductPath, loanProduct)
      .subscribe((response: any) => {
        if (
          this.pendingApproval.handle(response, ['/products/loan-products'], {
            queryParams: { productType: this.loanProductService.productType.value }
          })
        ) {
          return;
        }
        // WC and term products have independent id sequences, so the id alone is ambiguous: without
        // `productType` the view resolver defaults to the term loan product with the same id.
        this.router.navigate(
          [
            '/',
            'products',
            'loan-products',
            response.resourceId
          ],
          {
            queryParams: {
              productType: this.loanProductService.productType.value
            }
          }
        );
      });
  }

  mapStringEnumOptionToIdList(incomingValues: StringEnumOptionData[]): string[] {
    if (!incomingValues) {
      return [];
    }
    return incomingValues.map((v) => v.id);
  }
}
