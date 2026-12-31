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

/** Custom Services */
import { ProductsService } from 'app/products/products.service';
import { GlobalConfiguration } from 'app/system/configurations/global-configurations-tab/configuration.model';
import { LoanProducts } from '../loan-products';
import {
  AdvancedCreditAllocation,
  AdvancedPaymentAllocation,
  AdvancedPaymentStrategy,
  DeferredIncomeRecognition,
  CreditAllocation,
  PaymentAllocation,
  CapitalizedIncome,
  BuyDownFee
} from '../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';
import { Accounting } from 'app/core/utils/accounting';
import { LoanProductInterestRefundStepComponent } from '../loan-product-stepper/loan-product-interest-refund-step/loan-product-interest-refund-step.component';
import { StringEnumOptionData } from '../../../shared/models/option-data.model';
import { LoanProductDeferredIncomeRecognitionStepComponent } from '../loan-product-stepper/loan-product-capitalized-income-step/loan-product-deferred-income-recognition-step.component';
import { UntypedFormGroup } from '@angular/forms';
import { MatStepper, MatStepperIcon, MatStep, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { StepperButtonsComponent } from '../../../shared/steppers/stepper-buttons/stepper-buttons.component';
import { LoanProductPaymentStrategyStepComponent } from '../loan-product-stepper/loan-product-payment-strategy-step/loan-product-payment-strategy-step.component';
import { LoanProductPreviewStepComponent } from '../loan-product-stepper/loan-product-preview-step/loan-product-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { chargeAmortizationFlagPayload, readChargeAmortization } from '../models/charge-amortization-flag';
import { LoanProductBaseComponent } from '../common/loan-product-base.component';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

@Component({
  selector: 'mifosx-edit-loan-product',
  templateUrl: './edit-loan-product.component.html',
  styleUrls: ['./edit-loan-product.component.scss'],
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
    StepperButtonsComponent,
    LoanProductPaymentStrategyStepComponent,
    LoanProductTermsStepComponent,
    LoanProductChargesStepComponent,
    LoanProductDeferredIncomeRecognitionStepComponent,
    LoanProductAccountingStepComponent,
    LoanProductPreviewStepComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditLoanProductComponent extends LoanProductBaseComponent implements OnInit, AfterViewInit {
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
  loanProductCapitalizedIncomeStep: LoanProductDeferredIncomeRecognitionStepComponent;
  @ViewChild(LoanProductTermsStepComponent, { static: true }) loanProductTermsStep: LoanProductTermsStepComponent;
  @ViewChild(LoanProductSettingsStepComponent, { static: true })
  loanProductSettingsStep: LoanProductSettingsStepComponent;
  @ViewChild(LoanProductChargesStepComponent, { static: false })
  loanProductChargesStep: LoanProductChargesStepComponent;
  @ViewChild(LoanProductAccountingStepComponent, { static: true })
  loanProductAccountingStep: LoanProductAccountingStepComponent;

  loanProductAndTemplate: any;
  /** True when the route copies an existing product into a new one instead of updating it. */
  isCloneMode = false;
  accountingRuleData: string[] = [];
  itemsByDefault: GlobalConfiguration[] = [];

  isAdvancedPaymentStrategy = false;
  wasPaymentAllocationChanged = false;
  paymentAllocation: PaymentAllocation[] = [];
  creditAllocation: CreditAllocation[] = [];
  advancedPaymentAllocations: AdvancedPaymentAllocation[] = [];
  advancedCreditAllocations: AdvancedCreditAllocation[] = [];
  supportedInterestRefundTypes: StringEnumOptionData[] = [];
  supportedFeeRefundTypes: StringEnumOptionData[] = [];

  deferredIncomeRecognition: DeferredIncomeRecognition | null = null;
  loanIncomeCapitalizationForm: UntypedFormGroup | null = null;

  constructor() {
    super();
    const loanProducts = this.loanProducts;

    const productType = this.route.snapshot.queryParamMap.get('productType') || 'loan';
    this.loanProductService.initialize(productType);

    this.route.data.subscribe((data: { loanProductAndTemplate: any; configurations: any; mode?: string }) => {
      this.isCloneMode = data.mode === 'clone';
      // A clone starts with the unique fields blank so the user must provide new ones.
      this.loanProductAndTemplate = this.isCloneMode
        ? { ...data.loanProductAndTemplate, name: '', shortName: '', externalId: '' }
        : data.loanProductAndTemplate;
      if (this.loanProductService.isLoanProduct) {
        const assetAccountData = this.loanProductAndTemplate.accountingMappingOptions.assetAccountOptions || [];
        const liabilityAccountData = this.loanProductAndTemplate.accountingMappingOptions.liabilityAccountOptions || [];
        this.loanProductAndTemplate.accountingMappingOptions.assetAndLiabilityAccountOptions =
          assetAccountData.concat(liabilityAccountData);
      }

      this.itemsByDefault = loanProducts.setItemsByDefault(data.configurations);
      this.loanProductAndTemplate['itemsByDefault'] = this.itemsByDefault;
    });
  }

  ngOnInit() {
    this.accountingRuleData = this.accounting.getAccountingRulesForLoans(this.loanProductService.isLoanProduct);
    this.buildAdvancedPaymentAllocation();
    if (this.loanProductService.isLoanProduct) {
      this.advancePaymentStrategy(this.loanProductAndTemplate.transactionProcessingStrategyCode);
      if (this.deferredIncomeRecognition == null) {
        this.deferredIncomeRecognition = {};
      }
      Object.assign(this.deferredIncomeRecognition, readChargeAmortization(this.loanProductAndTemplate));
      if (this.isAdvancedPaymentStrategy) {
        this.paymentAllocation = this.loanProductAndTemplate.paymentAllocation;
        this.creditAllocation = this.loanProductAndTemplate.creditAllocation;
        this.supportedInterestRefundTypes = this.loanProductAndTemplate.supportedInterestRefundTypes;
        this.supportedFeeRefundTypes = this.loanProductAndTemplate.supportedFeeRefundTypes ?? [];
        if (this.loanProductAndTemplate.enableIncomeCapitalization) {
          this.deferredIncomeRecognition.capitalizedIncome = {
            enableIncomeCapitalization: true,
            capitalizedIncomeCalculationType: this.loanProductAndTemplate.capitalizedIncomeCalculationType.id,
            capitalizedIncomeStrategy: this.loanProductAndTemplate.capitalizedIncomeStrategy.id,
            capitalizedIncomeType: this.loanProductAndTemplate.capitalizedIncomeType.id
          };
        } else {
          this.deferredIncomeRecognition.capitalizedIncome = {
            enableIncomeCapitalization: false
          };
        }
        if (this.loanProductAndTemplate.enableBuyDownFee) {
          this.deferredIncomeRecognition.buyDownFee = {
            enableBuyDownFee: true,
            buyDownFeeCalculationType: this.loanProductAndTemplate.buyDownFeeCalculationType.id,
            buyDownFeeStrategy: this.loanProductAndTemplate.buyDownFeeStrategy.id,
            buyDownFeeIncomeType: this.loanProductAndTemplate.buyDownFeeIncomeType.id,
            merchantBuyDownFee: this.loanProductAndTemplate.merchantBuyDownFee
          };
        } else {
          this.deferredIncomeRecognition.buyDownFee = {
            enableBuyDownFee: false
          };
        }
      }
    }
  }

  ngAfterViewInit() {
    this.cdr.detectChanges();
  }

  get loanProductDetailsForm() {
    return this.loanProductDetailsStep.loanProductDetailsForm;
  }

  get loanProductCurrencyForm() {
    return this.loanProductCurrencyStep.loanProductCurrencyForm;
  }

  get loanProductTermsForm() {
    return this.loanProductTermsStep.loanProductTermsForm;
  }

  get loanProductSettingsForm() {
    return this.loanProductSettingsStep.loanProductSettingsForm;
  }

  get loanProductInterestRefundForm() {
    if (this.loanProductInterestRefundStep != null) {
      return this.loanProductInterestRefundStep.loanProductInterestRefundForm;
    }
  }

  setViewChildForm(viewChildForm: UntypedFormGroup): void {
    this.loanIncomeCapitalizationForm = viewChildForm;
    const formValues: any = this.loanIncomeCapitalizationForm.getRawValue();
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

  advancePaymentStrategy(value: string): void {
    this.isAdvancedPaymentStrategy = LoanProducts.isAdvancedPaymentAllocationStrategy(value);
  }

  buildAdvancedPaymentAllocation(): void {
    this.advancedPaymentAllocations = this.advancedPaymentStrategy.buildAdvancedPaymentAllocationList(
      this.loanProductAndTemplate,
      this.loanProductService.isLoanProduct
    );
    if (this.loanProductService.isLoanProduct) {
      this.advancedCreditAllocations = this.advancedPaymentStrategy.buildAdvancedCreditAllocationList(
        this.loanProductAndTemplate
      );
    }
  }

  setPaymentAllocation(paymentAllocation: PaymentAllocation[]): void {
    this.paymentAllocation = paymentAllocation;
    this.wasPaymentAllocationChanged = true;
  }

  setCreditAllocation(creditAllocation: CreditAllocation[]): void {
    this.creditAllocation = creditAllocation;
    this.wasPaymentAllocationChanged = true;
  }

  setSupportedInterestRefundTypes(supportedInterestRefundTypes: StringEnumOptionData[]): void {
    this.supportedInterestRefundTypes = supportedInterestRefundTypes;
  }

  setSupportedFeeRefundTypes(supportedFeeRefundTypes: StringEnumOptionData[]): void {
    this.supportedFeeRefundTypes = supportedFeeRefundTypes;
  }

  paymentAllocationChanged(value: boolean): void {
    this.wasPaymentAllocationChanged = value;
  }

  setDeferredIncomeRecognition(deferredIncomeRecognition: DeferredIncomeRecognition): void {
    if (this.isAdvancedPaymentStrategy) {
      this.deferredIncomeRecognition = deferredIncomeRecognition;
    }
  }

  /** Only progressive loans defer income, so other products must not be asked for its accounts. */
  get accountingDeferredIncomeRecognition(): DeferredIncomeRecognition | null {
    return this.isAdvancedPaymentStrategy ? this.deferredIncomeRecognition : null;
  }

  get loanProductAccountingForm() {
    return this.loanProductAccountingStep?.loanProductAccountingForm;
  }

  get loanProductFormValid(): boolean {
    if (this.loanProductService.isLoanProduct) {
      if (this.isAdvancedPaymentStrategy) {
        return (
          this.loanProductDetailsForm.valid &&
          this.loanProductCurrencyForm.valid &&
          this.loanProductTermsForm.valid &&
          this.loanProductSettingsForm.valid &&
          this.loanProductAccountingForm?.valid &&
          this.loanIncomeCapitalizationForm != null &&
          this.loanIncomeCapitalizationForm.valid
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

  get loanProductFormDirty(): boolean {
    if (this.loanProductService.isLoanProduct) {
      if (this.isAdvancedPaymentStrategy) {
        return (
          !this.loanProductDetailsForm.pristine ||
          !this.loanProductCurrencyForm.pristine ||
          !this.loanProductTermsForm.pristine ||
          !this.loanProductSettingsForm.pristine ||
          !(this.loanProductInterestRefundForm?.pristine ?? true) ||
          !(this.loanProductChargesStep?.pristine ?? true) ||
          !(this.loanProductAccountingForm?.pristine ?? true) ||
          !(this.loanIncomeCapitalizationForm?.pristine ?? true) ||
          this.wasPaymentAllocationChanged
        );
      } else {
        return (
          !this.loanProductDetailsForm.pristine ||
          !this.loanProductCurrencyForm.pristine ||
          !this.loanProductTermsForm.pristine ||
          !this.loanProductSettingsForm.pristine ||
          !(this.loanProductChargesStep?.pristine ?? true) ||
          !(this.loanProductAccountingForm?.pristine ?? true) ||
          this.wasPaymentAllocationChanged
        );
      }
    } else {
      return (
        !this.loanProductDetailsForm.pristine ||
        !this.loanProductCurrencyForm.pristine ||
        !this.loanProductTermsForm.pristine ||
        !this.loanProductSettingsForm.pristine ||
        !(this.loanProductAccountingForm?.pristine ?? true) ||
        this.wasPaymentAllocationChanged
      );
    }
  }

  get loanProductFormValidAndNotPristine(): boolean {
    return this.loanProductFormValid && this.loanProductFormDirty;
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

      // Default empty array
      loanProduct['paymentAllocation'] = [];
      loanProduct['creditAllocation'] = [];
      loanProduct['supportedInterestRefundTypes'] = [];
      loanProduct['supportedFeeRefundTypes'] = [];
      if (this.isAdvancedPaymentStrategy) {
        loanProduct['paymentAllocation'] = this.paymentAllocation;
        loanProduct['creditAllocation'] = this.creditAllocation;
        loanProduct['supportedInterestRefundTypes'] = this.supportedInterestRefundTypes;
        loanProduct['supportedFeeRefundTypes'] = this.supportedFeeRefundTypes;
        if (this.deferredIncomeRecognition != null) {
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
      } else if (this.loanProductAndTemplate.enableChargeAmortization) {
        // The product stopped being progressive, and Fineract amortizes charges of progressive loans only.
        loanProduct['enableChargeAmortization'] = false;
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
    const loanProduct = this.loanProducts.buildPayload(this.loanProduct, this.itemsByDefault);

    if (this.loanProductService.isLoanProduct) {
      if (loanProduct['useDueForRepaymentsConfigurations']) {
        loanProduct['dueDaysForRepaymentEvent'] = null;
        loanProduct['overDueDaysForRepaymentEvent'] = null;
      }
      if (this.isAdvancedPaymentStrategy) {
        loanProduct['supportedInterestRefundTypes'] = this.mapStringEnumOptionToIdList(
          loanProduct['supportedInterestRefundTypes']
        );
        loanProduct['supportedFeeRefundTypes'] = this.mapStringEnumOptionToIdList(
          loanProduct['supportedFeeRefundTypes']
        );
      } else {
        delete loanProduct['supportedInterestRefundTypes'];
        delete loanProduct['supportedFeeRefundTypes'];
        delete loanProduct['daysInYearCustomStrategy'];
      }
      delete loanProduct['useDueForRepaymentsConfigurations'];
      if (!this.isCloneMode && !this.loanRatesChanged(loanProduct['rates'])) {
        // Left out, so saving another change does not undo rates someone else has set in the meantime.
        delete loanProduct['rates'];
      }
    }

    const request$ = this.isCloneMode
      ? this.productsService.createLoanProduct(this.loanProductService.loanProductPath, loanProduct)
      : this.productsService.updateLoanProduct(
          this.loanProductService.loanProductPath,
          this.loanProductAndTemplate.id,
          loanProduct
        );

    request$.subscribe((response: any) => {
      if (
        // A queued clone does not exist yet, so it returns to the list rather than the source product.
        this.pendingApproval.handle(response, this.isCloneMode ? ['../../'] : ['../'], {
          queryParams: { productType: this.loanProductService.productType.value },
          relativeTo: this.route
        })
      ) {
        return;
      }
      this.router.navigate(
        [
          '../../',
          response.resourceId
        ],
        {
          queryParams: {
            productType: this.loanProductService.productType.value
          },
          relativeTo: this.route
        }
      );
    });
  }

  /** Whether the chosen loan rates are not the ones the product was loaded with. */
  private loanRatesChanged(rates: { id: number }[] = []): boolean {
    const ids = (list: { id: number }[]) => list.map(({ id }) => id).sort((a, b) => a - b);
    return ids(rates).join() !== ids(this.loanProductAndTemplate.rates ?? []).join();
  }

  mapStringEnumOptionToIdList(incomingValues: StringEnumOptionData[]): string[] {
    return incomingValues.map((v) => v.id);
  }
}
