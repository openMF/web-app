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
  DestroyRef,
  QueryList,
  ViewChild,
  ViewChildren,
  effect,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

/** Custom Services */
import { LoansService } from '../loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from 'app/clients/clients.service';

/** Step Components */
import { LoansAccountDetailsStepComponent } from '../loans-account-stepper/loans-account-details-step/loans-account-details-step.component';
import { LoansAccountTermsStepComponent } from '../loans-account-stepper/loans-account-terms-step/loans-account-terms-step.component';
import { LoansAccountChargesStepComponent } from '../loans-account-stepper/loans-account-charges-step/loans-account-charges-step.component';
import { LoansAccountDatatableStepComponent } from '../loans-account-stepper/loans-account-datatable-step/loans-account-datatable-step.component';
import { MatStepper, MatStepperIcon, MatStep, MatStepContent, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { LoansAccountScheduleStepComponent } from '../loans-account-stepper/loans-account-schedule-step/loans-account-schedule-step.component';
import { LoansAccountPreviewStepComponent } from '../loans-account-stepper/loans-account-preview-step/loans-account-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProductBasicDetails } from '../models/loan-product.model';
import { LoanProductBaseComponent } from 'app/products/loan-products/common/loan-product-base.component';
import { Dates } from 'app/core/utils/dates';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { CreditOriginationState } from '../credit-origination/credit-origination.state';
import { CreditOriginationStepComponent } from '../credit-origination/credit-origination-step.component';
import { CreditPaymentCalendarComponent } from '../credit-origination/credit-payment-calendar.component';
import { CreditQuotationSummaryComponent } from '../credit-origination/credit-quotation-summary.component';
import { HasUnsavedChanges, invalidFields, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';

/**
 * Create loans account
 */
@Component({
  selector: 'mifosx-create-loans-account',
  templateUrl: './create-loans-account.component.html',
  styleUrls: ['./create-loans-account.component.scss'],
  providers: [CreditOriginationState],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepper,
    MatStepperIcon,
    FaIconComponent,
    MatStep,
    MatStepLabel,
    MatStepContent,
    LoansAccountDetailsStepComponent,
    LoansAccountTermsStepComponent,
    LoansAccountChargesStepComponent,
    LoansAccountScheduleStepComponent,
    LoansAccountDatatableStepComponent,
    LoansAccountPreviewStepComponent,
    CreditOriginationStepComponent,
    CreditPaymentCalendarComponent,
    CreditQuotationSummaryComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateLoansAccountComponent extends LoanProductBaseComponent implements AfterViewInit, HasUnsavedChanges {
  private pendingApproval = inject(PendingApprovalService);
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private clientService = inject(ClientsService);
  private cdr = inject(ChangeDetectorRef);
  private dateUtils = inject(Dates);
  readonly credit = inject(CreditOriginationState);
  @ViewChild(MatStepper) private stepper?: MatStepper;

  /** Imports all the step component */
  @ViewChild(LoansAccountDetailsStepComponent, { static: false })
  loansAccountDetailsStep: LoansAccountDetailsStepComponent;
  @ViewChild(LoansAccountTermsStepComponent, { static: false }) loansAccountTermsStep: LoansAccountTermsStepComponent;
  @ViewChild(LoansAccountChargesStepComponent, { static: false })
  loansAccountChargesStep: LoansAccountChargesStepComponent;
  /** Get handle on dtloan tags in the template */
  @ViewChildren('dtloan') loanDatatables: QueryList<LoansAccountDatatableStepComponent>;

  /** Loans Account Template */
  loansAccountTemplate: any;
  /** Loans Account Product Template */
  loansAccountProductTemplate: any | null = null;
  /** Collateral Options */
  collateralOptions: any;
  /** Multi Disburse Loan */
  multiDisburseLoan: any;
  /** Principal Amount */
  principal: any;
  datatables: any = [];
  /** Currency Code */
  currencyCode: string;

  clientId: number | null = null;
  productId: number | null = null;
  productDetails: any;

  loanProductsBasicDetails: LoanProductBasicDetails[] | null = null;
  productType: string | null = null;
  /** True while the create request is in flight. */
  isSubmitting = false;
  /** What is being sent for the loan account. */
  private submittedLoanState?: string;
  /** What was sent for the loan account once it has been created. */
  private createdLoanState?: string;
  /** Idempotency key reused if the same submission is retried. */
  submitIdempotencyKey?: string;

  /**
   * Sets loans account create form.
   * @param {route} ActivatedRoute Activated Route.
   * @param {router} Router Router.
   * @param {loansService} LoansService Loans Service
   * @param {SettingsService} settingsService Settings Service
   * @param {ClientsService} clientService Client Service
   */
  constructor() {
    super();
    warnBeforeUnload(this);
    this.loanProductsBasicDetails = [];
    effect(() => {
      const mode = this.credit.mode();
      if (mode === 'checking' || mode === 'blocked') this.returnToDetails();
    });
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { loansAccountTemplate: any; loanProductsBasicDetails: LoanProductBasicDetails[] }) => {
        if (this.loansAccountTemplate && this.customerKey !== this.templateCustomerKey(data.loansAccountTemplate)) {
          this.returnToDetails();
          this.credit.select(null, null);
          this.productId = null;
          this.loansAccountProductTemplate = null;
          this.collateralOptions = null;
          // The new borrower's application has sent nothing yet, even if the previous one was created.
          this.isSubmitting = false;
          this.submittedLoanState = undefined;
          this.createdLoanState = undefined;
          this.submitIdempotencyKey = undefined;
        }
        this.loanProductsBasicDetails = data.loanProductsBasicDetails;
        this.loansAccountTemplate = data.loansAccountTemplate;
        // A query-only change of member reuses this view, so it has to be checked again for the new borrower.
        this.cdr.markForCheck();
      });
  }

  get customerKey() {
    return this.templateCustomerKey(this.loansAccountTemplate);
  }

  private templateCustomerKey(template: { clientId?: number; group?: { id: number } } | null | undefined) {
    // A JLG loan is for a client in a group, so the borrower is the pair and either one changing starts over.
    if (template?.clientId) {
      return template.group?.id
        ? `client-${template.clientId}-group-${template.group.id}`
        : `client-${template.clientId}`;
    }
    return `group-${template?.group?.id}`;
  }

  selectOriginationProduct(product: LoanProductBasicDetails) {
    this.returnToDetails();
    const clientId = this.loansAccountTemplate?.clientId ?? null;
    // Quotations require a client and create individual loans, so group and JLG loans use the native application.
    const inGroup = !!this.loansAccountTemplate?.group?.id;
    this.credit.select(inGroup ? null : product, clientId);
  }

  originationStepChanged(index: number) {
    if (this.credit.mode() !== 'credit') return;
    if (index === 1 && !this.credit.schedule()) this.credit.recalculate('conditions');
    if (index === 2 && !this.credit.cost()) this.credit.recalculate('charges');
    if (index === 4) this.credit.openSummary();
  }

  private returnToDetails() {
    if (this.stepper && this.stepper.selectedIndex !== 0) this.stepper.selectedIndex = 0;
  }

  ngAfterViewInit() {
    this.cdr.detectChanges();
  }

  /**
   * Sets loans account product template and collateral template
   * @param {any} $event API response
   */
  setTemplate($event: any): void {
    const templateData: any = $event;
    this.loansAccountProductTemplate = templateData;
    if (templateData.loanData) {
      this.loansAccountProductTemplate = templateData.loanData;
      this.loansAccountProductTemplate.options = {
        breachOptions: templateData.breachOptions,
        nearBreachOptions: templateData.nearBreachOptions,
        delinquencyBucketOptions: templateData.delinquencyBucketOptions,
        fundOptions: templateData.fundOptions,
        periodFrequencyTypeOptions: templateData.periodFrequencyTypeOptions,
        delinquencyStartTypeOptions: templateData.delinquencyStartTypeOptions,
        breachStartTypeOptions: templateData.breachStartTypeOptions
      };
    }
    this.currencyCode = this.loansAccountProductTemplate.currency.code;
    this.productId = this.loansAccountProductTemplate.product.id;
    this.productDetails = this.loansAccountProductTemplate.product;

    if (this.loanProductService.isLoanProduct) {
      const clientId = this.loansAccountTemplate.clientId;
      if (clientId && this.loansAccountTemplate.group?.id) {
        // A JLG loan takes no collateral: Fineract reads it only for individual loans.
        this.collateralOptions = null;
      } else if (!!clientId) {
        this.clientService.getCollateralTemplate(clientId).subscribe((response: any) => {
          if (this.productId === templateData.product.id && this.loansAccountTemplate.clientId === clientId) {
            this.collateralOptions = response;
          }
        });
      } else {
        // Fineract API doesn't have "Group Collateral Management" endpoint; from the obsolete
        // community app it appears getCollateralTemplate(clientId) is called as well, but it's not clear how
        // the clientId is selected from the clientIds that belong to the group.
        console.error('No collateral data requested from Fineract, collateral might misbehave');
      }
      this.multiDisburseLoan = this.loansAccountProductTemplate.multiDisburseLoan;
      this.setDatatables();
    }
    this.cdr.detectChanges();
  }

  setProductType($event: any): void {
    this.productType = $event;
    this.loanProductService.initialize(this.productType);
    this.loansAccountProductTemplate = null;
    this.collateralOptions = null;
    this.productId = null;
    this.cdr.detectChanges();
  }

  setDatatables(): void {
    this.datatables = [];

    if (this.loansAccountProductTemplate.datatables) {
      this.loansAccountProductTemplate.datatables.forEach((datatable: any) => {
        this.datatables.push(datatable);
      });
    }
  }

  /** Get Loans Account Details Form Data */
  get loansAccountDetailsForm() {
    return this.loansAccountDetailsStep?.loansAccountDetailsForm;
  }

  /** Get Loans Account Terms Form Data */
  get loansAccountTermsForm() {
    return this.loansAccountTermsStep?.loansAccountTermsForm;
  }

  /** Checks wheter all the forms in different steps are valid or not */
  get loansAccountFormValid() {
    return this.loansAccountDetailsForm?.valid && this.loansAccountTermsForm?.valid;
  }

  get loansSavingsAccountLinked() {
    if (this.loanProductService.isLoanProduct) {
      return this.loansAccountDetailsStep?.loansAccountDetailsForm.get('linkAccountId').value;
    }
    return null;
  }

  /** Gets principal Amount */
  get loanPrincipal() {
    return this.loansAccountTermsStep?.loansAccountTermsForm.value.principal;
  }

  /** Retrieves Data of all forms except Currency to submit the data */
  get loansAccount() {
    if (this.loanProductService.isLoanProduct) {
      return {
        ...this.loansAccountDetailsStep.loansAccountDetails,
        ...this.loansAccountTermsStep?.loansAccountTerms,
        ...this.loansAccountChargesStep?.loansAccountCharges,
        ...this.loansAccountTermsStep?.loanCollateral,
        ...this.loansAccountTermsStep?.disbursementData
      };
    } else if (this.loanProductService.isWorkingCapital) {
      return {
        ...this.loansAccountDetailsStep.loansAccountDetails,
        ...this.loansAccountTermsStep?.loansAccountTerms
      };
    }
    console.warn('Unexpected product type in loansAccount getter');
    return {};
  }

  /** True while the create request has been sent and its answer has not arrived. */
  isSubmissionPending(): boolean {
    return this.isSubmitting && this.createdLoanState === undefined;
  }

  /**
   * True when the user has entered anything in the application that has not been submitted.
   * Values the page fills in itself (product defaults, the business date) do not count.
   */
  hasUnsavedChanges(): boolean {
    // An edit charge dialog applies its value only when confirmed, so an open draft is not in the state yet.
    const chargeDraft = !!this.loansAccountChargesStep?.hasChargeDraft();
    // While submitting, or once created, only edits made after submitting are unsaved.
    const sentState = this.createdLoanState ?? (this.isSubmitting ? this.submittedLoanState : undefined);
    if (sentState !== undefined) {
      return chargeDraft || this.loanState() !== sentState;
    }
    if (this.isSubmitting) {
      return false;
    }
    return !!(
      chargeDraft ||
      this.loansAccountDetailsForm?.dirty ||
      (this.credit.mode() !== 'native' &&
        (this.credit.financingForm.dirty ||
          this.credit.termsForm.dirty ||
          this.credit.fees.dirty ||
          this.credit.assessmentForm.dirty)) ||
      this.loansAccountTermsForm?.dirty ||
      this.loansAccountTermsStep?.pristine === false ||
      this.loansAccountChargesStep?.pristine === false ||
      this.loanDatatables?.some((datatable) => datatable.datatableForm?.dirty)
    );
  }

  /** Everything the page sends for the loan account, to compare before and after creating it. */
  private loanState(): string {
    return JSON.stringify({
      loansAccount: this.loansAccount,
      datatables: this.loanDatatables?.map((datatable) => datatable.payload) ?? [],
      // Text that does not parse, such as in a date field, only shows as an invalid field.
      invalidFields: [
        invalidFields(this.loansAccountDetailsForm),
        invalidFields(this.loansAccountTermsForm),
        ...(this.loanDatatables?.map((datatable) => invalidFields(datatable.datatableForm)) ?? [])
      ]
    });
  }

  submit(): void {
    if (this.credit.mode() !== 'native') return;
    if (this.loanProductService.isLoanProduct) {
      if (this.startSubmit()) {
        this.submitLoanProduct();
      }
    } else if (this.loanProductService.isWorkingCapital) {
      if (this.startSubmit()) {
        this.submitWorkingCapitalProduct();
      }
    }
  }

  /**
   * Marks the submission as in flight and creates its idempotency key.
   * @returns false if a submission is already in flight.
   */
  private startSubmit(): boolean {
    // A navigation under way may hand the form to another member, so the request waits until it is settled.
    if (this.isSubmitting || this.router.currentNavigation()) {
      return false;
    }
    if (!this.submitIdempotencyKey) {
      this.submitIdempotencyKey =
        globalThis.crypto?.randomUUID?.() ?? `create-loan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();
    this.submittedLoanState = this.loanState();
    return true;
  }

  /** Allows submitting again after the request failed. */
  private submitFailed(): void {
    // Fineract replays the stored response for a reused key, so a corrected form needs a new key.
    this.submitIdempotencyKey = undefined;
    this.isSubmitting = false;
    this.cdr.markForCheck();
  }

  submitLoanProduct() {
    if (this.credit.mode() !== 'native') return;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const payload = this.loansService.buildLoanRequestPayload(
      this.loansAccount,
      this.loansAccountTemplate,
      this.loansAccountProductTemplate.calendarOptions,
      locale,
      dateFormat
    );

    if (this.loansAccountProductTemplate.datatables && this.loansAccountProductTemplate.datatables.length > 0) {
      const datatables: any[] = [];
      this.loanDatatables.forEach((loanDatatable: LoansAccountDatatableStepComponent) => {
        datatables.push(loanDatatable.payload);
      });
      payload['datatables'] = datatables;
    }

    this.loansService
      .createLoansAccount(this.loanProductService.loanAccountPath, payload, this.submitIdempotencyKey)
      .subscribe({
        next: (response: any) => {
          this.submitIdempotencyKey = undefined;
          this.createdLoanState = this.submittedLoanState;
          if (this.pendingApproval.handle(response, ['../../'], { relativeTo: this.route })) {
            return;
          }
          this.router.navigate(
            [
              '../',
              response.resourceId,
              'general'
            ],
            {
              queryParams: {
                productType: this.loanProductService.productType.value
              },
              relativeTo: this.route
            }
          );
        },
        error: () => this.submitFailed()
      });
  }

  submitWorkingCapitalProduct() {
    if (this.credit.mode() !== 'native') return;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const payload = {
      ...this.loansAccount,
      clientId: this.loansAccountProductTemplate.client.id,
      submittedOnDate: this.dateUtils.formatDate(this.loansAccount.submittedOnDate, dateFormat),
      expectedDisbursementDate: this.dateUtils.formatDate(this.loansAccount.expectedDisbursementDate, dateFormat),
      locale,
      dateFormat
    };

    if (this.productDetails.allowAttributeOverrides) {
      if (
        !Object.hasOwn(this.productDetails.allowAttributeOverrides, 'periodPaymentFrequency') ||
        this.productDetails.allowAttributeOverrides.periodPaymentFrequency === false
      ) {
        delete payload['repaymentEvery'];
      }
      if (
        !Object.hasOwn(this.productDetails.allowAttributeOverrides, 'periodPaymentFrequencyType') ||
        this.productDetails.allowAttributeOverrides.periodPaymentFrequencyType === false
      ) {
        delete payload['repaymentFrequencyType'];
      }
      if (
        !Object.hasOwn(this.productDetails.allowAttributeOverrides, 'discountDefault') ||
        this.productDetails.allowAttributeOverrides.discountDefault === false
      ) {
        delete payload['discount'];
      }
      if (
        !Object.hasOwn(this.productDetails.allowAttributeOverrides, 'breach') ||
        this.productDetails.allowAttributeOverrides.breach === false
      ) {
        // Locked values from getRawValue() must be absent — BE rejects presence even as null.
        delete payload['breachId'];
        delete payload['nearBreachId'];
        delete payload['breachGraceDays'];
        delete payload['breachStartType'];
      }
      if (
        !Object.hasOwn(this.productDetails.allowAttributeOverrides, 'delinquencyBucketClassification') ||
        this.productDetails.allowAttributeOverrides.delinquencyBucketClassification === false
      ) {
        delete payload['delinquencyBucketId'];
        delete payload['delinquencyGraceDays'];
        delete payload['delinquencyStartType'];
      }
    }

    this.loansService
      .createLoansAccount(this.loanProductService.loanAccountPath, payload, this.submitIdempotencyKey)
      .subscribe({
        next: (response: any) => {
          this.submitIdempotencyKey = undefined;
          this.createdLoanState = this.submittedLoanState;
          if (this.pendingApproval.handle(response, ['../../'], { relativeTo: this.route })) {
            return;
          }
          this.router.navigate(
            [
              '../',
              response.resourceId,
              'general'
            ],
            {
              queryParams: {
                productType: this.loanProductService.productType.value
              },
              relativeTo: this.route
            }
          );
        },
        error: () => this.submitFailed()
      });
  }
}
