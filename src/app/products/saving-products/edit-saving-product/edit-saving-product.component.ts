/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, ViewChild, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { ProductEditorComponent } from '../product-editor/product-editor.component';

/** Custom Components */
import { SavingProductDetailsStepComponent } from '../saving-product-stepper/saving-product-details-step/saving-product-details-step.component';
import { SavingProductCurrencyStepComponent } from '../saving-product-stepper/saving-product-currency-step/saving-product-currency-step.component';
import { SavingProductTermsStepComponent } from '../saving-product-stepper/saving-product-terms-step/saving-product-terms-step.component';
import { SavingProductSettingsStepComponent } from '../saving-product-stepper/saving-product-settings-step/saving-product-settings-step.component';
import { SavingProductChargesStepComponent } from '../saving-product-stepper/saving-product-charges-step/saving-product-charges-step.component';
import { SavingProductAccountingStepComponent } from '../saving-product-stepper/saving-product-accounting-step/saving-product-accounting-step.component';

/** Custom Services */
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { Accounting } from 'app/core/utils/accounting';
import { MatStepper, MatStepperIcon, MatStep, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { SavingProductPreviewStepComponent } from '../saving-product-stepper/saving-product-preview-step/saving-product-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

@Component({
  selector: 'mifosx-core-edit-saving-product',
  templateUrl: './edit-saving-product.component.html',
  styleUrls: ['./edit-saving-product.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepper,
    MatStepperIcon,
    FaIconComponent,
    MatStep,
    MatStepLabel,
    SavingProductDetailsStepComponent,
    SavingProductCurrencyStepComponent,
    SavingProductTermsStepComponent,
    SavingProductSettingsStepComponent,
    SavingProductChargesStepComponent,
    SavingProductAccountingStepComponent,
    SavingProductPreviewStepComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CoreEditSavingProductComponent {
  private pendingApproval = inject(PendingApprovalService);
  private route = inject(ActivatedRoute);
  private productsService = inject(ProductsService);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private accounting = inject(Accounting);

  @ViewChild(SavingProductDetailsStepComponent, { static: true })
  savingProductDetailsStep: SavingProductDetailsStepComponent;
  @ViewChild(SavingProductCurrencyStepComponent, { static: true })
  savingProductCurrencyStep: SavingProductCurrencyStepComponent;
  @ViewChild(SavingProductTermsStepComponent, { static: true }) savingProductTermsStep: SavingProductTermsStepComponent;
  @ViewChild(SavingProductSettingsStepComponent, { static: true })
  savingProductSettingsStep: SavingProductSettingsStepComponent;
  @ViewChild(SavingProductChargesStepComponent, { static: true })
  savingProductChargesStep: SavingProductChargesStepComponent;
  @ViewChild(SavingProductAccountingStepComponent, { static: true })
  savingProductAccountingStep: SavingProductAccountingStepComponent;

  savingProductAndTemplate: any;
  accountingRuleData: string[] = [];

  /**
   * @param {ActivatedRoute} route Activated Route.
   * @param {ProductsService} productsService Products Service.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service.
   */

  constructor() {
    this.route.data.subscribe((data: { savingProductAndTemplate: any }) => {
      this.savingProductAndTemplate = data.savingProductAndTemplate;
    });
    this.accountingRuleData = this.accounting.getAccountingRulesForSavings();
  }

  get coreForms() {
    return [
      this.savingProductDetailsStep?.savingProductDetailsForm,
      this.savingProductCurrencyStep?.savingProductCurrencyForm,
      this.savingProductTermsStep?.savingProductTermsForm,
      this.savingProductSettingsStep?.savingProductSettingsForm,
      this.savingProductAccountingStep?.savingProductAccountingForm
    ];
  }

  get dirty() {
    return this.coreForms.some((form) => form?.dirty) || this.savingProductChargesStep?.pristine === false;
  }

  private markSaved() {
    this.coreForms.forEach((form) => form?.markAsPristine());
    this.savingProductChargesStep.pristine = true;
  }

  get savingProductDetailsForm() {
    return this.savingProductDetailsStep.savingProductDetailsForm;
  }

  get savingProductCurrencyForm() {
    return this.savingProductCurrencyStep.savingProductCurrencyForm;
  }

  get savingProductTermsForm() {
    return this.savingProductTermsStep.savingProductTermsForm;
  }

  get savingProductSettingsForm() {
    return this.savingProductSettingsStep.savingProductSettingsForm;
  }

  get savingProductAccountingForm() {
    return this.savingProductAccountingStep.savingProductAccountingForm;
  }

  get savingProductFormValidAndNotPristine() {
    return (
      this.savingProductDetailsForm.valid &&
      this.savingProductCurrencyForm.valid &&
      this.savingProductTermsForm.valid &&
      this.savingProductSettingsForm.valid &&
      this.savingProductAccountingForm.valid &&
      (!this.savingProductDetailsForm.pristine ||
        !this.savingProductCurrencyForm.pristine ||
        !this.savingProductTermsForm.pristine ||
        !this.savingProductSettingsForm.pristine ||
        !this.savingProductChargesStep.pristine ||
        !this.savingProductAccountingForm.pristine)
    );
  }

  get savingProduct() {
    return {
      ...this.savingProductDetailsStep.savingProductDetails,
      ...this.savingProductCurrencyStep.savingProductCurrency,
      ...this.savingProductTermsStep.savingProductTerms,
      ...this.savingProductSettingsStep.savingProductSettings,
      ...this.savingProductChargesStep.savingProductCharges,
      ...this.savingProductAccountingStep.savingProductAccounting
    };
  }

  submit() {
    // TODO: Update once language and date settings are setup
    const savingProduct = {
      ...this.savingProduct,
      charges: this.savingProduct.charges.map((charge: any) => ({ id: charge.id })),
      locale: this.settingsService.language.code // locale required for nominalAnnualInterestRate
    };
    // Fineract keeps the old rules when the lists are not sent, so send them empty to remove the rules.
    if (!savingProduct.advancedAccountingRules) {
      savingProduct.paymentChannelToFundSourceMappings = [];
      savingProduct.feeToIncomeAccountMappings = [];
      savingProduct.penaltyToIncomeAccountMappings = [];
    }
    delete savingProduct.advancedAccountingRules;
    this.productsService
      .updateSavingProduct(this.savingProductAndTemplate.id, savingProduct)
      .subscribe((response: any) => {
        this.markSaved();
        if (this.pendingApproval.handle(response, ['../'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(
          [
            '../../',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      });
  }
}

/** Route host keeps original core stepper view queries intact behind an explicit independent flow. */
@Component({
  selector: 'mifosx-edit-saving-product',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    ProductEditorComponent,
    CoreEditSavingProductComponent
  ],
  template: `
    @for (product of [template]; track product.id) {
      @if (coreEditor) {
        <p>{{ 'SavingsEditor.CoreEditNotice' | translate }}</p>
        <a mat-button [routerLink]="[]" [queryParams]="{ core: null }">{{
          'SavingsEditor.ReturnUnified' | translate
        }}</a>
        <mifosx-core-edit-saving-product></mifosx-core-edit-saving-product>
      } @else {
        <mifosx-product-editor [template]="product"></mifosx-product-editor>
      }
    }
  `
})
export class EditSavingProductComponent {
  private route = inject(ActivatedRoute);
  private query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private data = toSignal(this.route.data, { initialValue: this.route.snapshot.data });
  @ViewChild(ProductEditorComponent) editor?: ProductEditorComponent;
  @ViewChild(CoreEditSavingProductComponent) core?: CoreEditSavingProductComponent;
  get coreEditor() {
    return this.query().get('core') === '1';
  }
  get template() {
    return this.data()['savingProductAndTemplate'];
  }
}
