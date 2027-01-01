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
  Component,
  DestroyRef,
  QueryList,
  ViewChild,
  ViewChildren,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { I18nService } from 'app/core/i18n/i18n.service';
import { AlertService } from 'app/core/alert/alert.service';
import { ActivatedRoute, Router } from '@angular/router';

/** Custom Services */
import { LoansService } from '../../loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { ClientsService } from 'app/clients/clients.service';

/** Step Components */
import { LoansAccountDetailsStepComponent } from '../../loans-account-stepper/loans-account-details-step/loans-account-details-step.component';
import { LoansActiveClientMembersComponent } from '../../loans-account-stepper/loans-active-client-members/loans-active-client-members.component';
import { LoansAccountTermsStepComponent } from '../../loans-account-stepper/loans-account-terms-step/loans-account-terms-step.component';
import { LoansAccountChargesStepComponent } from '../../loans-account-stepper/loans-account-charges-step/loans-account-charges-step.component';
import { LoansAccountDatatableStepComponent } from '../../loans-account-stepper/loans-account-datatable-step/loans-account-datatable-step.component';
import { MatStepper, MatStepperIcon, MatStep, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { LoansAccountScheduleStepComponent } from '../../loans-account-stepper/loans-account-schedule-step/loans-account-schedule-step.component';
import { LoansAccountPreviewStepComponent } from '../../loans-account-stepper/loans-account-preview-step/loans-account-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProductBasicDetails } from '../../models/loan-product.model';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';

/** How one member loan relates to the other loans of the same GLIM application. */
interface GlimApplicationLink {
  applicationId: number;
  isParent: boolean;
  isLast: boolean;
}

@Component({
  selector: 'mifosx-create-glim-account',
  templateUrl: './create-glim-account.component.html',
  styleUrls: ['./create-glim-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepper,
    MatStepperIcon,
    FaIconComponent,
    MatStep,
    MatStepLabel,
    LoansAccountDetailsStepComponent,
    LoansAccountTermsStepComponent,
    LoansAccountChargesStepComponent,
    LoansActiveClientMembersComponent,
    LoansAccountScheduleStepComponent,
    LoansAccountDatatableStepComponent,
    LoansAccountPreviewStepComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateGlimAccountComponent {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private loansService = inject(LoansService);
  private settingsService = inject(SettingsService);
  private clientService = inject(ClientsService);
  private dateUtils = inject(Dates);
  private i18nService = inject(I18nService);
  private alertService = inject(AlertService);

  /** Imports all the step component */
  @ViewChild(LoansAccountDetailsStepComponent, { static: true })
  loansAccountDetailsStep: LoansAccountDetailsStepComponent;
  @ViewChild(LoansAccountTermsStepComponent, { static: true }) loansAccountTermsStep: LoansAccountTermsStepComponent;
  @ViewChild(LoansAccountChargesStepComponent, { static: true })
  loansAccountChargesStep: LoansAccountChargesStepComponent;
  @ViewChild(LoansActiveClientMembersComponent, { static: true })
  loansActiveClientMembers: LoansActiveClientMembersComponent;
  /** Get handle on dtloan tags in the template */
  @ViewChildren('dtloan') loanDatatables: QueryList<LoansAccountDatatableStepComponent>;

  /** Loans Account Template */
  loansAccountTemplate: any;
  /** Products offered on the details step; GLIM supports term loan products only. */
  loanProductsBasicDetails: LoanProductBasicDetails[] = [];
  /** Loans Account Product Template */
  loansAccountProductTemplate: any | null = null;
  /** Table Data Source */
  dataSource: any;
  /** Selected Members */
  selectedMembers: any;
  /** Collateral Options */
  collateralOptions: any;
  /** Multi Disburse Loan */
  multiDisburseLoan: any;
  /** Principal Amount */
  principal: any;
  datatables: any = [];
  /** Currency Code */
  currencyCode: string;
  /** True from Submit until the application is refused, so a double click does not create a second GLIM account. */
  readonly isSubmitting = signal(false);

  /**
   * Sets loans account create form.
   * @param {route} ActivatedRoute Activated Route.
   * @param {router} Router Router.
   * @param {loansService} LoansService Loans Service
   * @param {SettingsService} settingsService Settings Service
   * @param {ClientsService} clientService Client Service
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(
        (data: { loansAccountTemplate: any; loanProductsBasicDetails: LoanProductBasicDetails[]; groupsData: any }) => {
          this.loansAccountTemplate = data.loansAccountTemplate;
          this.loanProductsBasicDetails = (data.loanProductsBasicDetails ?? []).filter(
            (product: LoanProductBasicDetails) => product.productType === LOAN_PRODUCT_TYPE.LOAN
          );
          this.dataSource = data.groupsData.activeClientMembers;
        }
      );
  }

  /**
   * Sets loans account product template and collateral template
   * @param {any} $event API response
   */
  setTemplate($event: any) {
    this.loansAccountProductTemplate = $event;
    this.currencyCode = this.loansAccountProductTemplate.currency.code;
    const clientId = this.loansAccountTemplate.clientId;
    if (!!clientId) {
      this.clientService.getCollateralTemplate(clientId).subscribe((response: any) => {
        this.collateralOptions = response;
      });
    } else {
      // Fineract API doesn't have "Group Collateral Management" endpoint; from the obsolete
      // community app it appears getCollateralTemplate(clientId) is called as well, but it's not clear how
      // the clientId is selected from the clientIds that belong to the group.
      console.error('No collateral data requested from Fineract, collateral might misbehave');
    }
    const entityId = this.loansAccountTemplate.clientId
      ? this.loansAccountTemplate.clientId
      : this.loansAccountTemplate.group.id;
    const isGroup = this.loansAccountTemplate.clientId ? false : true;
    const productId = this.loansAccountProductTemplate.loanProductId;
    this.loansService.getLoansAccountTemplateResource(entityId, isGroup, productId).subscribe((response: any) => {
      this.multiDisburseLoan = response.multiDisburseLoan;
    });
    this.setDatatables();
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
    return this.loansAccountDetailsStep.loansAccountDetailsForm;
  }

  /** Get Loans Account Terms Form Data */
  get loansAccountTermsForm() {
    return this.loansAccountTermsStep.loansAccountTermsForm;
  }

  /**
   * Retrieves savings account terms form.
   */
  get activeClientMembers() {
    return this.dataSource;
  }

  /**
   * Whether the terms belong to the selected product. After the user picks another product, the form
   * still has the terms and rates of the previous one until the new template arrives.
   */
  get productTemplateLoaded(): boolean {
    return this.loansAccountProductTemplate?.product?.id === this.loansAccountDetailsStep.productSelected?.id;
  }

  /** Checks whether all the forms in different steps are valid or not */
  get loansAccountFormValid() {
    return (
      this.productTemplateLoaded &&
      this.loansAccountDetailsForm.valid &&
      this.loansAccountTermsForm.valid &&
      // this.loansAccountChargesStep.isValid &&
      this.loansActiveClientMembers.isValid
    );
  }

  /** Gets principal Amount */
  get loanPrincipal() {
    return this.loansAccountTermsStep.loansAccountTermsForm.value.principal;
  }

  /** Retrieves Data of all forms except Currency to submit the data */
  get loansAccount() {
    this.selectedMembers = this.loansActiveClientMembers.selectedClientMembers;
    return {
      ...this.loansAccountDetailsStep.loansAccountDetails,
      ...this.loansAccountTermsStep.loansAccountTerms,
      ...this.loansAccountChargesStep.loansAccountCharges,
      ...this.loansAccountTermsStep.loanCollateral,
      ...this.loansAccountTermsStep.disbursementData
    };
  }

  setData(client: any, totalLoan: number, glimLink: GlimApplicationLink): any {
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    // const monthDayFormat = 'dd MMMM';
    const data = {
      ...this.loansAccount,
      charges: (this.loansAccount.charges ?? [])
        .map((charge: any) => {
          const chargeId = charge.chargeId ?? charge.id;
          if (chargeId == null) {
            return null;
          }
          const mappedCharge: any = {
            chargeId,
            amount: charge.amount
          };
          if (charge.id && charge.id !== chargeId) {
            mappedCharge.id = charge.id;
          }
          if (charge.dueDate) {
            mappedCharge.dueDate = this.dateUtils.formatDate(charge.dueDate, dateFormat);
          }
          if (charge.feeInterval !== undefined) {
            mappedCharge.feeInterval = charge.feeInterval;
          }
          if (charge.feeOnMonthDay !== undefined) {
            mappedCharge.feeOnMonthDay = charge.feeOnMonthDay;
          }
          return mappedCharge;
        })
        .filter(Boolean),
      clientId: client.id,
      totalLoan: totalLoan,
      loanType: 'glim',
      // A member without an own purpose gets the one of the Details step.
      loanPurposeId: client.loanPurposeId ?? this.loansAccount.loanPurposeId,
      // Fineract links every member loan of one application through this id. It creates the GLIM account
      // for the loan that carries isParentAccount (checked by presence, so the other loans must omit it)
      // and stops adding loans to it after the one marked lastApplication.
      applicationId: glimLink.applicationId,
      ...(glimLink.isParent ? { isParentAccount: true } : {}),
      ...(glimLink.isLast ? { lastApplication: true } : {}),
      principal: client.principal,
      syncDisbursementWithMeeting: false,
      expectedDisbursementDate: this.dateUtils.formatDate(this.loansAccount.expectedDisbursementDate, dateFormat),
      submittedOnDate: this.dateUtils.formatDate(this.loansAccount.submittedOnDate, dateFormat),
      // The Terms step gives these as dates. Sent raw they become ISO text, and Fineract refuses the application.
      interestChargedFromDate: this.dateUtils.formatDate(this.loansAccount.interestChargedFromDate, dateFormat),
      repaymentsStartingFromDate: this.dateUtils.formatDate(this.loansAccount.repaymentsStartingFromDate, dateFormat),
      dateFormat,
      // monthDayFormat,
      locale
    };
    data.groupId = this.loansAccountTemplate.group.id;
    // Every member loan carries the data table steps, as a single loan does. A data table check on the
    // product refuses a loan without them.
    if (this.loanDatatables?.length) {
      data.datatables = this.loanDatatables.map((datatable) => datatable.payload);
    }

    delete data.principalAmount;
    // TODO: 2025-03-17: Apparently (?!) unsupported for GLIM
    delete data.allowPartialPeriodInterestCalculation;
    delete data.multiDisburseLoan;
    delete data.isFloatingInterestRate;

    return JSON.stringify(data);
  }

  /** Request Body Data */
  buildRequestData(): any[] {
    const requestData = [];
    const memberSelected = this.selectedMembers?.selectedMembers ?? [];
    const totalLoan = this.totalLoanAmount();
    const applicationId = this.newApplicationId();
    for (let index = 0; index < memberSelected.length; index++) {
      requestData.push({
        requestId: index.toString(),
        method: 'POST',
        relativeUrl: 'loans',
        body: this.setData(memberSelected[index], totalLoan, {
          applicationId,
          isParent: index === 0,
          isLast: index === memberSelected.length - 1
        })
      });
    }
    return requestData;
  }

  /** A random positive id; any 32-bit value fits Fineract's glim_accounts.application_id column (numeric(10,0)). */
  newApplicationId(): number {
    return crypto.getRandomValues(new Uint32Array(1))[0] + 1;
  }

  totalLoanAmount(): number {
    let total = 0;
    const memberSelected = this.selectedMembers?.selectedMembers ?? [];
    for (let index = 0; index < memberSelected.length; index++) {
      total += memberSelected[index].principal;
    }
    return total;
  }

  /**
   * Creates a new GLIM account.
   */
  submit() {
    if (this.isSubmitting()) {
      return;
    }
    this.selectedMembers = this.loansActiveClientMembers?.selectedClientMembers;
    const memberSelected = this.loansActiveClientMembers?.selectedClientMembers?.selectedMembers ?? [];
    if (!memberSelected.length) return;
    const gsimMemberIds = new Set(this.dataSource.map((m: any) => Number(m.id)));
    for (const member of memberSelected) {
      const memberId = Number(member.id);
      // Validate savings account ownership
      const ownerId = Number(member.linkAccountOwnerId);
      if (member.linkAccountId && member.linkAccountOwnerId && ownerId !== memberId) {
        this.i18nService.translate('errors.linkedSavingsAccountOwnership').subscribe((msg: string) => {
          this.notify({ defaultUserMessage: msg, errors: [] }, { memberId });
        });
        return;
      }
      // Validate GSIM membership
      if (!gsimMemberIds.has(memberId)) {
        this.i18nService.translate('errors.clientNotInGSIM', { id: memberId }).subscribe((msg: string) => {
          this.notify({ defaultUserMessage: msg, errors: [] }, { memberId });
        });
        return;
      }
    }

    // Use date format from settingsService for interestChargedFromDate
    const data = this.buildRequestData();
    // Set only once the request is built, so a member that fails a check above leaves Submit usable.
    this.isSubmitting.set(true);
    this.loansService.createGlimAccount(data).subscribe({
      next: (response: any) => {
        const body = JSON.parse(response[0].body);
        if (body.glimId) {
          this.router.navigate(
            [
              '../',
              body.glimId
            ],
            { relativeTo: this.route }
          );
        } else {
          // Nothing was created, so the officer can fix the application and send it again.
          this.isSubmitting.set(false);
          // Fineract answers with the refused request only. Its requestId is that member's place in the batch.
          const member = memberSelected[Number(response[0].requestId)];
          this.notify(body, { batchSize: data.length }, member?.displayName);
        }
      },
      error: () => this.isSubmitting.set(false)
    });
  }

  notify(body: any, context?: { [k: string]: unknown }, memberName?: string) {
    const parts: string[] = [String(body?.defaultUserMessage ?? '')];
    if (Array.isArray(body?.errors)) {
      for (const e of body.errors) parts.push(String(e?.developerMessage ?? ''));
    }
    if (context) parts.push(`Context: ${JSON.stringify(context)}`);
    console.error(parts.join(' ').trim());
    // The batch answers 200 with the refusal inside it, so the HTTP error handler does not show it.
    // Every error is shown, one per line.
    const lines: string[] = (Array.isArray(body?.errors) ? body.errors : [])
      .map((e: any) => e?.defaultUserMessage)
      .filter(Boolean);
    const message = [...new Set(lines)].join('\n') || body?.defaultUserMessage;
    if (message) {
      this.alertService.alert({ type: 'error', message: memberName ? `${memberName}: ${message}` : message });
    }
  }
}
